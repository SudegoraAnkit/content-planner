package com.ytplanner.auth;

import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Service;

@Service
public class CustomOidcUserService extends OidcUserService {

    private final AuthService authService;

    public CustomOidcUserService(AuthService authService) {
        this.authService = authService;
    }

    @Override
    public OidcUser loadUser(OidcUserRequest userRequest) throws OAuth2AuthenticationException {
        OidcUser oidcUser = super.loadUser(userRequest);
        Boolean verified = oidcUser.getEmailVerified();
        if (verified != null && !verified) {
            throw new OAuth2AuthenticationException(new OAuth2Error("email_not_verified"),
                    "Your Google email address must be verified before signing in.");
        }
        String sub = oidcUser.getSubject();
        String email = oidcUser.getEmail();
        String name = oidcUser.getFullName();
        String picture = oidcUser.getPicture();
        try {
            UserAccount account = authService.upsertGoogleUser(sub, email, name, picture);
            return new AuthUserPrincipal(account, oidcUser.getAttributes(), oidcUser.getIdToken(), oidcUser.getUserInfo());
        } catch (RuntimeException ex) {
            throw new OAuth2AuthenticationException(new OAuth2Error("account_error"), ex.getMessage());
        }
    }
}
