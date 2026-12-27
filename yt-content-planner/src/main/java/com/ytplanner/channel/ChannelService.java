package com.ytplanner.channel;

import com.ytplanner.channel.ChannelModels.*;
import com.ytplanner.common.ApiException;
import com.ytplanner.common.CreatorConstants;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;

@Service
public class ChannelService {

    private final JdbcClient jdbc;

    public ChannelService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<ChannelDto> listChannels(long userId, boolean includeArchived) {
        String sql = includeArchived
                ? "SELECT * FROM channels WHERE user_id = :userId ORDER BY archived ASC, id ASC"
                : "SELECT * FROM channels WHERE user_id = :userId AND archived = FALSE ORDER BY id ASC";
        return jdbc.sql(sql)
                .param("userId", userId)
                .query((rs, rowNum) -> mapChannel(rs, userId))
                .list();
    }

    public ChannelDto getChannel(long userId, long channelId) {
        return jdbc.sql("SELECT * FROM channels WHERE id = :id AND user_id = :userId")
                .param("id", channelId)
                .param("userId", userId)
                .query((rs, rowNum) -> mapChannel(rs, userId))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Channel not found."));
    }

    public void assertOwnsChannel(long userId, long channelId) {
        Integer count = jdbc.sql("SELECT COUNT(*) FROM channels WHERE id = :id AND user_id = :userId")
                .param("id", channelId)
                .param("userId", userId)
                .query(Integer.class)
                .single();
        if (count == 0) {
            throw ApiException.notFound("Channel not found.");
        }
    }

    @Transactional
    public ChannelDto createChannel(long userId, CreateChannelRequest req) {
        String language = normalizeLanguage(req.language());
        String tz = (req.timezone() == null || req.timezone().isBlank()) ? CreatorConstants.DEFAULT_TIMEZONE : req.timezone().trim();
        String uploadTime = (req.usualUploadTime() == null || req.usualUploadTime().isBlank()) ? "18:00" : req.usualUploadTime();
        String category = (req.defaultCategory() == null || req.defaultCategory().isBlank()) ? "22" : req.defaultCategory().trim();

        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO channels (user_id, name, language, audience, tone, standard_description, usual_upload_time, timezone, default_category, auto_upload_enabled, default_privacy)
                VALUES (:userId, :name, :language, :audience, :tone, :stdDesc, :uploadTime, :tz, :category, FALSE, 'PRIVATE')
                """)
                .param("userId", userId)
                .param("name", req.name().trim())
                .param("language", language)
                .param("audience", blankToNull(req.audience()))
                .param("tone", blankToNull(req.tone()))
                .param("stdDesc", blankToNull(req.standardDescription()))
                .param("uploadTime", uploadTime)
                .param("tz", tz)
                .param("category", category)
                .update(kh, "id");

        return getChannel(userId, kh.getKey().longValue());
    }

    @Transactional
    public ChannelDto updateChannel(long userId, long channelId, UpdateChannelRequest req) {
        ChannelDto existing = getChannel(userId, channelId);
        String name = (req.name() != null && !req.name().isBlank()) ? req.name().trim() : existing.name();
        boolean archived = req.archived() != null ? req.archived() : existing.archived();
        String language = req.language() != null ? normalizeLanguage(req.language()) : existing.language();
        String audience = req.audience() != null ? blankToNull(req.audience()) : existing.audience();
        String tone = req.tone() != null ? blankToNull(req.tone()) : existing.tone();
        String stdDesc = req.standardDescription() != null ? blankToNull(req.standardDescription()) : existing.standardDescription();
        String uploadTime = req.usualUploadTime() != null ? req.usualUploadTime() : existing.usualUploadTime();
        String tz = (req.timezone() != null && !req.timezone().isBlank()) ? req.timezone().trim() : existing.timezone();
        String category = (req.defaultCategory() != null && !req.defaultCategory().isBlank()) ? req.defaultCategory().trim() : existing.defaultCategory();
        boolean autoUpload = req.autoUploadEnabled() != null ? req.autoUploadEnabled() : existing.autoUploadEnabled();
        String privacy = req.defaultPrivacy() != null ? normalizePrivacy(req.defaultPrivacy()) : existing.defaultPrivacy();

        jdbc.sql("""
                UPDATE channels
                SET name = :name,
                    archived = :archived,
                    language = :language,
                    audience = :audience,
                    tone = :tone,
                    standard_description = :stdDesc,
                    usual_upload_time = :uploadTime,
                    timezone = :tz,
                    default_category = :category,
                    auto_upload_enabled = :autoUpload,
                    default_privacy = :privacy,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id AND user_id = :userId
                """)
                .param("name", name)
                .param("archived", archived)
                .param("language", language)
                .param("audience", audience)
                .param("tone", tone)
                .param("stdDesc", stdDesc)
                .param("uploadTime", uploadTime)
                .param("tz", tz)
                .param("category", category)
                .param("autoUpload", autoUpload)
                .param("privacy", privacy)
                .param("id", channelId)
                .param("userId", userId)
                .update();

        return getChannel(userId, channelId);
    }

    public List<ChannelRuleDto> listRules(long userId, long channelId) {
        assertOwnsChannel(userId, channelId);
        return fetchRules(userId, channelId);
    }

    @Transactional
    public ChannelRuleDto addRule(long userId, long channelId, CreateRuleRequest req) {
        assertOwnsChannel(userId, channelId);
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO channel_rules (channel_id, user_id, rule_text, source_video_id)
                VALUES (:channelId, :userId, :ruleText, :sourceVideoId)
                """)
                .param("channelId", channelId)
                .param("userId", userId)
                .param("ruleText", req.ruleText().trim())
                .param("sourceVideoId", req.sourceVideoId())
                .update(kh, "id");
        long id = kh.getKey().longValue();
        return jdbc.sql("SELECT * FROM channel_rules WHERE id = :id AND user_id = :userId")
                .param("id", id)
                .param("userId", userId)
                .query((rs, rowNum) -> mapRule(rs))
                .single();
    }

    @Transactional
    public void deleteRule(long userId, long channelId, long ruleId) {
        assertOwnsChannel(userId, channelId);
        jdbc.sql("DELETE FROM channel_rules WHERE id = :id AND channel_id = :channelId AND user_id = :userId")
                .param("id", ruleId)
                .param("channelId", channelId)
                .param("userId", userId)
                .update();
    }

    private List<ChannelRuleDto> fetchRules(long userId, long channelId) {
        return jdbc.sql("SELECT * FROM channel_rules WHERE user_id = :userId AND channel_id = :channelId ORDER BY created_at DESC")
                .param("userId", userId)
                .param("channelId", channelId)
                .query((rs, rowNum) -> mapRule(rs))
                .list();
    }

    private ChannelDto mapChannel(java.sql.ResultSet rs, long userId) throws java.sql.SQLException {
        long id = rs.getLong("id");
        int videoCount = jdbc.sql("SELECT COUNT(*) FROM videos WHERE user_id = :userId AND channel_id = :channelId")
                .param("userId", userId)
                .param("channelId", id)
                .query(Integer.class)
                .single();
        Timestamp expires = rs.getTimestamp("youtube_token_expires_at");
        Timestamp created = rs.getTimestamp("created_at");
        Timestamp updated = rs.getTimestamp("updated_at");
        String tokenEnc = rs.getString("youtube_token_enc");
        return new ChannelDto(
                id,
                rs.getString("name"),
                rs.getBoolean("archived"),
                rs.getString("language"),
                rs.getString("audience"),
                rs.getString("tone"),
                rs.getString("standard_description"),
                rs.getString("usual_upload_time"),
                rs.getString("timezone"),
                rs.getString("default_category"),
                rs.getBoolean("auto_upload_enabled"),
                rs.getString("default_privacy"),
                rs.getString("youtube_channel_id"),
                tokenEnc != null && !tokenEnc.isBlank(),
                expires != null ? expires.toInstant() : null,
                rs.getBoolean("youtube_app_in_testing"),
                fetchRules(userId, id),
                videoCount,
                created != null ? created.toInstant() : Instant.now(),
                updated != null ? updated.toInstant() : Instant.now()
        );
    }

    private ChannelRuleDto mapRule(java.sql.ResultSet rs) throws java.sql.SQLException {
        long source = rs.getLong("source_video_id");
        Long sourceVideoId = rs.wasNull() ? null : source;
        Timestamp created = rs.getTimestamp("created_at");
        return new ChannelRuleDto(
                rs.getLong("id"),
                rs.getLong("channel_id"),
                rs.getString("rule_text"),
                sourceVideoId,
                created != null ? created.toInstant() : Instant.now()
        );
    }

    private String normalizeLanguage(String lang) {
        if (lang == null || lang.isBlank()) {
            return "Hinglish";
        }
        String trimmed = lang.trim();
        for (String allowed : CreatorConstants.LANGUAGES) {
            if (allowed.equalsIgnoreCase(trimmed)) {
                return allowed;
            }
        }
        throw ApiException.badRequest("INVALID_LANGUAGE", "Unsupported language: " + trimmed);
    }

    private String normalizePrivacy(String privacy) {
        String upper = privacy.trim().toUpperCase();
        if (!CreatorConstants.PRIVACY_VALUES.contains(upper)) {
            throw ApiException.badRequest("INVALID_PRIVACY", "Privacy must be Private, Unlisted, or Public.");
        }
        return upper;
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }
}
