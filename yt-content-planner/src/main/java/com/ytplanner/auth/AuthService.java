package com.ytplanner.auth;

import com.ytplanner.common.ApiException;
import com.ytplanner.config.AppProperties;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;

@Service
public class AuthService {

    private final AuthRepository authRepository;
    private final PasswordEncoder passwordEncoder;
    private final AppProperties properties;

    public AuthService(AuthRepository authRepository, PasswordEncoder passwordEncoder, AppProperties properties) {
        this.authRepository = authRepository;
        this.passwordEncoder = passwordEncoder;
        this.properties = properties;
    }

    @Transactional
    public UserAccount registerLocal(String rawEmail, String rawUsername, String rawDisplayName, String rawPassword) {
        if (!properties.auth().allowRegistration()) {
            throw ApiException.forbidden("New account sign-ups are turned off on this planner.");
        }
        String email = normalizeEmail(rawEmail);
        String username = normalizeUsername(rawUsername, email);
        String displayName = (rawDisplayName == null || rawDisplayName.isBlank()) ? username : rawDisplayName.trim();

        if (authRepository.existsByEmail(email)) {
            throw ApiException.conflict("EMAIL_EXISTS", "An account with this email already exists.");
        }
        if (authRepository.existsByUsername(username)) {
            throw ApiException.conflict("USERNAME_EXISTS", "This username is already taken.");
        }
        String hash = passwordEncoder.encode(rawPassword);
        return authRepository.insertUser(email, username, displayName, hash, null, null);
    }

    public UserAccount authenticateLocal(String identifier, String rawPassword) {
        String lookup = identifier == null ? "" : identifier.trim();
        if (lookup.isEmpty() || rawPassword == null || rawPassword.isEmpty()) {
            throw ApiException.unauthorized("Enter your email or username and password.");
        }
        UserAccount account = authRepository.findByUsernameOrEmail(lookup)
                .orElseThrow(() -> ApiException.unauthorized("Invalid email/username or password."));
        if (account.passwordHash() == null) {
            throw ApiException.unauthorized("This account uses Google Sign-In. Click Continue with Google.");
        }
        if (!passwordEncoder.matches(rawPassword, account.passwordHash())) {
            throw ApiException.unauthorized("Invalid email/username or password.");
        }
        return account;
    }

    @Transactional
    public UserAccount upsertGoogleUser(String googleSub, String rawEmail, String name, String avatarUrl) {
        if (googleSub == null || googleSub.isBlank()) {
            throw ApiException.unauthorized("Google did not return an account ID.");
        }
        var bySub = authRepository.findByGoogleSub(googleSub);
        if (bySub.isPresent()) {
            return bySub.get();
        }
        String email = normalizeEmail(rawEmail);
        var byEmail = authRepository.findByEmail(email);
        if (byEmail.isPresent()) {
            return authRepository.linkGoogleAccount(byEmail.get().id(), googleSub, avatarUrl);
        }
        if (!properties.auth().allowRegistration()) {
            throw ApiException.forbidden("New account sign-ups are turned off on this planner.");
        }
        String baseUsername = email.substring(0, Math.max(1, email.indexOf('@')))
                .replaceAll("[^a-z0-9_.-]", "_");
        String username = ensureUniqueUsername(baseUsername);
        String displayName = (name == null || name.isBlank()) ? username : name.trim();
        return authRepository.insertUser(email, username, displayName, null, googleSub, avatarUrl);
    }

    @Transactional
    public UserAccount updateProfile(long userId, String displayName) {
        if (displayName == null || displayName.isBlank()) {
            throw ApiException.badRequest("INVALID_NAME", "Display name cannot be empty.");
        }
        return authRepository.updateProfile(userId, displayName.trim());
    }

    @Transactional
    public void setOrChangePassword(long userId, String currentPassword, String newPassword) {
        UserAccount account = authRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account not found."));
        if (account.passwordHash() != null) {
            if (currentPassword == null || !passwordEncoder.matches(currentPassword, account.passwordHash())) {
                throw ApiException.badRequest("WRONG_PASSWORD", "Current password is incorrect.");
            }
        }
        if (newPassword == null || newPassword.length() < 8) {
            throw ApiException.badRequest("WEAK_PASSWORD", "New password must be at least 8 characters.");
        }
        authRepository.updatePassword(userId, passwordEncoder.encode(newPassword));
    }

    public UserAccount getAccount(long userId) {
        return authRepository.findById(userId)
                .orElseThrow(() -> ApiException.notFound("Account not found."));
    }

    private String normalizeEmail(String raw) {
        if (raw == null || raw.isBlank() || !raw.contains("@")) {
            throw ApiException.badRequest("INVALID_EMAIL", "Enter a valid email address.");
        }
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    private String normalizeUsername(String raw, String email) {
        String candidate = (raw == null || raw.isBlank())
                ? email.substring(0, email.indexOf('@'))
                : raw.trim();
        candidate = candidate.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_.-]", "");
        if (candidate.length() < 2) {
            throw ApiException.badRequest("INVALID_USERNAME", "Username must be at least 2 characters (letters, numbers, ., _, -).");
        }
        return candidate;
    }

    private String ensureUniqueUsername(String base) {
        String candidate = base.toLowerCase(Locale.ROOT);
        if (candidate.length() < 2) {
            candidate = "creator";
        }
        if (!authRepository.existsByUsername(candidate)) {
            return candidate;
        }
        for (int i = 2; i < 10000; i++) {
            String next = candidate + i;
            if (!authRepository.existsByUsername(next)) {
                return next;
            }
        }
        return candidate + System.currentTimeMillis();
    }
}
