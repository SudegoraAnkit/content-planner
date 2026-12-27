package com.ytplanner.plan;

import com.ytplanner.plan.PlanModels.*;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;

/**
 * Evaluates upload readiness, YouTube chapters, Shorts specs, ASCI disclosure timing,
 * YouTube Nov 2026 privacy/paid-promotion requirements, and India IT Rules 2026 synthetic content checks.
 */
@Service
public class ChecklistService {

    public String generateChapters(List<ScriptBlockDto> blocks) {
        if (blocks == null || blocks.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (ScriptBlockDto block : blocks) {
            String label = (block.beat() != null && !block.beat().isBlank())
                    ? block.beat().trim()
                    : "Section " + (block.sortOrder() + 1);
            sb.append(formatTimestamp(block.startSec())).append(" ").append(label).append("\n");
        }
        return sb.toString().trim();
    }

    public String formatTimestamp(int totalSeconds) {
        int sec = Math.max(0, totalSeconds);
        int hours = sec / 3600;
        int minutes = (sec % 3600) / 60;
        int seconds = sec % 60;
        if (hours > 0) {
            return String.format("%d:%02d:%02d", hours, minutes, seconds);
        }
        return String.format("%02d:%02d", minutes, seconds);
    }

    public ChapterCheck checkChapters(List<ScriptBlockDto> blocks, Integer videoDurationSec) {
        if (blocks == null || blocks.isEmpty()) {
            return new ChapterCheck(true, "No script blocks added yet (chapters optional).");
        }
        if (blocks.size() < 3) {
            return new ChapterCheck(false, "YouTube needs at least 3 chapters (currently " + blocks.size() + ").");
        }
        if (blocks.get(0).startSec() != 0) {
            return new ChapterCheck(false, "First chapter must start at 00:00 (currently " + formatTimestamp(blocks.get(0).startSec()) + ").");
        }
        for (int i = 0; i < blocks.size(); i++) {
            int start = blocks.get(i).startSec();
            int end;
            if (i + 1 < blocks.size()) {
                end = blocks.get(i + 1).startSec();
            } else if (blocks.get(i).endSec() > start) {
                end = blocks.get(i).endSec();
            } else if (videoDurationSec != null && videoDurationSec > start) {
                end = videoDurationSec;
            } else {
                end = start + 10;
            }
            if (end - start < 10) {
                return new ChapterCheck(false, "Chapter " + (i + 1) + " is shorter than 10 seconds.");
            }
        }
        return new ChapterCheck(true, "Chapters meet YouTube rules (00:00 start, 3+ chapters, 10s+ each).");
    }

    public AsciGuidance computeAsci(Boolean paidPromotion, Integer durationSec, Integer brandSectionSec, String adviceType) {
        String qualReminder = switch (adviceType == null ? "NONE" : adviceType) {
            case "FINANCE_SEBI" -> "ASCI reminder: show your SEBI registration number clearly for investment advice.";
            case "HEALTH_QUALIFICATIONS" -> "ASCI reminder: show relevant health/medical qualifications clearly.";
            default -> null;
        };

        if (!Boolean.TRUE.equals(paidPromotion)) {
            return new AsciGuidance(false, 0, "Not a paid promotion — no ASCI paid-promotion label needed.", qualReminder);
        }

        if (durationSec == null || durationSec <= 0) {
            return new AsciGuidance(true, null,
                    "Add video length to calculate how long the paid promotion label must stay on screen.",
                    qualReminder);
        }
        if (durationSec <= 15) {
            return new AsciGuidance(true, 3,
                    "Keep the paid promotion label on screen for at least 3 seconds (video is 15s or shorter).",
                    qualReminder);
        }
        if (durationSec < 120) {
            int required = (int) Math.ceil(durationSec / 3.0);
            return new AsciGuidance(true, required,
                    "Keep the paid promotion label on screen for at least " + required + " seconds (one-third of this under-2-minute video).",
                    qualReminder);
        }
        if (brandSectionSec == null || brandSectionSec <= 0) {
            return new AsciGuidance(true, null,
                    "Video is 2+ minutes: enter the brand section length so the label stays up for the entire brand section.",
                    qualReminder);
        }
        return new AsciGuidance(true, brandSectionSec,
                "Keep the paid promotion label on screen for the whole brand section (" + brandSectionSec + " seconds).",
                qualReminder);
    }

    public ChecklistResult evaluate(
            String title,
            String description,
            String format,
            String privacy,
            Boolean paidPromotion,
            Integer durationSec,
            Integer brandSectionSec,
            String aspectRatio,
            Boolean syntheticContent,
            String adviceType,
            String scriptMode,
            String freeScriptNotes,
            List<ScriptBlockDto> blocks
    ) {
        List<ChecklistItem> items = new ArrayList<>();

        boolean hasTitle = title != null && !title.isBlank();
        items.add(new ChecklistItem("title", "Video title set", hasTitle, true,
                hasTitle ? "Ready" : "Add a clear title."));

        boolean hasDescription = description != null && !description.isBlank();
        items.add(new ChecklistItem("description", "Description written", hasDescription, true,
                hasDescription ? "Ready" : "Add a description for YouTube Studio."));

        boolean hasScript = ("BLOCKS".equals(scriptMode) && blocks != null && !blocks.isEmpty())
                || (freeScriptNotes != null && !freeScriptNotes.isBlank());
        items.add(new ChecklistItem("script", "Script ready", hasScript, true,
                hasScript ? "Script added" : "Write notes or script blocks."));

        // Nov 2, 2026 YouTube rule: missing privacy defaults to public — must always be explicit
        boolean privacyOk = privacy != null && List.of("PRIVATE", "UNLISTED", "PUBLIC").contains(privacy);
        items.add(new ChecklistItem("privacy", "Privacy chosen explicitly", privacyOk, true,
                privacyOk ? "Will send " + privacy + " (starts Private before scheduling)" : "Choose Private, Unlisted, or Public."));

        // Nov 16, 2026 YouTube rule: paid promotion has no default — must ask every time
        boolean paidPromoAnswered = paidPromotion != null;
        items.add(new ChecklistItem("paid_promotion", "Paid promotion answered", paidPromoAnswered, true,
                paidPromoAnswered ? (paidPromotion ? "Yes — paid promotion label required" : "No paid promotion")
                        : "Required every time (YouTube Nov 2026 rule)."));

        // India IT Rules (20 Feb 2026): synthetic content declaration required on every video
        boolean syntheticAnswered = syntheticContent != null;
        items.add(new ChecklistItem("synthetic_content", "Synthetic / AI content answered", syntheticAnswered, true,
                syntheticAnswered ? (syntheticContent ? "Yes — synthetic content will be declared" : "No (routine editing excluded)")
                        : "Required on every video (India IT Rules 2026)."));

        // Chapters validation
        ChapterCheck chapterCheck = checkChapters(blocks, durationSec);
        items.add(new ChecklistItem("chapters", "Chapters follow YouTube rules", chapterCheck.valid(), true,
                chapterCheck.message()));

        // Shorts length and aspect ratio check
        if ("SHORT".equals(format)) {
            boolean lengthOk = durationSec != null && durationSec > 0 && durationSec <= 180;
            boolean ratioOk = "9:16".equals(aspectRatio) || "1:1".equals(aspectRatio);
            boolean shortOk = lengthOk && ratioOk;
            String detail;
            if (shortOk) {
                detail = durationSec + "s, " + aspectRatio + " (valid Short).";
            } else if (!lengthOk) {
                detail = "Shorts must be 1–180 seconds (up to 3 minutes).";
            } else {
                detail = "Shorts must be vertical (9:16) or square (1:1).";
            }
            items.add(new ChecklistItem("shorts_spec", "Short length & shape valid", shortOk, true, detail));
        }

        // ASCI guidance
        AsciGuidance asci = computeAsci(paidPromotion, durationSec, brandSectionSec, adviceType);
        if (Boolean.TRUE.equals(paidPromotion)) {
            boolean asciReady = asci.labelDurationSec() != null && asci.labelDurationSec() > 0;
            items.add(new ChecklistItem("asci_label", "ASCI paid promotion label time ready", asciReady, true,
                    asci.labelRuleSummary()));
        }
        if (asci.qualificationReminder() != null) {
            items.add(new ChecklistItem("asci_qualification", "ASCI advice disclosure check", true, false,
                    asci.qualificationReminder()));
        }

        int totalRequired = (int) items.stream().filter(ChecklistItem::required).count();
        int completedRequired = (int) items.stream().filter(i -> i.required() && i.passed()).count();
        boolean ready = completedRequired == totalRequired;

        return new ChecklistResult(ready, completedRequired, totalRequired, items, asci, chapterCheck.valid(), chapterCheck.message());
    }

    public record ChapterCheck(boolean valid, String message) {}
}
