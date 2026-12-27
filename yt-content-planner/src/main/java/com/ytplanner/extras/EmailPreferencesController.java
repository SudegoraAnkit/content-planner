package com.ytplanner.extras;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.common.ApiException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/email-preferences")
public class EmailPreferencesController {

    private final JdbcClient jdbc;
    private final CurrentUser currentUser;

    public EmailPreferencesController(JdbcClient jdbc, CurrentUser currentUser) {
        this.jdbc = jdbc;
        this.currentUser = currentUser;
    }

    @GetMapping
    public EmailPrefDto get() {
        long userId = currentUser.requireUserId();
        ensureExists(userId);
        return jdbc.sql("SELECT * FROM email_preferences WHERE user_id = :userId")
                .param("userId", userId)
                .query((rs, rowNum) -> new EmailPrefDto(
                        rs.getBoolean("weekly_plan_enabled"),
                        rs.getBoolean("slot_reminder_enabled"),
                        rs.getInt("reminder_hours_before"),
                        rs.getBoolean("upload_success_enabled"),
                        rs.getBoolean("upload_failed_enabled"),
                        rs.getString("quiet_start"),
                        rs.getString("quiet_end"),
                        rs.getString("recipient_email"),
                        rs.getTimestamp("updated_at").toInstant()
                ))
                .single();
    }

    @PutMapping
    public EmailPrefDto update(@RequestBody UpdateEmailPrefRequest req) {
        long userId = currentUser.requireUserId();
        ensureExists(userId);
        int reminderHours = req.reminderHoursBefore();
        if (reminderHours < 24 || reminderHours > 48) {
            throw ApiException.badRequest("INVALID_REMINDER_WINDOW", "Slot reminder must be between 24 and 48 hours before the upload slot.");
        }
        jdbc.sql("""
                UPDATE email_preferences
                SET weekly_plan_enabled = :weekly,
                    slot_reminder_enabled = :reminder,
                    reminder_hours_before = :hours,
                    upload_success_enabled = :okMail,
                    upload_failed_enabled = :failMail,
                    quiet_start = :qStart,
                    quiet_end = :qEnd,
                    recipient_email = :email,
                    updated_at = CURRENT_TIMESTAMP
                WHERE user_id = :userId
                """)
                .param("weekly", req.weeklyPlanEnabled())
                .param("reminder", req.slotReminderEnabled())
                .param("hours", reminderHours)
                .param("okMail", req.uploadSuccessEnabled())
                .param("failMail", req.uploadFailedEnabled())
                .param("qStart", req.quietStart() == null || req.quietStart().isBlank() ? "22:00" : req.quietStart().trim())
                .param("qEnd", req.quietEnd() == null || req.quietEnd().isBlank() ? "08:00" : req.quietEnd().trim())
                .param("email", req.recipientEmail() == null ? null : req.recipientEmail().trim())
                .param("userId", userId)
                .update();
        return get();
    }

    private void ensureExists(long userId) {
        Integer count = jdbc.sql("SELECT COUNT(*) FROM email_preferences WHERE user_id = :userId")
                .param("userId", userId).query(Integer.class).single();
        if (count == 0) {
            jdbc.sql("INSERT INTO email_preferences (user_id) VALUES (:userId)").param("userId", userId).update();
        }
    }

    public record EmailPrefDto(
            boolean weeklyPlanEnabled,
            boolean slotReminderEnabled,
            int reminderHoursBefore,
            boolean uploadSuccessEnabled,
            boolean uploadFailedEnabled,
            String quietStart,
            String quietEnd,
            String recipientEmail,
            Instant updatedAt
    ) {}

    public record UpdateEmailPrefRequest(
            boolean weeklyPlanEnabled,
            boolean slotReminderEnabled,
            int reminderHoursBefore,
            boolean uploadSuccessEnabled,
            boolean uploadFailedEnabled,
            String quietStart,
            String quietEnd,
            String recipientEmail
    ) {}
}
