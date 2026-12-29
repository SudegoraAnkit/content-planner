package com.ytplanner.youtube;

import com.ytplanner.channel.ChannelService;
import com.ytplanner.common.ApiException;
import com.ytplanner.common.RateLimitService;
import com.ytplanner.common.TokenCipher;
import com.ytplanner.config.AppProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class YouTubeService {

    private static final Logger log = LoggerFactory.getLogger(YouTubeService.class);

    private static final String GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
    private static final String GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
    private static final String YT_DATA_CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels";
    private static final String YT_DATA_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos";
    private static final String YT_ANALYTICS_REPORTS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";

    private static final String SCOPES = String.join(" ",
            "https://www.googleapis.com/auth/youtube.readonly",
            "https://www.googleapis.com/auth/yt-analytics.readonly"
    );

    private static final Pattern VIDEO_ID_PATTERNS = Pattern.compile(
            "(?:youtu\\.be/|youtube\\.com/(?:watch\\?(?:.*&)?v=|shorts/|embed/|live/))([A-Za-z0-9_-]{11})"
    );
    private static final Pattern BARE_ID_PATTERN = Pattern.compile("^[A-Za-z0-9_-]{11}$");

    private final JdbcClient jdbc;
    private final ChannelService channelService;
    private final TokenCipher tokenCipher;
    private final RateLimitService rateLimitService;
    private final AppProperties properties;
    private final JsonMapper jsonMapper;
    private final HttpClient httpClient;

    public YouTubeService(
            JdbcClient jdbc,
            ChannelService channelService,
            TokenCipher tokenCipher,
            RateLimitService rateLimitService,
            AppProperties properties,
            JsonMapper jsonMapper
    ) {
        this.jdbc = jdbc;
        this.channelService = channelService;
        this.tokenCipher = tokenCipher;
        this.rateLimitService = rateLimitService;
        this.properties = properties;
        this.jsonMapper = jsonMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public boolean isGoogleConfigured() {
        return properties.auth() != null
                && properties.auth().google() != null
                && properties.auth().google().isEnabled();
    }

    public String buildAuthorizationUrl(String state, String redirectUri) {
        if (!isGoogleConfigured()) {
            throw ApiException.badRequest("GOOGLE_NOT_CONFIGURED",
                    "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before connecting YouTube.");
        }
        String clientId = properties.auth().google().clientId().trim();
        Map<String, String> params = new LinkedHashMap<>();
        params.put("client_id", clientId);
        params.put("redirect_uri", redirectUri);
        params.put("response_type", "code");
        params.put("scope", SCOPES);
        params.put("access_type", "offline");
        params.put("prompt", "consent");
        params.put("include_granted_scopes", "true");
        params.put("state", state);
        return GOOGLE_AUTH_URL + "?" + encodeForm(params);
    }

    @Transactional
    public ConnectResult handleCallback(long userId, long channelId, String code, String redirectUri) {
        channelService.assertOwnsChannel(userId, channelId);
        if (!isGoogleConfigured()) {
            throw ApiException.badRequest("GOOGLE_NOT_CONFIGURED", "Google OAuth credentials are not configured.");
        }

        Map<String, String> form = new LinkedHashMap<>();
        form.put("code", code);
        form.put("client_id", properties.auth().google().clientId().trim());
        form.put("client_secret", properties.auth().google().clientSecret().trim());
        form.put("redirect_uri", redirectUri);
        form.put("grant_type", "authorization_code");

        JsonNode tokenJson = postForm(GOOGLE_TOKEN_URL, form);
        String accessToken = tokenJson.path("access_token").asText("");
        String refreshToken = tokenJson.path("refresh_token").asText("");
        long expiresIn = tokenJson.path("expires_in").asLong(3600);
        if (accessToken.isBlank()) {
            throw ApiException.badRequest("TOKEN_ERROR", "Google did not return an access token.");
        }

        // Preserve existing refresh token if Google omitted it on re-consent
        if (refreshToken.isBlank()) {
            TokenBundle prev = loadTokenBundleOrNull(userId, channelId);
            if (prev != null && prev.refreshToken() != null) {
                refreshToken = prev.refreshToken();
            }
        }

        String ytChannelId = null;
        String ytChannelTitle = null;
        try {
            JsonNode mine = getJson(YT_DATA_CHANNELS_URL + "?part=id,snippet&mine=true", accessToken);
            JsonNode items = mine.path("items");
            if (items.isArray() && !items.isEmpty()) {
                ytChannelId = items.get(0).path("id").asText(null);
                ytChannelTitle = items.get(0).path("snippet").path("title").asText(null);
            }
            incrementQuota(userId, channelId, 1);
        } catch (Exception ex) {
            log.warn("Could not fetch connected YouTube channel metadata: {}", ex.getMessage());
        }

        int testingDays = properties.youtube() != null ? properties.youtube().testingTokenExpiryDays() : 7;
        Instant tokenExpiresAt = Instant.now().plus(Duration.ofDays(testingDays));
        TokenBundle bundle = new TokenBundle(accessToken, refreshToken.isBlank() ? null : refreshToken,
                Instant.now().plusSeconds(Math.max(60, expiresIn - 60)).toString(), ytChannelTitle);
        String encrypted = tokenCipher.encrypt(jsonMapper.writeValueAsString(bundle));

        jdbc.sql("""
                UPDATE channels
                SET youtube_channel_id = :ytId,
                    youtube_token_enc = :enc,
                    youtube_token_expires_at = :exp,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id AND user_id = :userId
                """)
                .param("ytId", ytChannelId)
                .param("enc", encrypted)
                .param("exp", Timestamp.from(tokenExpiresAt))
                .param("id", channelId)
                .param("userId", userId)
                .update();

        return new ConnectResult(ytChannelId, ytChannelTitle, tokenExpiresAt);
    }

    @Transactional
    public void disconnect(long userId, long channelId) {
        channelService.assertOwnsChannel(userId, channelId);
        jdbc.sql("""
                UPDATE channels
                SET youtube_channel_id = NULL,
                    youtube_token_enc = NULL,
                    youtube_token_expires_at = NULL,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id AND user_id = :userId
                """)
                .param("id", channelId)
                .param("userId", userId)
                .update();
    }

    public VideoStatsDto fetchVideoStats(long userId, long channelId, String youtubeUrl) {
        channelService.assertOwnsChannel(userId, channelId);
        String videoId = extractVideoId(youtubeUrl);
        if (videoId == null) {
            throw ApiException.badRequest("INVALID_YOUTUBE_URL",
                    "Paste a valid YouTube link (e.g. https://youtu.be/VIDEO_ID or https://www.youtube.com/watch?v=VIDEO_ID).");
        }

        String accessToken = getValidAccessToken(userId, channelId);
        checkDailyQuota(userId, channelId);
        ConnectedChannel connected = ensureConnectedChannelInfo(userId, channelId, accessToken);

        // 1. YouTube Data API v3: snippet + statistics + contentDetails
        String dataUrl = YT_DATA_VIDEOS_URL + "?part=snippet,statistics,contentDetails&id=" + URLEncoder.encode(videoId, StandardCharsets.UTF_8);
        JsonNode dataRes = getJson(dataUrl, accessToken);
        incrementQuota(userId, channelId, 1);

        JsonNode items = dataRes.path("items");
        if (!items.isArray() || items.isEmpty()) {
            throw ApiException.notFound("No YouTube video found for ID " + videoId + ".");
        }
        JsonNode item = items.get(0);
        JsonNode snippet = item.path("snippet");
        String title = snippet.path("title").asText(null);
        String publishedAt = snippet.path("publishedAt").asText(null);
        String videoChannelId = snippet.path("channelId").asText(null);
        String videoChannelTitle = snippet.path("channelTitle").asText(null);
        String thumbnailUrl = pickThumbnailUrl(snippet.path("thumbnails"));
        Integer durationSec = parseIsoDurationSec(item.path("contentDetails").path("duration").asText(null));

        // Enforce strict channel separation: block fetching videos from a different YouTube channel
        assertMatchingChannel(connected.channelId(), connected.channelTitle(), videoChannelId, videoChannelTitle);

        JsonNode stats = item.path("statistics");
        long views = stats.path("viewCount").asLong(0);
        Long likes = stats.has("likeCount") ? stats.path("likeCount").asLong() : null;
        Long comments = stats.has("commentCount") ? stats.path("commentCount").asLong() : null;

        // 2. YouTube Analytics API: watch hours & average view duration (works for videos on the connected channel)
        Double watchHours = null;
        Integer avgViewDurationSec = null;
        String analyticsNote = null;
        try {
            LocalDate end = LocalDate.now(ZoneId.of("Asia/Kolkata"));
            LocalDate start = publishedAt != null && publishedAt.length() >= 10
                    ? LocalDate.parse(publishedAt.substring(0, 10))
                    : end.minusDays(90);
            if (start.isAfter(end)) {
                start = end;
            }
            String analyticsUrl = YT_ANALYTICS_REPORTS_URL
                    + "?ids=" + URLEncoder.encode("channel==MINE", StandardCharsets.UTF_8)
                    + "&startDate=" + start
                    + "&endDate=" + end
                    + "&metrics=" + URLEncoder.encode("estimatedMinutesWatched,averageViewDuration", StandardCharsets.UTF_8)
                    + "&filters=" + URLEncoder.encode("video==" + videoId, StandardCharsets.UTF_8);
            JsonNode aRes = getJson(analyticsUrl, accessToken);
            JsonNode rows = aRes.path("rows");
            if (rows.isArray() && !rows.isEmpty() && rows.get(0).isArray() && rows.get(0).size() >= 2) {
                double minutes = rows.get(0).get(0).asDouble(0);
                watchHours = Math.round((minutes / 60.0) * 100.0) / 100.0;
                avgViewDurationSec = (int) Math.round(rows.get(0).get(1).asDouble(0));
            } else {
                analyticsNote = "YouTube Analytics has no report rows yet (new uploads take 24–48h to appear).";
            }
        } catch (Exception ex) {
            analyticsNote = "Watch hours unavailable from YouTube Analytics (" + ex.getMessage() + ").";
        }

        return new VideoStatsDto(videoId, title, thumbnailUrl, durationSec, publishedAt, videoChannelId, videoChannelTitle,
                views, likes, comments, watchHours, avgViewDurationSec, analyticsNote);
    }

    private static String pickThumbnailUrl(JsonNode thumbs) {
        if (thumbs == null || thumbs.isMissingNode()) return null;
        for (String key : List.of("medium", "high", "standard", "default")) {
            String url = thumbs.path(key).path("url").asText("");
            if (!url.isBlank()) return url;
        }
        return null;
    }

    public static Integer parseIsoDurationSec(String iso) {
        if (iso == null || iso.isBlank()) return null;
        try {
            return (int) Duration.parse(iso.trim()).toSeconds();
        } catch (Exception ex) {
            return null;
        }
    }

    public static void assertMatchingChannel(
            String connectedChannelId,
            String connectedChannelTitle,
            String videoChannelId,
            String videoChannelTitle
    ) {
        if (connectedChannelId == null || connectedChannelId.isBlank()) {
            throw ApiException.badRequest("YOUTUBE_CHANNEL_UNKNOWN",
                    "Could not verify which YouTube channel is connected. Please reconnect YouTube in Settings & Email.");
        }
        if (videoChannelId == null || videoChannelId.isBlank()) {
            throw ApiException.badRequest("VIDEO_CHANNEL_UNKNOWN",
                    "YouTube did not return the owner channel for this video.");
        }
        if (!connectedChannelId.equals(videoChannelId)) {
            String connectedLabel = formatChannelLabel(connectedChannelTitle, connectedChannelId);
            String videoLabel = formatChannelLabel(videoChannelTitle, videoChannelId);
            throw new ApiException(
                    org.springframework.http.HttpStatus.FORBIDDEN,
                    "YOUTUBE_CHANNEL_MISMATCH",
                    "Channel mismatch: this Planner channel is connected to " + connectedLabel
                            + ", but this video belongs to " + videoLabel
                            + ". Switch to the matching channel or paste a video from " + connectedLabel + "."
            );
        }
    }

    private static String formatChannelLabel(String title, String id) {
        if (title != null && !title.isBlank()) {
            return "\"" + title.trim() + "\" (" + id + ")";
        }
        return id;
    }

    private ConnectedChannel ensureConnectedChannelInfo(long userId, long channelId, String accessToken) {
        String dbYtId = jdbc.sql("SELECT youtube_channel_id FROM channels WHERE id = :id AND user_id = :userId")
                .param("id", channelId).param("userId", userId)
                .query(String.class).optional().orElse(null);
        TokenBundle bundle = loadTokenBundleOrNull(userId, channelId);
        String title = bundle != null ? bundle.channelTitle() : null;
        if (dbYtId != null && !dbYtId.isBlank()) {
            return new ConnectedChannel(dbYtId, title);
        }
        // Backfill channel ID & title if user connected before YouTube Data API v3 was enabled
        JsonNode mine = getJson(YT_DATA_CHANNELS_URL + "?part=id,snippet&mine=true", accessToken);
        incrementQuota(userId, channelId, 1);
        JsonNode items = mine.path("items");
        if (!items.isArray() || items.isEmpty()) {
            throw ApiException.badRequest("YOUTUBE_CHANNEL_UNKNOWN",
                    "No YouTube channel found on the connected Google account. Please reconnect YouTube in Settings & Email.");
        }
        String resolvedId = items.get(0).path("id").asText(null);
        String resolvedTitle = items.get(0).path("snippet").path("title").asText(null);
        if (resolvedId == null || resolvedId.isBlank()) {
            throw ApiException.badRequest("YOUTUBE_CHANNEL_UNKNOWN",
                    "Could not read your connected YouTube channel ID. Please reconnect YouTube in Settings & Email.");
        }
        jdbc.sql("UPDATE channels SET youtube_channel_id = :ytId, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :userId")
                .param("ytId", resolvedId).param("id", channelId).param("userId", userId).update();
        if (bundle != null) {
            TokenBundle updated = new TokenBundle(bundle.accessToken(), bundle.refreshToken(), bundle.accessExpiresAt(), resolvedTitle);
            jdbc.sql("UPDATE channels SET youtube_token_enc = :enc WHERE id = :id AND user_id = :userId")
                    .param("enc", tokenCipher.encrypt(jsonMapper.writeValueAsString(updated)))
                    .param("id", channelId).param("userId", userId).update();
        }
        return new ConnectedChannel(resolvedId, resolvedTitle);
    }

    public static String extractVideoId(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String trimmed = raw.trim();
        if (BARE_ID_PATTERN.matcher(trimmed).matches()) {
            return trimmed;
        }
        Matcher m = VIDEO_ID_PATTERNS.matcher(trimmed);
        return m.find() ? m.group(1) : null;
    }

    private String getValidAccessToken(long userId, long channelId) {
        TokenBundle bundle = loadTokenBundleOrNull(userId, channelId);
        if (bundle == null || bundle.accessToken() == null || bundle.accessToken().isBlank()) {
            throw ApiException.badRequest("YOUTUBE_NOT_CONNECTED",
                    "Connect YouTube first in Settings & Email before fetching live stats.");
        }
        Instant expiresAt = bundle.accessExpiresAt() != null ? Instant.parse(bundle.accessExpiresAt()) : Instant.EPOCH;
        if (Instant.now().isBefore(expiresAt)) {
            return bundle.accessToken();
        }
        if (bundle.refreshToken() == null || bundle.refreshToken().isBlank()) {
            throw ApiException.badRequest("YOUTUBE_RECONNECT_REQUIRED",
                    "Your YouTube connection expired. Please reconnect in Settings & Email.");
        }
        // Refresh access token using refresh_token
        Map<String, String> form = new LinkedHashMap<>();
        form.put("client_id", properties.auth().google().clientId().trim());
        form.put("client_secret", properties.auth().google().clientSecret().trim());
        form.put("refresh_token", bundle.refreshToken());
        form.put("grant_type", "refresh_token");

        JsonNode refreshed;
        try {
            refreshed = postForm(GOOGLE_TOKEN_URL, form);
        } catch (Exception ex) {
            throw ApiException.badRequest("YOUTUBE_RECONNECT_REQUIRED",
                    "Could not refresh YouTube token (it may have expired after 7 days in Testing mode). Please reconnect.");
        }
        String newAccess = refreshed.path("access_token").asText("");
        long expiresIn = refreshed.path("expires_in").asLong(3600);
        if (newAccess.isBlank()) {
            throw ApiException.badRequest("YOUTUBE_RECONNECT_REQUIRED", "Please reconnect YouTube in Settings & Email.");
        }
        TokenBundle updated = new TokenBundle(
                newAccess,
                bundle.refreshToken(),
                Instant.now().plusSeconds(Math.max(60, expiresIn - 60)).toString(),
                bundle.channelTitle()
        );
        String encrypted = tokenCipher.encrypt(jsonMapper.writeValueAsString(updated));
        jdbc.sql("UPDATE channels SET youtube_token_enc = :enc, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :userId")
                .param("enc", encrypted).param("id", channelId).param("userId", userId).update();
        return newAccess;
    }

    private TokenBundle loadTokenBundleOrNull(long userId, long channelId) {
        String enc = jdbc.sql("SELECT youtube_token_enc FROM channels WHERE id = :id AND user_id = :userId")
                .param("id", channelId).param("userId", userId)
                .query(String.class).optional().orElse(null);
        if (enc == null || enc.isBlank()) return null;
        String json = tokenCipher.decrypt(enc);
        return jsonMapper.readValue(json, TokenBundle.class);
    }

    private void incrementQuota(long userId, long channelId, int units) {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        int updated = jdbc.sql("""
                UPDATE youtube_quota_usage
                SET units_used = units_used + :units
                WHERE user_id = :userId AND channel_id = :channelId AND usage_date = :dt
                """)
                .param("units", units).param("userId", userId).param("channelId", channelId).param("dt", today)
                .update();
        if (updated == 0) {
            jdbc.sql("""
                    INSERT INTO youtube_quota_usage (user_id, channel_id, usage_date, uploads_used, units_used)
                    VALUES (:userId, :channelId, :dt, 0, :units)
                    """)
                    .param("userId", userId).param("channelId", channelId).param("dt", today).param("units", units)
                    .update();
        }
    }

    private void checkDailyQuota(long userId, long channelId) {
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        int used = jdbc.sql("SELECT COALESCE(units_used, 0) FROM youtube_quota_usage WHERE user_id = :userId AND channel_id = :channelId AND usage_date = :dt")
                .param("userId", userId).param("channelId", channelId).param("dt", today)
                .query(Integer.class).optional().orElse(0);
        int limit = properties.youtube() != null ? properties.youtube().dailyQuotaLimit() : 10000;
        if (used >= limit) {
            throw new ApiException(
                    org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                    "YOUTUBE_DAILY_QUOTA_REACHED",
                    "Daily YouTube API quota limit reached (" + used + "/" + limit + " units). Try again after midnight IST."
            );
        }
    }

    private JsonNode postForm(String url, Map<String, String> form) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .timeout(Duration.ofSeconds(15))
                    .POST(HttpRequest.BodyPublishers.ofString(encodeForm(form)))
                    .build();
            HttpResponse<String> res = rateLimitService.executeWithRetry("Google OAuth token",
                    () -> httpClient.send(req, HttpResponse.BodyHandlers.ofString()));
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw ApiException.badRequest("YOUTUBE_API_ERROR",
                        "Google returned HTTP " + res.statusCode() + ": " + truncate(res.body(), 220));
            }
            return jsonMapper.readTree(res.body());
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest("YOUTUBE_API_ERROR", "Could not reach Google: " + ex.getMessage());
        }
    }

    private JsonNode getJson(String url, String accessToken) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .header("Authorization", "Bearer " + accessToken)
                    .header("Accept", "application/json")
                    .timeout(Duration.ofSeconds(15))
                    .GET()
                    .build();
            HttpResponse<String> res = rateLimitService.executeWithRetry("YouTube API",
                    () -> httpClient.send(req, HttpResponse.BodyHandlers.ofString()));
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw ApiException.badRequest("YOUTUBE_API_ERROR",
                        "YouTube API HTTP " + res.statusCode() + ": " + truncate(res.body(), 220));
            }
            return jsonMapper.readTree(res.body());
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest("YOUTUBE_API_ERROR", "Could not reach YouTube API: " + ex.getMessage());
        }
    }

    private String encodeForm(Map<String, String> params) {
        StringBuilder sb = new StringBuilder();
        for (var e : params.entrySet()) {
            if (!sb.isEmpty()) sb.append('&');
            sb.append(URLEncoder.encode(e.getKey(), StandardCharsets.UTF_8))
                    .append('=')
                    .append(URLEncoder.encode(e.getValue(), StandardCharsets.UTF_8));
        }
        return sb.toString();
    }

    private String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "…";
    }

    public ChannelOverviewDto fetchChannelOverview(long userId, long channelId, int requestedDays) {
        channelService.assertOwnsChannel(userId, channelId);
        int days = (requestedDays == 7 || requestedDays == 90) ? requestedDays : 28;
        String accessToken = getValidAccessToken(userId, channelId);
        checkDailyQuota(userId, channelId);
        ConnectedChannel connected = ensureConnectedChannelInfo(userId, channelId, accessToken);

        // 1. Data API v3: channel lifetime stats & avatar
        String chUrl = YT_DATA_CHANNELS_URL + "?part=snippet,statistics&id="
                + URLEncoder.encode(connected.channelId(), StandardCharsets.UTF_8);
        JsonNode chRes = getJson(chUrl, accessToken);
        incrementQuota(userId, channelId, 1);

        JsonNode chItems = chRes.path("items");
        if (!chItems.isArray() || chItems.isEmpty()) {
            throw ApiException.notFound("Connected YouTube channel could not be loaded.");
        }
        JsonNode chItem = chItems.get(0);
        JsonNode chSnippet = chItem.path("snippet");
        JsonNode chStats = chItem.path("statistics");

        String chTitle = chSnippet.path("title").asText(connected.channelTitle());
        String customUrl = chSnippet.path("customUrl").asText(null);
        String chThumb = pickThumbnailUrl(chSnippet.path("thumbnails"));
        boolean hiddenSubs = chStats.path("hiddenSubscriberCount").asBoolean(false);
        Long subscribers = hiddenSubs ? null : (chStats.has("subscriberCount") ? chStats.path("subscriberCount").asLong() : null);
        long lifetimeViews = chStats.path("viewCount").asLong(0);
        long totalVideos = chStats.path("videoCount").asLong(0);

        // Date windows in IST (Analytics API lags ~1 day behind today)
        LocalDate end = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        LocalDate start = end.minusDays(days - 1L);
        LocalDate prevEnd = start.minusDays(1);
        LocalDate prevStart = prevEnd.minusDays(days - 1L);

        PeriodMetrics current = new PeriodMetrics(0, 0, 0, 0, 0, 0, 0, 0, 0);
        PeriodMetrics previous = null;
        List<DailyPoint> daily = new ArrayList<>();
        List<TopVideoDto> topVideos = new ArrayList<>();
        String analyticsNote = null;

        try {
            String summaryMetrics = "views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained,subscribersLost";
            JsonNode curNode = getJson(buildAnalyticsUrl(start, end, summaryMetrics, null, null, null), accessToken);
            JsonNode curRows = curNode.path("rows");
            if (curRows.isArray() && !curRows.isEmpty() && curRows.get(0).size() >= 9) {
                current = parsePeriodMetrics(curRows.get(0));
            } else {
                analyticsNote = "YouTube Analytics returned no data for this window yet.";
            }

            try {
                JsonNode prevNode = getJson(buildAnalyticsUrl(prevStart, prevEnd, summaryMetrics, null, null, null), accessToken);
                JsonNode prevRows = prevNode.path("rows");
                if (prevRows.isArray() && !prevRows.isEmpty() && prevRows.get(0).size() >= 9) {
                    previous = parsePeriodMetrics(prevRows.get(0));
                }
            } catch (Exception ignored) {
                // previous window comparison is optional
            }

            // Daily time series for chart
            try {
                JsonNode dayNode = getJson(
                        buildAnalyticsUrl(start, end, "views,estimatedMinutesWatched", "day", "day", null),
                        accessToken);
                JsonNode dayRows = dayNode.path("rows");
                if (dayRows.isArray()) {
                    for (JsonNode r : dayRows) {
                        if (r.size() >= 3) {
                            double wh = Math.round((r.get(2).asDouble(0) / 60.0) * 100.0) / 100.0;
                            daily.add(new DailyPoint(r.get(0).asText(""), r.get(1).asLong(0), wh));
                        }
                    }
                }
            } catch (Exception ignored) {
                // chart gracefully stays empty if unavailable
            }

            // Top 5 videos in period
            try {
                JsonNode topNode = getJson(
                        buildAnalyticsUrl(start, end, "views,estimatedMinutesWatched,subscribersGained", "video", "-views", 5),
                        accessToken);
                JsonNode topRows = topNode.path("rows");
                if (topRows.isArray() && !topRows.isEmpty()) {
                    List<String> ids = new ArrayList<>();
                    List<TopVideoRaw> raws = new ArrayList<>();
                    for (JsonNode r : topRows) {
                        if (r.size() >= 4) {
                            String vidId = r.get(0).asText("");
                            if (!vidId.isBlank()) {
                                ids.add(vidId);
                                double wh = Math.round((r.get(2).asDouble(0) / 60.0) * 100.0) / 100.0;
                                raws.add(new TopVideoRaw(vidId, r.get(1).asLong(0), wh, r.get(3).asLong(0)));
                            }
                        }
                    }
                    Map<String, VideoSnippetInfo> metaMap = new HashMap<>();
                    if (!ids.isEmpty()) {
                        String batchUrl = YT_DATA_VIDEOS_URL + "?part=snippet&id="
                                + URLEncoder.encode(String.join(",", ids), StandardCharsets.UTF_8);
                        JsonNode batchRes = getJson(batchUrl, accessToken);
                        incrementQuota(userId, channelId, 1);
                        for (JsonNode vItem : batchRes.path("items")) {
                            String vId = vItem.path("id").asText("");
                            JsonNode vSnip = vItem.path("snippet");
                            metaMap.put(vId, new VideoSnippetInfo(
                                    vSnip.path("title").asText(vId),
                                    pickThumbnailUrl(vSnip.path("thumbnails"))
                            ));
                        }
                    }
                    for (TopVideoRaw raw : raws) {
                        VideoSnippetInfo info = metaMap.get(raw.videoId());
                        topVideos.add(new TopVideoDto(
                                raw.videoId(),
                                info != null ? info.title() : raw.videoId(),
                                info != null ? info.thumbnailUrl() : null,
                                raw.views(),
                                raw.watchHours(),
                                raw.subscribersGained()
                        ));
                    }
                }
            } catch (Exception ignored) {
                // top videos list is optional
            }
        } catch (Exception ex) {
            analyticsNote = "YouTube Analytics details unavailable: " + ex.getMessage();
        }

        Instant fetchedAt = Instant.now();
        ChannelOverviewDto dto = new ChannelOverviewDto(
                connected.channelId(), chTitle, customUrl, chThumb,
                subscribers, hiddenSubs, lifetimeViews, totalVideos,
                days, start.toString(), end.toString(),
                current, previous, daily, topVideos, analyticsNote,
                fetchedAt.toString(), false
        );
        saveAnalyticsSnapshot(userId, channelId, days, dto, fetchedAt);
        return dto;
    }

    public Optional<ChannelOverviewDto> getSavedAnalyticsSnapshot(long userId, long channelId, int requestedDays) {
        channelService.assertOwnsChannel(userId, channelId);
        int days = (requestedDays == 7 || requestedDays == 90) ? requestedDays : 28;
        return jdbc.sql("""
                SELECT payload_json, fetched_at
                FROM channel_analytics_snapshots
                WHERE user_id = :userId AND channel_id = :channelId AND window_days = :days
                """)
                .param("userId", userId).param("channelId", channelId).param("days", days)
                .query((rs, rowNum) -> {
                    String raw = rs.getString("payload_json");
                    Timestamp ts = rs.getTimestamp("fetched_at");
                    ChannelOverviewDto parsed = jsonMapper.readValue(raw, ChannelOverviewDto.class);
                    return new ChannelOverviewDto(
                            parsed.youtubeChannelId(), parsed.channelTitle(), parsed.customUrl(), parsed.thumbnailUrl(),
                            parsed.subscribers(), parsed.hiddenSubscriberCount(), parsed.lifetimeViews(), parsed.totalVideos(),
                            parsed.days(), parsed.startDate(), parsed.endDate(),
                            parsed.current(), parsed.previous(), parsed.daily(), parsed.topVideos(), parsed.analyticsNote(),
                            ts != null ? ts.toInstant().toString() : parsed.fetchedAt(), true
                    );
                })
                .optional();
    }

    @Transactional
    public void saveAnalyticsSnapshot(long userId, long channelId, int days, ChannelOverviewDto dto, Instant fetchedAt) {
        String payload = jsonMapper.writeValueAsString(dto);
        int updated = jdbc.sql("""
                UPDATE channel_analytics_snapshots
                SET payload_json = :payload, fetched_at = :ts
                WHERE user_id = :userId AND channel_id = :channelId AND window_days = :days
                """)
                .param("payload", payload).param("ts", Timestamp.from(fetchedAt))
                .param("userId", userId).param("channelId", channelId).param("days", days)
                .update();
        if (updated == 0) {
            jdbc.sql("""
                    INSERT INTO channel_analytics_snapshots (user_id, channel_id, window_days, payload_json, fetched_at)
                    VALUES (:userId, :channelId, :days, :payload, :ts)
                    """)
                    .param("userId", userId).param("channelId", channelId).param("days", days)
                    .param("payload", payload).param("ts", Timestamp.from(fetchedAt))
                    .update();
        }
    }

    private String buildAnalyticsUrl(
            LocalDate start, LocalDate end, String metrics, String dimensions, String sort, Integer maxResults
    ) {
        StringBuilder sb = new StringBuilder(YT_ANALYTICS_REPORTS_URL)
                .append("?ids=").append(URLEncoder.encode("channel==MINE", StandardCharsets.UTF_8))
                .append("&startDate=").append(start)
                .append("&endDate=").append(end)
                .append("&metrics=").append(URLEncoder.encode(metrics, StandardCharsets.UTF_8));
        if (dimensions != null && !dimensions.isBlank()) {
            sb.append("&dimensions=").append(URLEncoder.encode(dimensions, StandardCharsets.UTF_8));
        }
        if (sort != null && !sort.isBlank()) {
            sb.append("&sort=").append(URLEncoder.encode(sort, StandardCharsets.UTF_8));
        }
        if (maxResults != null && maxResults > 0) {
            sb.append("&maxResults=").append(maxResults);
        }
        return sb.toString();
    }

    private PeriodMetrics parsePeriodMetrics(JsonNode row) {
        long views = row.get(0).asLong(0);
        double watchHours = Math.round((row.get(1).asDouble(0) / 60.0) * 100.0) / 100.0;
        int avgViewDurationSec = (int) Math.round(row.get(2).asDouble(0));
        double avgViewPct = Math.round(row.get(3).asDouble(0) * 10.0) / 10.0;
        long likes = row.get(4).asLong(0);
        long comments = row.get(5).asLong(0);
        long shares = row.get(6).asLong(0);
        long subsGained = row.get(7).asLong(0);
        long subsLost = row.get(8).asLong(0);
        return new PeriodMetrics(views, watchHours, avgViewDurationSec, avgViewPct, likes, comments, shares, subsGained, subsLost);
    }

    private record ConnectedChannel(String channelId, String channelTitle) {}
    private record TopVideoRaw(String videoId, long views, double watchHours, long subscribersGained) {}
    private record VideoSnippetInfo(String title, String thumbnailUrl) {}
    public record PeriodMetrics(
            long views,
            double watchHours,
            int avgViewDurationSec,
            double avgViewPercentage,
            long likes,
            long comments,
            long shares,
            long subscribersGained,
            long subscribersLost
    ) {}
    public record DailyPoint(String date, long views, double watchHours) {}
    public record TopVideoDto(
            String youtubeVideoId,
            String title,
            String thumbnailUrl,
            long views,
            double watchHours,
            long subscribersGained
    ) {}
    public record ChannelOverviewDto(
            String youtubeChannelId,
            String channelTitle,
            String customUrl,
            String thumbnailUrl,
            Long subscribers,
            boolean hiddenSubscriberCount,
            long lifetimeViews,
            long totalVideos,
            int days,
            String startDate,
            String endDate,
            PeriodMetrics current,
            PeriodMetrics previous,
            List<DailyPoint> daily,
            List<TopVideoDto> topVideos,
            String analyticsNote,
            String fetchedAt,
            boolean fromCache
    ) {}
    public record TokenBundle(String accessToken, String refreshToken, String accessExpiresAt, String channelTitle) {}
    public record ConnectResult(String youtubeChannelId, String channelTitle, Instant tokenExpiresAt) {}
    public record VideoStatsDto(
            String youtubeVideoId,
            String title,
            String thumbnailUrl,
            Integer durationSec,
            String publishedAt,
            String youtubeChannelId,
            String youtubeChannelTitle,
            long views,
            Long likes,
            Long comments,
            Double watchHours,
            Integer avgViewDurationSec,
            String analyticsNote
    ) {}
}
