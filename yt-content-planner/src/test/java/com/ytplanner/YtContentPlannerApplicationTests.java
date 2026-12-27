package com.ytplanner;

import com.ytplanner.plan.ChecklistService;
import com.ytplanner.plan.PlanModels.ScriptBlockDto;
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
}
