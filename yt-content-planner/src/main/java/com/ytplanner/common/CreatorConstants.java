package com.ytplanner.common;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class CreatorConstants {

    private CreatorConstants() {}

    public static final String DEFAULT_TIMEZONE = "Asia/Kolkata";

    /** View-count definition change cutoff (YouTube Data API revision history: 27 Aug 2026). */
    public static final LocalDate VIEW_COUNT_CHANGE_DATE = LocalDate.of(2026, 8, 27);

    public static final List<String> LANGUAGES = List.of(
            "Hinglish", "Hindi", "English", "Tamil", "Telugu", "Marathi",
            "Bengali", "Gujarati", "Kannada", "Malayalam", "Punjabi", "Odia", "Urdu"
    );

    public static final List<String> FORMATS = List.of("COURSE", "SHOW", "ONE_OFF", "SHORT");

    public static final List<String> STAGES = List.of(
            "IDEA", "SCRIPTING", "SHOOTING", "EDITING", "READY_TO_UPLOAD", "SCHEDULED", "PUBLISHED"
    );

    public static final List<String> PRIVACY_VALUES = List.of("PRIVATE", "UNLISTED", "PUBLIC");

    public static final List<String> ADVICE_TYPES = List.of("NONE", "FINANCE_SEBI", "HEALTH_QUALIFICATIONS");

    public static final List<String> ASPECT_RATIOS = List.of("16:9", "9:16", "1:1");

    public static String viewCountEra(Instant checkedAt) {
        LocalDate date = checkedAt.atZone(java.time.ZoneId.of(DEFAULT_TIMEZONE)).toLocalDate();
        return date.isBefore(VIEW_COUNT_CHANGE_DATE) ? "PRE_2026_08_27" : "POST_2026_08_27";
    }
}
