package com.ytplanner.auth;

import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

@Service
public class LocalUserDetailsService implements UserDetailsService {

    private final AuthRepository authRepository;

    public LocalUserDetailsService(AuthRepository authRepository) {
        this.authRepository = authRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        UserAccount account = authRepository.findByUsernameOrEmail(username)
                .orElseThrow(() -> new UsernameNotFoundException("Account not found: " + username));
        return new AuthUserPrincipal(account);
    }
}
