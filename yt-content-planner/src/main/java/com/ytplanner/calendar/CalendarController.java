package com.ytplanner.calendar;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.channel.ChannelModels.ChannelDto;
import com.ytplanner.channel.ChannelService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.time.*;
import java.util.*;

@RestController
@RequestMapping("/api")
public class CalendarController {

    private final JdbcClient jdbc;
    private final ChannelService channelService;
    private final CurrentUser currentUser;

    public CalendarController(JdbcClient jdbc, ChannelService channelService, CurrentUser currentUser) {
        this.jdbc = jdbc;
        this.channelService = channelService;
        this.currentUser = currentUser;
    }

    @GetMapping("/calendar")
    public Map<String, Object> getCalendar(
            @RequestParam long channelId,
            @RequestParam String from,
            @RequestParam String to
    ) {
        long userId = currentUser.requireUserId();
        ChannelDto channel = channelService.getChannel(userId, channelId);
        ZoneId zone = ZoneId.of(channel.timezone());
        LocalDate fromDate = LocalDate.parse(from);
        LocalDate toDate = LocalDate.parse(to);

        Instant startInstant = fromDate.atStartOfDay(zone).toInstant();
        Instant endInstant = toDate.plusDays(1).atStartOfDay(zone).toInstant();

        List<SlotEvent> slots = jdbc.sql("""
                SELECT id, title, format, stage, upload_failed, last_upload_error, scheduled_at, duration_sec, aspect_ratio
                FROM videos
                WHERE user_id = :userId
                  AND channel_id = :channelId
                  AND scheduled_at IS NOT NULL
                  AND scheduled_at >= :startTs
                  AND scheduled_at < :endTs
                ORDER BY scheduled_at ASC
                """)
                .param("userId", userId)
                .param("channelId", channelId)
                .param("startTs", Timestamp.from(startInstant))
                .param("endTs", Timestamp.from(endInstant))
                .query((rs, rowNum) -> {
                    Instant sched = rs.getTimestamp("scheduled_at").toInstant();
                    LocalDate localDate = sched.atZone(zone).toLocalDate();
                    return new SlotEvent(
                            rs.getLong("id"),
                            rs.getString("title"),
                            rs.getString("format"),
                            rs.getString("stage"),
                            rs.getBoolean("upload_failed"),
                            rs.getString("last_upload_error"),
                            sched,
                            localDate.toString()
                    );
                })
                .list();

        List<FestivalDto> festivals = fetchFestivals(fromDate, toDate);

        Map<String, Integer> busyCounts = new LinkedHashMap<>();
        for (SlotEvent slot : slots) {
            busyCounts.merge(slot.localDate(), 1, Integer::sum);
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("channelId", channelId);
        result.put("timezone", channel.timezone());
        result.put("slots", slots);
        result.put("festivals", festivals);
        result.put("busyCounts", busyCounts);
        result.put("festivalNote", "2027 dates are from the Central Government gazetted list. Regional festivals (Raksha Bandhan, Ganesh Chaturthi, Pongal, Onam, etc.) still need dates from a checked source.");
        return result;
    }

    @GetMapping("/festivals")
    public Map<String, Object> listFestivals(@RequestParam(defaultValue = "2027") int year) {
        LocalDate start = LocalDate.of(year, 1, 1);
        LocalDate end = LocalDate.of(year, 12, 31);
        return Map.of(
                "year", year,
                "festivals", fetchFestivals(start, end),
                "note", "Eid, Muharram, and Milad-un-Nabi depend on moon sighting and are flagged 'date may change'. Regional festivals still need checked dates."
        );
    }

    private List<FestivalDto> fetchFestivals(LocalDate from, LocalDate to) {
        return jdbc.sql("""
                SELECT id, festival_date, name, category, date_may_change, note, source_label
                FROM festivals
                WHERE festival_date >= :from AND festival_date <= :to
                ORDER BY festival_date ASC, name ASC
                """)
                .param("from", from)
                .param("to", to)
                .query((rs, rowNum) -> new FestivalDto(
                        rs.getLong("id"),
                        rs.getDate("festival_date").toLocalDate().toString(),
                        rs.getString("name"),
                        rs.getString("category"),
                        rs.getBoolean("date_may_change"),
                        rs.getString("note"),
                        rs.getString("source_label")
                ))
                .list();
    }

    public record SlotEvent(
            long videoId,
            String title,
            String format,
            String stage,
            boolean uploadFailed,
            String lastUploadError,
            Instant scheduledAt,
            String localDate
    ) {}

    public record FestivalDto(
            long id,
            String date,
            String name,
            String category,
            boolean dateMayChange,
            String note,
            String sourceLabel
    ) {}
}
