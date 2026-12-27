package com.ytplanner.auth;

import com.ytplanner.common.CreatorConstants;
import com.ytplanner.config.AppProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final CurrentUser currentUser;
    private final SecurityContextRepository securityContextRepository;
    private final AppProperties properties;

    public AuthController(
            AuthService authService,
            CurrentUser currentUser,
            SecurityContextRepository securityContextRepository,
            AppProperties properties
    ) {
        this.authService = authService;
        this.currentUser = currentUser;
        this.securityContextRepository = securityContextRepository;
        this.properties = properties;
    }

    @GetMapping("/providers")
    public Map<String, Object> providers(CsrfToken csrfToken) {
        // Touching csrfToken ensures the XSRF-TOKEN cookie is issued on first page load.
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("local", true);
        result.put("allowRegistration", properties.auth().allowRegistration());
        boolean googleEnabled = properties.auth().google() != null && properties.auth().google().isEnabled();
        result.put("google", googleEnabled);
        result.put("googleLoginUrl", googleEnabled ? "/oauth2/authorization/google" : null);
        result.put("languages", CreatorConstants.LANGUAGES);
        result.put("aiConfigured", properties.ai().isConfigured());
        return result;
    }

    @GetMapping("/me")
    public Map<String, Object> me(CsrfToken csrfToken) {
        if (csrfToken != null) {
            csrfToken.getToken();
        }
        AuthUserPrincipal principal = currentUser.getPrincipalOrNull();
        Map<String, Object> result = new LinkedHashMap<>();
        if (principal == null) {
            result.put("authenticated", false);
            result.put("user", null);
            return result;
        }
        UserAccount account = authService.getAccount(principal.getUserId());
        result.put("authenticated", true);
        result.put("user", account.toSummary());
        return result;
    }

    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(
            @Valid @RequestBody RegisterRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse
    ) {
        UserAccount account = authService.registerLocal(
                request.email(), request.username(), request.displayName(), request.password());
        establishSession(account, servletRequest, servletResponse);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("authenticated", true, "user", account.toSummary()));
    }

    @PostMapping("/login")
    public Map<String, Object> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse
    ) {
        UserAccount account = authService.authenticateLocal(request.identifier(), request.password());
        establishSession(account, servletRequest, servletResponse);
        return Map.of("authenticated", true, "user", account.toSummary());
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
        return Map.of("authenticated", false);
    }

    @PutMapping("/profile")
    public Map<String, Object> updateProfile(@Valid @RequestBody UpdateProfileRequest request) {
        long userId = currentUser.requireUserId();
        UserAccount updated = authService.updateProfile(userId, request.displayName());
        return Map.of("user", updated.toSummary());
    }

    @PutMapping("/password")
    public Map<String, Object> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        long userId = currentUser.requireUserId();
        authService.setOrChangePassword(userId, request.currentPassword(), request.newPassword());
        return Map.of("status", "ok");
    }

    private void establishSession(UserAccount account, HttpServletRequest request, HttpServletResponse response) {
        // Rotate session ID on login to prevent session fixation.
        HttpSession oldSession = request.getSession(false);
        if (oldSession != null) {
            oldSession.invalidate();
        }
        request.getSession(true);

        AuthUserPrincipal principal = new AuthUserPrincipal(account);
        UsernamePasswordAuthenticationToken authToken =
                new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authToken);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, request, response);
    }

    public record RegisterRequest(
            @NotBlank @Email String email,
            @Size(max = 60) String username,
            @Size(max = 120) String displayName,
            @NotBlank @Size(min = 8, max = 128, message = "Password must be at least 8 characters.") String password
    ) {}

    public record LoginRequest(
            @NotBlank String identifier,
            @NotBlank String password
    ) {}

    public record UpdateProfileRequest(
            @NotBlank @Size(max = 120) String displayName
    ) {}

    public record ChangePasswordRequest(
            String currentPassword,
            @NotBlank @Size(min = 8, max = 128) String newPassword
    ) {}
}
