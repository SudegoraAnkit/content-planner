package com.ytplanner.extras;

import com.ytplanner.common.ApiException;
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
    private final JsonMapper jsonMapper;
    private final HttpClient httpClient;

    public GeminiClient(AppProperties properties, JsonMapper jsonMapper) {
        this.properties = properties;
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
            HttpResponse<String> res = httpClient.send(req, HttpResponse.BodyHandlers.ofString());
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
        String langRule = "Hinglish".equalsIgnoreCase(language)
                ? "Write in natural conversational Hinglish using Roman script (how Indian YouTubers speak daily). Do NOT write formal Shuddh Hindi or Devanagari."
                : "Write strictly in " + language + ".";

        String jobInstruction = switch (jobType) {
            case "HOOKS" -> "Write 3 punchy 10–15 second YouTube opening hooks. Number them 1–3.";
            case "TITLES" -> "Write 5 clickable, honest YouTube video title options under 65 characters. Number them 1–5.";
            case "OUTLINE" -> "Write a tight shoot-ready video outline with Hook, 3–5 main sections, and Outro/CTA.";
            case "CHAPTERS" -> "Produce YouTube chapters starting at 00:00, with at least 3 chapters and each at least 10 seconds long. Format one per line as `MM:SS Title`.";
            case "DESCRIPTION" -> "Write an engaging, SEO-friendly YouTube description (2 short paragraphs + 3 bullet takeaways).";
            case "TAGS" -> "Return 12–18 relevant comma-separated YouTube search tags on one single line.";
            case "REVIEW" -> "Review the video draft honestly for Indian YouTube retention: hook clarity, pacing/B-roll notes, title promise, and ASCI/AI disclosure reminders.";
            default -> "Help improve this YouTube video draft.";
        };

        StringBuilder sb = new StringBuilder();
        sb.append("You are an expert YouTube producer helping an Indian creator.\n");
        sb.append("Language rule: ").append(langRule).append("\n");
        if (audience != null && !audience.isBlank()) sb.append("Audience: ").append(audience).append("\n");
        if (tone != null && !tone.isBlank()) sb.append("Tone: ").append(tone).append("\n");
        if (channelRules != null && !channelRules.isEmpty()) {
            sb.append("Channel rules to respect:\n");
            for (String r : channelRules) sb.append("- ").append(r).append("\n");
        }
        sb.append("\nTask: ").append(jobInstruction).append("\n");
        sb.append("Video title: ").append(videoTitle).append("\n");
        if (existingChapters != null && !existingChapters.isBlank() && "CHAPTERS".equals(jobType)) {
            sb.append("Existing script block chapters:\n").append(existingChapters).append("\n");
        }
        if (currentText != null && !currentText.isBlank()) {
            sb.append("Current draft text:\n").append(truncate(currentText, 2500)).append("\n");
        }
        sb.append("\nReturn only the requested output with no preamble.");
        return sb.toString();
    }

    private static String truncate(String s, int max) {
        if (s == null) return "";
        return s.length() <= max ? s : s.substring(0, max) + "…";
    }
}
