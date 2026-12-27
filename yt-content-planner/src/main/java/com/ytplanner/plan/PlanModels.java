package com.ytplanner.plan;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class PlanModels {

    private PlanModels() {}

    public record CollectionDto(
            long id,
            long channelId,
            String type,
            String title,
            String description,
            String language,
            String category,
            String audience,
            String tone,
            String standardDescription,
            int sortOrder,
            boolean archived,
            int totalVideos,
            int publishedVideos,
            List<CollectionGroupDto> groups,
            List<VideoSummaryDto> ungroupedVideos
    ) {}

    public record CollectionGroupDto(
            long id,
            long collectionId,
            String title,
            int sortOrder,
            int totalVideos,
            int publishedVideos,
            List<VideoSummaryDto> videos
    ) {}

    public record VideoSummaryDto(
            long id,
            long channelId,
            Long collectionId,
            String collectionTitle,
            Long groupId,
            String groupTitle,
            String title,
            String format,
            String stage,
            boolean uploadFailed,
            String lastUploadError,
            Instant scheduledAt,
            Instant publishedAt,
            Integer durationSec,
            String aspectRatio,
            String language,
            String effectiveLanguage,
            String privacy,
            Boolean paidPromotion,
            Boolean syntheticContent,
            boolean checklistReady,
            int checklistCompleted,
            int checklistTotal,
            int sortOrder,
            Instant updatedAt
    ) {}

    public record VideoDetailDto(
            long id,
            long channelId,
            Long collectionId,
            String collectionTitle,
            Long groupId,
            String groupTitle,
            String title,
            String format,
            String stage,
            boolean uploadFailed,
            String lastUploadError,
            Instant scheduledAt,
            Instant publishedAt,
            Integer durationSec,
            String aspectRatio,
            List<String> titleOptions,
            String description,
            List<String> tags,
            String category,
            String language,
            List<String> links,
            String notes,
            String scriptMode,
            String freeScriptNotes,
            String privacy,
            Boolean paidPromotion,
            Integer brandSectionSec,
            Boolean syntheticContent,
            String adviceType,
            String youtubeVideoId,
            int sortOrder,
            // Inherited/resolved fields
            String effectiveLanguage,
            String languageSource,
            String effectiveCategory,
            String categorySource,
            String effectiveAudience,
            String audienceSource,
            String effectiveTone,
            String toneSource,
            String effectiveStandardDescription,
            String standardDescriptionSource,
            List<ScriptBlockDto> scriptBlocks,
            List<ScriptVersionDto> scriptVersions,
            String generatedChapters,
            ChecklistResult checklist,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ScriptBlockDto(
            Long id,
            int startSec,
            int endSec,
            String beat,
            String visual,
            String words,
            int sortOrder
    ) {}

    public record ScriptVersionDto(
            long id,
            int versionNumber,
            String label,
            String scriptMode,
            String freeScriptNotes,
            List<ScriptBlockDto> blocks,
            Instant createdAt
    ) {}

    public record ChecklistItem(
            String key,
            String label,
            boolean passed,
            boolean required,
            String detail
    ) {}

    public record AsciGuidance(
            boolean paidPromotion,
            Integer labelDurationSec,
            String labelRuleSummary,
            String qualificationReminder
    ) {}

    public record ChecklistResult(
            boolean ready,
            int completed,
            int total,
            List<ChecklistItem> items,
            AsciGuidance asci,
            boolean chaptersValid,
            String chaptersMessage
    ) {}

    public record UploadKitDto(
            long videoId,
            String channelName,
            String timezone,
            String title,
            String descriptionWithChapters,
            List<String> tags,
            String category,
            String language,
            String privacy,
            Boolean paidPromotion,
            Boolean syntheticContent,
            String scheduledAtIso,
            AsciGuidance asci,
            ChecklistResult checklist,
            List<String> notesForStudio
    ) {}

    // Requests
    public record CreateCollectionRequest(
            long channelId,
            @NotBlank String type,
            @NotBlank @Size(max = 200) String title,
            String description,
            String language,
            String category,
            String audience,
            String tone,
            String standardDescription
    ) {}

    public record UpdateCollectionRequest(
            @Size(max = 200) String title,
            String description,
            String language,
            String category,
            String audience,
            String tone,
            String standardDescription,
            Boolean archived
    ) {}

    public record CreateGroupRequest(
            @NotBlank @Size(max = 200) String title
    ) {}

    public record ReorderRequest(List<Long> ids) {}

    public record ReorderVideosRequest(Long collectionId, Long groupId, String targetFormat, List<Long> ids) {}

    public record CreateVideoRequest(
            long channelId,
            @NotBlank @Size(max = 300) String title,
            @NotBlank String format,
            Long collectionId,
            Long groupId
    ) {}

    public record UpdateVideoRequest(
            @Size(max = 300) String title,
            String format,
            String stage,
            Long collectionId,
            Boolean clearCollection,
            Long groupId,
            Boolean clearGroup,
            Boolean uploadFailed,
            String lastUploadError,
            Instant scheduledAt,
            Boolean clearSlot,
            Integer durationSec,
            String aspectRatio,
            List<String> titleOptions,
            String description,
            List<String> tags,
            String category,
            String language,
            List<String> links,
            String notes,
            String scriptMode,
            String freeScriptNotes,
            String privacy,
            Boolean paidPromotion,
            Boolean clearPaidPromotion,
            Integer brandSectionSec,
            Boolean syntheticContent,
            Boolean clearSyntheticContent,
            String adviceType,
            String youtubeVideoId
    ) {}

    public record SaveScriptBlocksRequest(
            List<ScriptBlockDto> blocks,
            boolean saveVersion,
            String versionLabel
    ) {}

    public record MoveOrCopyRequest(
            long targetChannelId,
            boolean copy
    ) {}

    public record UpdateSlotRequest(
            Instant scheduledAt
    ) {}

    public record TreeResponse(
            List<CollectionDto> collections,
            List<VideoSummaryDto> oneOffVideos,
            List<VideoSummaryDto> shorts
    ) {}
}
