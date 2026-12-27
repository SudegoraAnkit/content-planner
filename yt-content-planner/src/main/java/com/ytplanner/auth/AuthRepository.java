package com.ytplanner.auth;

import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;

@Repository
public class AuthRepository {

    private static final RowMapper<UserAccount> USER_MAPPER = (rs, rowNum) -> {
        Timestamp created = rs.getTimestamp("created_at");
        return new UserAccount(
                rs.getLong("id"),
                rs.getString("email"),
                rs.getString("username"),
                rs.getString("display_name"),
                rs.getString("password_hash"),
                rs.getString("google_sub"),
                rs.getString("avatar_url"),
                created != null ? created.toInstant() : Instant.now()
        );
    };

    private final JdbcClient jdbc;

    public AuthRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Optional<UserAccount> findById(long id) {
        return jdbc.sql("SELECT * FROM users WHERE id = :id")
                .param("id", id)
                .query(USER_MAPPER)
                .optional();
    }

    public Optional<UserAccount> findByEmail(String email) {
        return jdbc.sql("SELECT * FROM users WHERE LOWER(email) = LOWER(:email)")
                .param("email", email)
                .query(USER_MAPPER)
                .optional();
    }

    public Optional<UserAccount> findByUsernameOrEmail(String identifier) {
        return jdbc.sql("SELECT * FROM users WHERE LOWER(username) = LOWER(:id) OR LOWER(email) = LOWER(:id)")
                .param("id", identifier)
                .query(USER_MAPPER)
                .optional();
    }

    public Optional<UserAccount> findByGoogleSub(String googleSub) {
        return jdbc.sql("SELECT * FROM users WHERE google_sub = :sub")
                .param("sub", googleSub)
                .query(USER_MAPPER)
                .optional();
    }

    public boolean existsByEmail(String email) {
        Integer count = jdbc.sql("SELECT COUNT(*) FROM users WHERE LOWER(email) = LOWER(:email)")
                .param("email", email)
                .query(Integer.class)
                .single();
        return count > 0;
    }

    public boolean existsByUsername(String username) {
        Integer count = jdbc.sql("SELECT COUNT(*) FROM users WHERE LOWER(username) = LOWER(:username)")
                .param("username", username)
                .query(Integer.class)
                .single();
        return count > 0;
    }

    public UserAccount insertUser(String email, String username, String displayName,
                                  String passwordHash, String googleSub, String avatarUrl) {
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO users (email, username, display_name, password_hash, google_sub, avatar_url)
                VALUES (:email, :username, :displayName, :passwordHash, :googleSub, :avatarUrl)
                """)
                .param("email", email)
                .param("username", username)
                .param("displayName", displayName)
                .param("passwordHash", passwordHash)
                .param("googleSub", googleSub)
                .param("avatarUrl", avatarUrl)
                .update(keyHolder, "id");

        long userId = keyHolder.getKey().longValue();

        // Ensure default email preferences row exists for the user
        jdbc.sql("""
                INSERT INTO email_preferences (user_id, recipient_email)
                VALUES (:userId, :email)
                """)
                .param("userId", userId)
                .param("email", email)
                .update();

        return findById(userId).orElseThrow();
    }

    public UserAccount linkGoogleAccount(long userId, String googleSub, String avatarUrl) {
        jdbc.sql("""
                UPDATE users
                SET google_sub = :sub,
                    avatar_url = COALESCE(:avatarUrl, avatar_url),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :userId
                """)
                .param("sub", googleSub)
                .param("avatarUrl", avatarUrl)
                .param("userId", userId)
                .update();
        return findById(userId).orElseThrow();
    }

    public UserAccount updateProfile(long userId, String displayName) {
        jdbc.sql("""
                UPDATE users
                SET display_name = :displayName,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :userId
                """)
                .param("displayName", displayName)
                .param("userId", userId)
                .update();
        return findById(userId).orElseThrow();
    }

    public void updatePassword(long userId, String passwordHash) {
        jdbc.sql("""
                UPDATE users
                SET password_hash = :hash,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :userId
                """)
                .param("hash", passwordHash)
                .param("userId", userId)
                .update();
    }
}
