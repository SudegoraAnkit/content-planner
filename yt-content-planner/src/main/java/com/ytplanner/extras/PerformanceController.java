package com.ytplanner.extras;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.channel.ChannelService;
import com.ytplanner.common.CreatorConstants;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/performance-checks")
public class PerformanceController {

    private final JdbcClient jdbc;
    private final ChannelService channelService;
    private final CurrentUser currentUser;

    public PerformanceController(JdbcClient jdbc, ChannelService channelService, CurrentUser currentUser) {
        this.jdbc = jdbc;
        this.channelService = channelService;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<PerformanceCheckDto> list(
            @RequestParam long channelId,
            @RequestParam(required = false) Long videoId
    ) {
        long userId = currentUser.requireUserId();
        channelService.assertOwnsChannel(userId, channelId);
        String sql = videoId != null
                ? "SELECT * FROM performance_checks WHERE user_id = :userId AND channel_id = :channelId AND video_id = :videoId ORDER BY checked_at ASC, id ASC"
                : "SELECT * FROM performance_checks WHERE user_id = :userId AND channel_id = :channelId ORDER BY checked_at ASC, id ASC";
        var spec = jdbc.sql(sql).param("userId", userId).param("channelId", channelId);
        if (videoId != null) {
            spec = spec.param("videoId", videoId);
        }
        List<RawCheck> checks = spec.query((rs, rowNum) -> {
            long vid = rs.getLong("video_id");
            Long vId = rs.wasNull() ? null : vid;
            long likes = rs.getLong("likes");
            Long likesVal = rs.wasNull() ? null : likes;
            long comments = rs.getLong("comments");
            Long commentsVal = rs.wasNull() ? null : comments;
            double wh = rs.getDouble("watch_hours");
            Double whVal = rs.wasNull() ? null : wh;
            double rev = rs.getDouble("revenue_inr");
            Double revVal = rs.wasNull() ? null : rev;
            int avd = rs.getInt("avg_view_duration_sec");
            Integer avdVal = rs.wasNull() ? null : avd;
            double ctr = rs.getDouble("ctr_percent");
            Double ctrVal = rs.wasNull() ? null : ctr;
            return new RawCheck(
                    rs.getLong("id"), rs.getLong("channel_id"), vId,
                    rs.getString("youtube_url"), rs.getString("youtube_video_id"),
                    rs.getString("checkpoint"), rs.getTimestamp("checked_at").toInstant(),
                    rs.getLong("views"), likesVal, commentsVal, whVal, revVal, avdVal, ctrVal,
                    rs.getString("view_count_era"),
                    rs.getString("what_worked"), rs.getString("what_dragged"), rs.getString("next_experiment")
            );
        }).list();

        // Compute delta vs previous check per video (or URL) and flag Aug 27, 2026 view-count era mismatch.
        Map<String, RawCheck> prevByKey = new HashMap<>();
        List<PerformanceCheckDto> out = new ArrayList<>();
        for (RawCheck c : checks) {
            String key = c.videoId() != null ? "V:" + c.videoId() : "U:" + (c.youtubeUrl() == null ? c.id() : c.youtubeUrl());
            RawCheck prev = prevByKey.get(key);
            Long viewsDelta = prev != null ? c.views() - prev.views() : null;
            boolean notComparable = prev != null && !Objects.equals(prev.viewCountEra(), c.viewCountEra());
            String notComparableReason = notComparable
                    ? "Not directly comparable: crosses YouTube's 27 Aug 2026 view-count rule change."
                    : null;
            out.add(new PerformanceCheckDto(
                    c.id(), c.channelId(), c.videoId(), c.youtubeUrl(), c.youtubeVideoId(),
                    c.checkpoint(), c.checkedAt(), c.views(), viewsDelta, c.likes(), c.comments(),
                    c.watchHours(), c.revenueInr(), c.avgViewDurationSec(), c.ctrPercent(),
                    c.viewCountEra(), notComparable, notComparableReason,
                    c.whatWorked(), c.whatDragged(), c.nextExperiment()
            ));
            prevByKey.put(key, c);
        }
        Collections.reverse(out);
        return out;
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@RequestBody CreateCheckRequest req) {
        long userId = currentUser.requireUserId();
        channelService.assertOwnsChannel(userId, req.channelId());
        Instant checkedAt = req.checkedAt() != null ? req.checkedAt() : Instant.now();
        String era = CreatorConstants.viewCountEra(checkedAt);
        String checkpoint = (req.checkpoint() == null || req.checkpoint().isBlank()) ? "MANUAL" : req.checkpoint().trim().toUpperCase();
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO performance_checks (
                    user_id, channel_id, video_id, youtube_url, checkpoint, checked_at,
                    views, likes, comments, watch_hours, revenue_inr, avg_view_duration_sec, ctr_percent,
                    view_count_era, what_worked, what_dragged, next_experiment
                ) VALUES (
                    :userId, :channelId, :videoId, :url, :checkpoint, :checkedAt,
                    :views, :likes, :comments, :wh, :rev, :avd, :ctr,
                    :era, :worked, :dragged, :exp
                )
                """)
                .param("userId", userId)
                .param("channelId", req.channelId())
                .param("videoId", req.videoId())
                .param("url", req.youtubeUrl())
                .param("checkpoint", checkpoint)
                .param("checkedAt", Timestamp.from(checkedAt))
                .param("views", req.views())
                .param("likes", req.likes())
                .param("comments", req.comments())
                .param("wh", req.watchHours())
                .param("rev", req.revenueInr())
                .param("avd", req.avgViewDurationSec())
                .param("ctr", req.ctrPercent())
                .param("era", era)
                .param("worked", req.whatWorked())
                .param("dragged", req.whatDragged())
                .param("exp", req.nextExperiment())
                .update(kh, "id");
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", kh.getKey().longValue(), "viewCountEra", era));
    }

    @DeleteMapping("/{id}")
    public Map<String, String> delete(@PathVariable long id) {
        long userId = currentUser.requireUserId();
        jdbc.sql("DELETE FROM performance_checks WHERE id = :id AND user_id = :userId")
                .param("id", id).param("userId", userId).update();
        return Map.of("status", "deleted");
    }

    private record RawCheck(long id, long channelId, Long videoId, String youtubeUrl, String youtubeVideoId,
                            String checkpoint, Instant checkedAt, long views, Long likes, Long comments,
                            Double watchHours, Double revenueInr, Integer avgViewDurationSec, Double ctrPercent,
                            String viewCountEra, String whatWorked, String whatDragged, String nextExperiment) {}

    public record PerformanceCheckDto(
            long id, long channelId, Long videoId, String youtubeUrl, String youtubeVideoId,
            String checkpoint, Instant checkedAt, long views, Long viewsDelta, Long likes, Long comments,
            Double watchHours, Double revenueInr, Integer avgViewDurationSec, Double ctrPercent,
            String viewCountEra, boolean notComparable, String notComparableReason,
            String whatWorked, String whatDragged, String nextExperiment
    ) {}

    public record CreateCheckRequest(
            long channelId, Long videoId, String youtubeUrl, String checkpoint, Instant checkedAt,
            long views, Long likes, Long comments, Double watchHours, Double revenueInr,
            Integer avgViewDurationSec, Double ctrPercent,
            String whatWorked, String whatDragged, String nextExperiment
    ) {}
}
