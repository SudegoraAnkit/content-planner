package com.ytplanner.extras;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.channel.ChannelModels.CreateRuleRequest;
import com.ytplanner.channel.ChannelService;
import com.ytplanner.common.ApiException;
import com.ytplanner.config.AppProperties;
import com.ytplanner.plan.PlanModels.VideoDetailDto;
import com.ytplanner.plan.PlanService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class AiAndOpsController {

    private final JdbcClient jdbc;
    private final PlanService planService;
    private final ChannelService channelService;
    private final GeminiClient geminiClient;
    private final CurrentUser currentUser;
    private final AppProperties properties;

    public AiAndOpsController(
            JdbcClient jdbc,
            PlanService planService,
            ChannelService channelService,
            GeminiClient geminiClient,
            CurrentUser currentUser,
            AppProperties properties
    ) {
        this.jdbc = jdbc;
        this.planService = planService;
        this.channelService = channelService;
        this.geminiClient = geminiClient;
        this.currentUser = currentUser;
        this.properties = properties;
    }

    @GetMapping("/videos/{videoId}/ai-suggestions")
    public List<AiSuggestionDto> listSuggestions(@PathVariable long videoId) {
        long userId = currentUser.requireUserId();
        planService.getVideo(userId, videoId);
        return jdbc.sql("SELECT * FROM ai_suggestions WHERE user_id = :userId AND video_id = :videoId ORDER BY created_at DESC, id DESC")
                .param("userId", userId)
                .param("videoId", videoId)
                .query((rs, rowNum) -> {
                    long rid = rs.getLong("saved_as_rule_id");
                    Long ruleId = rs.wasNull() ? null : rid;
                    return new AiSuggestionDto(
                            rs.getLong("id"),
                            rs.getLong("video_id"),
                            rs.getString("job_type"),
                            rs.getString("language"),
                            rs.getString("current_text"),
                            rs.getString("suggested_text"),
                            rs.getString("status"),
                            rs.getBoolean("pinned_to_video"),
                            ruleId,
                            rs.getTimestamp("created_at").toInstant()
                    );
                })
                .list();
    }

    @PostMapping("/videos/{videoId}/ai-suggestions")
    public Map<String, Object> generateSuggestion(@PathVariable long videoId, @RequestBody GenerateRequest req) {
        long userId = currentUser.requireUserId();
        VideoDetailDto video = planService.getVideo(userId, videoId);
        String jobType = req.jobType() == null ? "HOOKS" : req.jobType().trim().toUpperCase();
        String language = video.effectiveLanguage();
        String currentText = req.currentText() != null ? req.currentText() : "";
        String activeTitle = ("TITLES".equals(jobType) && !currentText.isBlank())
                ? currentText.trim()
                : video.title();
        var channel = channelService.getChannel(userId, video.channelId());

        // Gather top-performing saved titles from performance_checks (zero extra YouTube quota!)
        List<String> topTitles = jdbc.sql("""
                SELECT video_title, MAX(views) AS max_views
                FROM performance_checks
                WHERE user_id = :userId AND channel_id = :channelId
                  AND video_title IS NOT NULL AND video_title <> ''
                GROUP BY video_title
                ORDER BY max_views DESC
                LIMIT 5
                """)
                .param("userId", userId)
                .param("channelId", video.channelId())
                .query((rs, rowNum) -> rs.getString("video_title") + " (" + rs.getLong("max_views") + " views)")
                .list();

        String suggestion;
        boolean liveAi = geminiClient.isConfigured();
        if (liveAi) {
            var rules = channel.rules().stream().map(r -> r.ruleText()).toList();
            String prompt = GeminiClient.buildCreatorPrompt(jobType, new GeminiClient.StrategyContext(
                    channel.name(),
                    language,
                    video.effectiveAudience(),
                    video.effectiveTone(),
                    rules,
                    channel.youtubeConnected(),
                    channel.youtubeChannelId(),
                    null,
                    topTitles,
                    video.format(),
                    video.collectionTitle(),
                    video.groupTitle(),
                    activeTitle,
                    video.description(),
                    currentText,
                    video.generatedChapters()
            ));
            suggestion = geminiClient.generate(prompt);
        } else {
            suggestion = buildLocalDraft(jobType, language, activeTitle, video.generatedChapters());
        }

        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO ai_suggestions (user_id, channel_id, video_id, job_type, language, current_text, suggested_text, status)
                VALUES (:userId, :channelId, :videoId, :jobType, :lang, :curr, :sugg, 'PENDING')
                """)
                .param("userId", userId)
                .param("channelId", video.channelId())
                .param("videoId", videoId)
                .param("jobType", jobType)
                .param("lang", language)
                .param("curr", currentText)
                .param("sugg", suggestion)
                .update(kh, "id");

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("id", kh.getKey().longValue());
        res.put("liveAi", liveAi);
        res.put("language", language);
        res.put("suggestedText", suggestion);
        res.put("message", liveAi ? "Suggestion generated." : "AI_API_KEY is not configured yet — created an offline " + language + " starter draft.");
        return res;
    }

    @PatchMapping("/ai-suggestions/{id}")
    public Map<String, Object> decide(@PathVariable long id, @RequestBody DecisionRequest req) {
        long userId = currentUser.requireUserId();
        var row = jdbc.sql("SELECT * FROM ai_suggestions WHERE id = :id AND user_id = :userId")
                .param("id", id).param("userId", userId)
                .query((rs, rowNum) -> Map.of(
                        "channelId", rs.getLong("channel_id"),
                        "videoId", rs.getLong("video_id"),
                        "suggestedText", rs.getString("suggested_text")
                ))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Suggestion not found."));

        String status = req.status() == null ? "PENDING" : req.status().trim().toUpperCase();
        String text = (req.editedText() != null && !req.editedText().isBlank()) ? req.editedText() : (String) row.get("suggestedText");
        Long ruleId = null;
        if (Boolean.TRUE.equals(req.saveAsChannelRule())) {
            var rule = channelService.addRule(userId, (Long) row.get("channelId"),
                    new CreateRuleRequest(text, (Long) row.get("videoId")));
            ruleId = rule.id();
        }
        jdbc.sql("""
                UPDATE ai_suggestions
                SET status = :status,
                    suggested_text = :text,
                    pinned_to_video = COALESCE(:pinned, pinned_to_video),
                    saved_as_rule_id = COALESCE(:ruleId, saved_as_rule_id)
                WHERE id = :id AND user_id = :userId
                """)
                .param("status", status)
                .param("text", text)
                .param("pinned", req.pinToVideo())
                .param("ruleId", ruleId)
                .param("id", id)
                .param("userId", userId)
                .update();
        return Map.of("status", status, "savedAsRuleId", ruleId == null ? "" : ruleId);
    }

    @GetMapping("/channels/{channelId}/quota")
    public Map<String, Object> quota(@PathVariable long channelId) {
        long userId = currentUser.requireUserId();
        channelService.assertOwnsChannel(userId, channelId);
        LocalDate today = LocalDate.now(ZoneId.of("Asia/Kolkata"));
        var usage = jdbc.sql("SELECT uploads_used, units_used FROM youtube_quota_usage WHERE user_id = :userId AND channel_id = :channelId AND usage_date = :dt")
                .param("userId", userId).param("channelId", channelId).param("dt", today)
                .query((rs, rowNum) -> Map.of("uploadsUsed", rs.getInt("uploads_used"), "unitsUsed", rs.getInt("units_used")))
                .optional()
                .orElse(Map.of("uploadsUsed", 0, "unitsUsed", 0));

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("date", today.toString());
        out.put("uploadsUsed", usage.get("uploadsUsed"));
        out.put("uploadsLimit", properties.youtube().dailyUploadLimit());
        out.put("unitsUsed", usage.get("unitsUsed"));
        out.put("unitsLimit", properties.youtube().dailyQuotaLimit());
        out.put("thumbnailCostUnits", 50);
        out.put("captionsCostUnits", 400);
        return out;
    }

    @GetMapping("/jobs")
    public List<Map<String, Object>> listJobs(@RequestParam(required = false) Long channelId) {
        long userId = currentUser.requireUserId();
        String sql = channelId != null
                ? "SELECT id, channel_id, video_id, job_type, status, attempt_count, max_attempts, next_run_at, last_error, created_at FROM background_jobs WHERE user_id = :userId AND channel_id = :channelId ORDER BY created_at DESC LIMIT 50"
                : "SELECT id, channel_id, video_id, job_type, status, attempt_count, max_attempts, next_run_at, last_error, created_at FROM background_jobs WHERE user_id = :userId ORDER BY created_at DESC LIMIT 50";
        var spec = jdbc.sql(sql).param("userId", userId);
        if (channelId != null) {
            spec = spec.param("channelId", channelId);
        }
        return spec.query((rs, rowNum) -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", rs.getLong("id"));
            m.put("jobType", rs.getString("job_type"));
            m.put("status", rs.getString("status"));
            m.put("attemptCount", rs.getInt("attempt_count"));
            m.put("maxAttempts", rs.getInt("max_attempts"));
            m.put("lastError", rs.getString("last_error"));
            m.put("nextRunAt", rs.getTimestamp("next_run_at").toInstant().toString());
            return m;
        }).list();
    }

    private String buildLocalDraft(String jobType, String language, String title, String chapters) {
        boolean hinglish = "Hinglish".equalsIgnoreCase(language);
        return switch (jobType) {
            case "HOOKS" -> hinglish
                    ? "1. \"" + title + "\" — 90% log ye ek mistake kar dete hain.\n2. Seedha point pe aate hain: aaj hum dekhenge exact steps.\n3. End tak rukna, last step sabse important hai."
                    : "1. The one mistake most people make with \"" + title + "\".\n2. Here is the exact step-by-step breakdown.\n3. Stay till the end for the biggest takeaway.";
            case "TITLES" -> hinglish
                    ? "BEST: " + title + " — Complete Step-by-Step Guide\n"
                    + "WHY: Clear outcome + keeps it honest and searchable for Indian viewers.\n"
                    + "OPTIONS:\n"
                    + "1. [Curiosity] " + title + " — Jo Koi Nahi Batata\n"
                    + "2. [Benefit] 10 Minute Me Seekho: " + title + "\n"
                    + "3. [Mistake/Warning] " + title + " — Ye Galti Mat Karna!\n"
                    + "4. [Search/SEO] " + title + " Tutorial (Hinglish)"
                    : "BEST: " + title + " — Complete Step-by-Step Guide\n"
                    + "WHY: Clear outcome and strong search clarity.\n"
                    + "OPTIONS:\n"
                    + "1. [Curiosity] What Nobody Tells You About " + title + "\n"
                    + "2. [Benefit] Learn " + title + " the Easy Way\n"
                    + "3. [Mistake/Warning] Don't Make This Mistake: " + title + "\n"
                    + "4. [Search/SEO] " + title + " Full Tutorial";
            case "CHAPTERS" -> (chapters != null && !chapters.isBlank())
                    ? chapters
                    : "00:00 Intro\n00:30 Main problem\n02:00 Step-by-step walkthrough\n05:00 Common mistakes & wrap-up";
            case "TAGS" -> title.toLowerCase().replaceAll("[^a-z0-9\\s]", "").trim().replaceAll("\\s+", ", ")
                    + ", indian creators, " + language.toLowerCase();
            case "REVIEW" -> hinglish
                    ? "Check karo:\n- Pehle 15 seconds me hook clear hai?\n- Visual / B-roll changes har 8–12 seconds me aa rahe hain?\n- ASCI / Paid promotion & AI content answer fill kiya?"
                    : "Review checklist:\n- Is the hook sharp in the first 15 seconds?\n- Do visuals / B-roll change regularly?\n- Are paid promotion and synthetic content answered?";
            default -> hinglish
                    ? "Intro: " + title + " ke baare me short context.\nBody: 3 clear points examples ke saath.\nOutro: Next video idea aur CTA."
                    : "Intro: Context for " + title + ".\nBody: 3 clear points with examples.\nOutro: Summary and next step.";
        };
    }

    public record AiSuggestionDto(
            long id, long videoId, String jobType, String language,
            String currentText, String suggestedText, String status,
            boolean pinnedToVideo, Long savedAsRuleId, Instant createdAt
    ) {}

    public record GenerateRequest(String jobType, String currentText) {}
    public record DecisionRequest(String status, String editedText, Boolean pinToVideo, Boolean saveAsChannelRule) {}
}
