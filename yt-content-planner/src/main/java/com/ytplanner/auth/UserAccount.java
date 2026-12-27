package com.ytplanner.auth;

import java.time.Instant;

public record UserAccount(
        long id,
        String email,
        String username,
        String displayName,
        String passwordHash,
        String googleSub,
        String avatarUrl,
        Instant createdAt
) {
    public UserSummary toSummary() {
        return new UserSummary(id, email, username, displayName, avatarUrl, googleSub != null, passwordHash != null, createdAt);
    }

    public record UserSummary(
            long id,
            String email,
            String username,
            String displayName,
            String avatarUrl,
            boolean googleLinked,
            boolean hasPassword,
            Instant createdAt
    ) {}
}
