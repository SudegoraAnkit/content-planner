package com.ytplanner;

import com.ytplanner.plan.ChecklistService;
import com.ytplanner.plan.PlanModels.ScriptBlockDto;
import com.ytplanner.youtube.YouTubeService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class YtContentPlannerApplicationTests {

    @Autowired
    JdbcClient jdbc;

    @Autowired
    ChecklistService checklistService;

    @Test
    void contextLoadsAndFestivals2027Seeded() {
        Integer total = jdbc.sql("SELECT COUNT(*) FROM festivals").query(Integer.class).single();
        assertEquals(17, total);

        List<String> moonSighting = jdbc.sql("SELECT name FROM festivals WHERE date_may_change = TRUE ORDER BY festival_date")
                .query(String.class).list();
        assertEquals(List.of("Id-ul-Fitr", "Id-ul-Zuha (Bakrid)", "Muharram", "Milad-un-Nabi"), moonSighting);
    }

    @Test
    void checklistEnforcesAsciNov2026AndItRules2026() {
        // Unanswered paid promotion and synthetic content must block readiness
        var blocked = checklistService.evaluate(
                "Test Video", "Desc", "ONE_OFF", "PRIVATE",
                null, 90, null, "16:9", null, "FINANCE_SEBI",
                "NOTES", "Hello script", List.of()
        );
        assertFalse(blocked.ready());

        // Under 15s paid promotion => 3s label
        var asciShort = checklistService.computeAsci(true, 12, null, "NONE");
        assertEquals(3, asciShort.labelDurationSec());

        // 75s paid promotion => ceil(75/3) = 25s
        var asciMid = checklistService.computeAsci(true, 75, null, "NONE");
        assertEquals(25, asciMid.labelDurationSec());

        // >=120s requires brand section duration
        var asciLong = checklistService.computeAsci(true, 300, 45, "HEALTH_QUALIFICATIONS");
        assertEquals(45, asciLong.labelDurationSec());
        assertNotNull(asciLong.qualificationReminder());
    }

    @Test
    void chaptersAndShortsValidationWork() {
        List<ScriptBlockDto> validBlocks = List.of(
                new ScriptBlockDto(null, 0, 15, "Hook", "Close-up", "Hi", 0),
                new ScriptBlockDto(null, 15, 45, "Problem", "Screen", "Why", 1),
                new ScriptBlockDto(null, 45, 90, "Fix", "Demo", "How", 2)
        );
        assertTrue(checklistService.checkChapters(validBlocks, 90).valid());
        assertTrue(checklistService.generateChapters(validBlocks).startsWith("00:00 Hook"));

        List<ScriptBlockDto> badStart = List.of(
                new ScriptBlockDto(null, 5, 20, "Hook", "", "", 0),
                new ScriptBlockDto(null, 20, 40, "Body", "", "", 1),
                new ScriptBlockDto(null, 40, 60, "End", "", "", 2)
        );
        assertFalse(checklistService.checkChapters(badStart, 60).valid());

        var badShort = checklistService.evaluate(
                "Too long short", "Desc", "SHORT", "PRIVATE",
                false, 200, null, "16:9", false, "NONE",
                "NOTES", "Script", List.of()
        );
        assertFalse(badShort.ready());
    }

    @Test
    void extractsYouTubeVideoIdsFromSupportedUrls() {
        assertEquals("dQw4w9WgXcQ", YouTubeService.extractVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
        assertEquals("dQw4w9WgXcQ", YouTubeService.extractVideoId("https://youtu.be/dQw4w9WgXcQ?t=42"));
        assertEquals("dQw4w9WgXcQ", YouTubeService.extractVideoId("https://www.youtube.com/shorts/dQw4w9WgXcQ"));
        assertEquals("dQw4w9WgXcQ", YouTubeService.extractVideoId("dQw4w9WgXcQ"));
        assertNull(YouTubeService.extractVideoId("https://example.com/not-youtube"));
    }

    @Test
    void rejectsVideoFromDifferentYouTubeChannel() {
        assertDoesNotThrow(() -> YouTubeService.assertMatchingChannel(
                "UC_TECHMOODLY", "TechMoodly", "UC_TECHMOODLY", "TechMoodly"));

        var ex = assertThrows(com.ytplanner.common.ApiException.class,
                () -> YouTubeService.assertMatchingChannel(
                        "UC_TECHMOODLY", "TechMoodly", "UC_OTHER", "Other Channel"));
        assertEquals("YOUTUBE_CHANNEL_MISMATCH", ex.getCode());
        assertTrue(ex.getMessage().contains("TechMoodly"));
        assertTrue(ex.getMessage().contains("Other Channel"));
        assertTrue(ex.getMessage().contains("UC_TECHMOODLY"));
        assertTrue(ex.getMessage().contains("UC_OTHER"));
    }

    @Test
    void parsesYouTubeIsoDurations() {
        assertEquals(92, YouTubeService.parseIsoDurationSec("PT1M32S"));
        assertEquals(3665, YouTubeService.parseIsoDurationSec("PT1H1M5S"));
        assertEquals(45, YouTubeService.parseIsoDurationSec("PT45S"));
        assertNull(YouTubeService.parseIsoDurationSec("invalid"));
    }

    @Test
    void geminiPromptRespectsHinglishToneAndChannelRules() {
        String prompt = com.ytplanner.extras.GeminiClient.buildCreatorPrompt("TITLES",
                new com.ytplanner.extras.GeminiClient.StrategyContext(
                        "TechMoodly", "Hinglish", "Indian Java devs", "Friendly",
                        List.of("Avoid clickbait"), true, "UC_TEST", null,
                        List.of("Odoo ORM Secrets (12500 views)"),
                        "COURSE", "Odoo 20", "Domain Understanding",
                        "What is in this course?", "Overview of modules", "", null));
        assertTrue(prompt.contains("content strategist"));
        assertTrue(prompt.contains("TechMoodly"));
        assertTrue(prompt.contains("Odoo ORM Secrets (12500 views)"));
        assertTrue(prompt.contains("Odoo 20 > Domain Understanding"));
        assertTrue(prompt.contains("Do NOT write formal Shuddh Hindi"));
        assertTrue(prompt.contains("Avoid clickbait"));
        assertTrue(prompt.contains("BEST:"));
    }

    @Test
    void rateLimiterBlocksBurstAboveLimitAndIdentifiesRetryableStatuses() {
        var limiter = new com.ytplanner.common.RateLimitService();
        assertTrue(limiter.tryAcquire("test:user1", 2, 60).allowed());
        assertTrue(limiter.tryAcquire("test:user1", 2, 60).allowed());
        var blocked = limiter.tryAcquire("test:user1", 2, 60);
        assertFalse(blocked.allowed());
        assertTrue(blocked.retryAfterSeconds() >= 1);

        assertTrue(com.ytplanner.common.RateLimitService.isRetryableStatus(429));
        assertTrue(com.ytplanner.common.RateLimitService.isRetryableStatus(503));
        assertFalse(com.ytplanner.common.RateLimitService.isRetryableStatus(400));
        assertFalse(com.ytplanner.common.RateLimitService.isRetryableStatus(403));
    }
}
