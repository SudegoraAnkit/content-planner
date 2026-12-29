package com.ytplanner.extras;

import com.ytplanner.common.ApiException;
import com.ytplanner.common.RateLimitService;
import com.ytplanner.config.AppProperties;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * Lightweight server-side Google Gemini REST client. API key never leaves the backend.
 */
@Component
public class GeminiClient {

    private static final String GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

    private final AppProperties properties;
    private final RateLimitService rateLimitService;
    private final JsonMapper jsonMapper;
    private final HttpClient httpClient;

    public GeminiClient(AppProperties properties, RateLimitService rateLimitService, JsonMapper jsonMapper) {
        this.properties = properties;
        this.rateLimitService = rateLimitService;
        this.jsonMapper = jsonMapper;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();
    }

    public boolean isConfigured() {
        return properties.ai() != null && properties.ai().isConfigured();
    }

    public String generate(String prompt) {
        if (!isConfigured()) {
            throw ApiException.badRequest("AI_NOT_CONFIGURED", "AI_API_KEY is not configured on the server.");
        }
        String model = (properties.ai().model() == null || properties.ai().model().isBlank())
                ? "gemini-2.5-flash"
                : properties.ai().model().trim();
        String apiKey = properties.ai().apiKey().trim();
        String url = GEMINI_BASE + model + ":generateContent";

        Map<String, Object> payload = Map.of(
                "contents", List.of(Map.of(
                        "parts", List.of(Map.of("text", prompt))
                ))
        );

        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .timeout(Duration.ofSeconds(30))
                    .POST(HttpRequest.BodyPublishers.ofString(jsonMapper.writeValueAsString(payload)))
                    .build();
            HttpResponse<String> res = rateLimitService.executeWithRetry("Gemini API",
                    () -> httpClient.send(req, HttpResponse.BodyHandlers.ofString()));
            if (res.statusCode() < 200 || res.statusCode() >= 300) {
                throw ApiException.badRequest("AI_API_ERROR",
                        "Gemini returned HTTP " + res.statusCode() + ": " + truncate(res.body(), 240));
            }
            JsonNode root = jsonMapper.readTree(res.body());
            JsonNode textNode = root.path("candidates").path(0).path("content").path("parts").path(0).path("text");
            String text = textNode.asText("").trim();
            if (text.isBlank()) {
                throw ApiException.badRequest("AI_EMPTY_RESPONSE", "Gemini returned an empty response. Try again.");
            }
            return text;
        } catch (ApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw ApiException.badRequest("AI_API_ERROR", "Could not reach Gemini API: " + ex.getMessage());
        }
    }

    public record StrategyContext(
            String channelName,
            String language,
            String audience,
            String tone,
            List<String> channelRules,
            boolean youtubeConnected,
            String youtubeChannelId,
            String youtubeStatsSummary,
            List<String> topPerformingTitles,
            String videoFormat,
            String collectionTitle,
            String groupTitle,
            String videoTitle,
            String videoDescription,
            String currentText,
            String existingChapters
    ) {}

    public static String buildCreatorPrompt(
            String jobType,
            String language,
            String audience,
            String tone,
            List<String> channelRules,
            String videoTitle,
            String currentText,
            String existingChapters
    ) {
        return buildCreatorPrompt(jobType, new StrategyContext(
                null, language, audience, tone, channelRules,
                false, null, null, List.of(),
                null, null, null, videoTitle, null, currentText, existingChapters
        ));
    }

    public static String buildCreatorPrompt(String jobType, StrategyContext ctx) {
        String language = ctx.language() == null || ctx.language().isBlank() ? "Hinglish" : ctx.language();
        String langRule = "Hinglish".equalsIgnoreCase(language)
                ? "Write in natural conversational Hinglish using Roman script (how Indian YouTubers speak daily). Do NOT write formal Shuddh Hindi or Devanagari."
                : "Write strictly in " + language + ".";

        String jobInstruction = switch (jobType) {
            case "HOOKS" -> "Write 3 punchy 10–15 second YouTube opening hooks. Number them 1–3.";
            case "TITLES" -> """
                    Act as a senior YouTube content strategist and packaging expert for Indian creators.
                    Analyze the current title, channel identity, course/module context, and top-performing titles (if provided).
                    Output in this exact clean format:
                    BEST: <single strongest YouTube title under 65 characters>
                    WHY: <one short sentence explaining why this beats the current title>
                    OPTIONS:
                    1. [Curiosity] <title under 65 chars>
                    2. [Benefit] <title under 65 chars>
                    3. [Mistake/Warning] <title under 65 chars>
                    4. [Search/SEO] <title under 65 chars>
                    Keep every title honest, specific, high-CTR, and natural for the audience (no empty clickbait).
                    """;
            case "OUTLINE" -> "Write a tight shoot-ready video outline with Hook, 3–5 main sections, and Outro/CTA.";
            case "CHAPTERS" -> "Produce YouTube chapters starting at 00:00, with at least 3 chapters and each at least 10 seconds long. Format one per line as `MM:SS Title`.";
            case "DESCRIPTION" -> "Write an engaging, SEO-friendly YouTube description (2 short paragraphs + 3 bullet takeaways).";
            case "TAGS" -> "Return 12–18 relevant comma-separated YouTube search tags on one single line.";
            case "REVIEW" -> "Review the video draft honestly for Indian YouTube retention: hook clarity, pacing/B-roll notes, title promise, and ASCI/AI disclosure reminders.";
            default -> "Help improve this YouTube video draft.";
        };

        StringBuilder sb = new StringBuilder();
        sb.append("You are an expert YouTube content strategist helping an Indian creator.\n");
        sb.append("Language rule: ").append(langRule).append("\n");
        if (ctx.channelName() != null && !ctx.channelName().isBlank()) {
            sb.append("Channel name: ").append(ctx.channelName()).append("\n");
        }
        if (ctx.audience() != null && !ctx.audience().isBlank()) {
            sb.append("Audience: ").append(ctx.audience()).append("\n");
        }
        if (ctx.tone() != null && !ctx.tone().isBlank()) {
            sb.append("Tone: ").append(ctx.tone()).append("\n");
        }
        if (ctx.youtubeConnected()) {
            sb.append("YouTube connected: yes");
            if (ctx.youtubeChannelId() != null && !ctx.youtubeChannelId().isBlank()) {
                sb.append(" (").append(ctx.youtubeChannelId()).append(")");
            }
            sb.append("\n");
            if (ctx.youtubeStatsSummary() != null && !ctx.youtubeStatsSummary().isBlank()) {
                sb.append("Channel snapshot: ").append(ctx.youtubeStatsSummary()).append("\n");
            }
        }
        if (ctx.topPerformingTitles() != null && !ctx.topPerformingTitles().isEmpty()) {
            sb.append("Recent/top-performing videos on this channel:\n");
            for (String t : ctx.topPerformingTitles()) sb.append("- ").append(t).append("\n");
        }
        if (ctx.channelRules() != null && !ctx.channelRules().isEmpty()) {
            sb.append("Channel rules to respect:\n");
            for (String r : ctx.channelRules()) sb.append("- ").append(r).append("\n");
        }
        if (ctx.videoFormat() != null && !ctx.videoFormat().isBlank()) {
            sb.append("Video format: ").append(ctx.videoFormat()).append("\n");
        }
        if (ctx.collectionTitle() != null && !ctx.collectionTitle().isBlank()) {
            sb.append("Part of series: ").append(ctx.collectionTitle());
            if (ctx.groupTitle() != null && !ctx.groupTitle().isBlank()) {
                sb.append(" > ").append(ctx.groupTitle());
            }
            sb.append("\n");
        }
        sb.append("\nTask:\n").append(jobInstruction).append("\n");
        sb.append("Current video title: ").append(ctx.videoTitle()).append("\n");
        if (ctx.videoDescription() != null && !ctx.videoDescription().isBlank()) {
            sb.append("Video description / summary:\n").append(truncate(ctx.videoDescription(), 1200)).append("\n");
        }
        if (ctx.existingChapters() != null && !ctx.existingChapters().isBlank() && "CHAPTERS".equals(jobType)) {
            sb.append("Existing script block chapters:\n").append(ctx.existingChapters()).append("\n");
        }
        if (ctx.currentText() != null && !ctx.currentText().isBlank() && !"TITLES".equals(jobType)) {
            sb.append("Current draft text:\n").append(truncate(ctx.currentText(), 2500)).append("\n");
        }
        sb.append("\nReturn only the requested output with no extra preamble.");
        return sb.toString();
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "…";
    }
}
