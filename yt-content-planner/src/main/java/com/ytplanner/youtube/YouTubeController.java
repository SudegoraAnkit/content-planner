package com.ytplanner.youtube;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.channel.ChannelService;
import com.ytplanner.youtube.YouTubeService.VideoStatsDto;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class YouTubeController {

    private static final String SESSION_STATE_KEY = "YT_OAUTH_STATE";
    private static final String SESSION_CHANNEL_KEY = "YT_OAUTH_CHANNEL_ID";

    private final YouTubeService youtubeService;
    private final ChannelService channelService;
    private final CurrentUser currentUser;

    public YouTubeController(YouTubeService youtubeService, ChannelService channelService, CurrentUser currentUser) {
        this.youtubeService = youtubeService;
        this.channelService = channelService;
        this.currentUser = currentUser;
    }

    @GetMapping("/channels/{channelId}/youtube/connect-url")
    public Map<String, Object> connectUrl(@PathVariable long channelId, HttpServletRequest request) {
        long userId = currentUser.requireUserId();
        channelService.assertOwnsChannel(userId, channelId);

        String state = UUID.randomUUID().toString();
        HttpSession session = request.getSession(true);
        session.setAttribute(SESSION_STATE_KEY, state);
        session.setAttribute(SESSION_CHANNEL_KEY, channelId);

        String redirectUri = buildCallbackUri(request);
        String authUrl = youtubeService.buildAuthorizationUrl(state, redirectUri);
        return Map.of("url", authUrl, "redirectUri", redirectUri);
    }

    @GetMapping("/youtube/callback")
    public ResponseEntity<Void> callback(
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error,
            HttpServletRequest request
    ) {
        HttpSession session = request.getSession(false);
        String expectedState = session != null ? (String) session.getAttribute(SESSION_STATE_KEY) : null;
        Long channelId = session != null ? (Long) session.getAttribute(SESSION_CHANNEL_KEY) : null;
        if (session != null) {
            session.removeAttribute(SESSION_STATE_KEY);
            session.removeAttribute(SESSION_CHANNEL_KEY);
        }

        if (error != null && !error.isBlank()) {
            return redirect("/?youtubeError=" + encode("Google returned: " + error));
        }
        if (expectedState == null || !expectedState.equals(state) || channelId == null) {
            return redirect("/?youtubeError=" + encode("YouTube connect session expired or invalid. Please try again."));
        }
        if (code == null || code.isBlank()) {
            return redirect("/?youtubeError=" + encode("Missing authorization code from Google."));
        }
        try {
            long userId = currentUser.requireUserId();
            youtubeService.handleCallback(userId, channelId, code, buildCallbackUri(request));
            return redirect("/?youtubeConnected=1");
        } catch (Exception ex) {
            return redirect("/?youtubeError=" + encode(ex.getMessage() == null ? "Failed to connect YouTube" : ex.getMessage()));
        }
    }

    @DeleteMapping("/channels/{channelId}/youtube")
    public Map<String, String> disconnect(@PathVariable long channelId) {
        youtubeService.disconnect(currentUser.requireUserId(), channelId);
        return Map.of("status", "disconnected");
    }

    @PostMapping("/channels/{channelId}/youtube/fetch-stats")
    public VideoStatsDto fetchStats(@PathVariable long channelId, @RequestBody FetchStatsRequest request) {
        return youtubeService.fetchVideoStats(currentUser.requireUserId(), channelId, request.youtubeUrl());
    }

    @GetMapping("/channels/{channelId}/youtube/analytics")
    public YouTubeService.ChannelOverviewDto channelAnalytics(
            @PathVariable long channelId,
            @RequestParam(defaultValue = "28") int days
    ) {
        return youtubeService.fetchChannelOverview(currentUser.requireUserId(), channelId, days);
    }

    private String buildCallbackUri(HttpServletRequest request) {
        String scheme = request.getScheme();
        String serverName = request.getServerName();
        int port = request.getServerPort();
        boolean defaultPort = ("http".equalsIgnoreCase(scheme) && port == 80)
                || ("https".equalsIgnoreCase(scheme) && port == 443);
        return scheme + "://" + serverName + (defaultPort ? "" : ":" + port) + "/api/youtube/callback";
    }

    private ResponseEntity<Void> redirect(String target) {
        return ResponseEntity.status(302).location(URI.create(target)).build();
    }

    private String encode(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8);
    }

    public record FetchStatsRequest(String youtubeUrl) {}
}
