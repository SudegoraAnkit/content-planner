package com.ytplanner.plan;

import com.ytplanner.channel.ChannelModels.ChannelDto;
import com.ytplanner.channel.ChannelService;
import com.ytplanner.common.ApiException;
import com.ytplanner.common.CreatorConstants;
import com.ytplanner.common.JsonHelper;
import com.ytplanner.plan.PlanModels.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class PlanService {

    private final JdbcClient jdbc;
    private final ChannelService channelService;
    private final ChecklistService checklistService;
    private final JsonHelper json;

    public PlanService(JdbcClient jdbc, ChannelService channelService, ChecklistService checklistService, JsonHelper json) {
        this.jdbc = jdbc;
        this.channelService = channelService;
        this.checklistService = checklistService;
        this.json = json;
    }

    // ---------- Collections (Courses & Shows) ----------

    public TreeResponse getTree(long userId, long channelId) {
        ChannelDto channel = channelService.getChannel(userId, channelId);
        List<RawCollection> rawCollections = jdbc.sql("""
                SELECT * FROM collections
                WHERE user_id = :userId AND channel_id = :channelId AND archived = FALSE
                ORDER BY sort_order ASC, id ASC
                """)
                .param("userId", userId)
                .param("channelId", channelId)
                .query(this::mapRawCollection)
                .list();

        List<RawGroup> allGroups = jdbc.sql("""
                SELECT g.* FROM collection_groups g
                JOIN collections c ON c.id = g.collection_id
                WHERE g.user_id = :userId AND c.channel_id = :channelId
                ORDER BY g.sort_order ASC, g.id ASC
                """)
                .param("userId", userId)
                .param("channelId", channelId)
                .query(this::mapRawGroup)
                .list();

        Map<Long, List<RawGroup>> groupsByColl = allGroups.stream()
                .collect(Collectors.groupingBy(RawGroup::collectionId, LinkedHashMap::new, Collectors.toList()));
        Map<Long, RawCollection> collById = rawCollections.stream()
                .collect(Collectors.toMap(RawCollection::id, c -> c));
        Map<Long, RawGroup> groupById = allGroups.stream()
                .collect(Collectors.toMap(RawGroup::id, g -> g));

        List<VideoSummaryDto> allVideos = listVideosInternal(userId, channelId, null, null, null, null, channel, collById, groupById);

        Map<Long, List<VideoSummaryDto>> videosByGroup = allVideos.stream()
                .filter(v -> v.groupId() != null)
                .collect(Collectors.groupingBy(VideoSummaryDto::groupId, LinkedHashMap::new, Collectors.toList()));
        Map<Long, List<VideoSummaryDto>> ungroupedByColl = allVideos.stream()
                .filter(v -> v.collectionId() != null && v.groupId() == null)
                .collect(Collectors.groupingBy(VideoSummaryDto::collectionId, LinkedHashMap::new, Collectors.toList()));

        List<CollectionDto> collectionDtos = new ArrayList<>();
        for (RawCollection c : rawCollections) {
            List<CollectionGroupDto> groupDtos = new ArrayList<>();
            int total = 0;
            int published = 0;
            for (RawGroup g : groupsByColl.getOrDefault(c.id(), List.of())) {
                List<VideoSummaryDto> gv = videosByGroup.getOrDefault(g.id(), List.of());
                int gPub = (int) gv.stream().filter(v -> "PUBLISHED".equals(v.stage())).count();
                total += gv.size();
                published += gPub;
                groupDtos.add(new CollectionGroupDto(g.id(), g.collectionId(), g.title(), g.sortOrder(), gv.size(), gPub, gv));
            }
            List<VideoSummaryDto> ug = ungroupedByColl.getOrDefault(c.id(), List.of());
            int ugPub = (int) ug.stream().filter(v -> "PUBLISHED".equals(v.stage())).count();
            total += ug.size();
            published += ugPub;
            collectionDtos.add(new CollectionDto(
                    c.id(), c.channelId(), c.type(), c.title(), c.description(),
                    c.language(), c.category(), c.audience(), c.tone(), c.standardDescription(),
                    c.sortOrder(), c.archived(), total, published, groupDtos, ug
            ));
        }

        List<VideoSummaryDto> oneOffs = allVideos.stream()
                .filter(v -> v.collectionId() == null && "ONE_OFF".equals(v.format()))
                .toList();
        List<VideoSummaryDto> shorts = allVideos.stream()
                .filter(v -> v.collectionId() == null && "SHORT".equals(v.format()))
                .toList();

        return new TreeResponse(collectionDtos, oneOffs, shorts);
    }

    @Transactional
    public CollectionDto createCollection(long userId, CreateCollectionRequest req) {
        channelService.assertOwnsChannel(userId, req.channelId());
        String type = req.type().trim().toUpperCase();
        if (!List.of("COURSE", "SHOW").contains(type)) {
            throw ApiException.badRequest("INVALID_TYPE", "Type must be COURSE or SHOW.");
        }
        int nextOrder = jdbc.sql("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM collections WHERE user_id = :userId AND channel_id = :channelId")
                .param("userId", userId).param("channelId", req.channelId()).query(Integer.class).single();

        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO collections (channel_id, user_id, type, title, description, language, category, audience, tone, standard_description, sort_order)
                VALUES (:channelId, :userId, :type, :title, :description, :language, :category, :audience, :tone, :stdDesc, :sortOrder)
                """)
                .param("channelId", req.channelId())
                .param("userId", userId)
                .param("type", type)
                .param("title", req.title().trim())
                .param("description", blankToNull(req.description()))
                .param("language", blankToNull(req.language()))
                .param("category", blankToNull(req.category()))
                .param("audience", blankToNull(req.audience()))
                .param("tone", blankToNull(req.tone()))
                .param("stdDesc", blankToNull(req.standardDescription()))
                .param("sortOrder", nextOrder)
                .update(kh, "id");

        long id = kh.getKey().longValue();
        return new CollectionDto(id, req.channelId(), type, req.title().trim(), blankToNull(req.description()),
                blankToNull(req.language()), blankToNull(req.category()), blankToNull(req.audience()),
                blankToNull(req.tone()), blankToNull(req.standardDescription()), nextOrder, false, 0, 0, List.of(), List.of());
    }

    @Transactional
    public void updateCollection(long userId, long collectionId, UpdateCollectionRequest req) {
        RawCollection existing = requireCollection(userId, collectionId);
        jdbc.sql("""
                UPDATE collections
                SET title = :title,
                    description = :description,
                    language = :language,
                    category = :category,
                    audience = :audience,
                    tone = :tone,
                    standard_description = :stdDesc,
                    archived = :archived,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id AND user_id = :userId
                """)
                .param("title", (req.title() != null && !req.title().isBlank()) ? req.title().trim() : existing.title())
                .param("description", req.description() != null ? blankToNull(req.description()) : existing.description())
                .param("language", req.language() != null ? blankToNull(req.language()) : existing.language())
                .param("category", req.category() != null ? blankToNull(req.category()) : existing.category())
                .param("audience", req.audience() != null ? blankToNull(req.audience()) : existing.audience())
                .param("tone", req.tone() != null ? blankToNull(req.tone()) : existing.tone())
                .param("stdDesc", req.standardDescription() != null ? blankToNull(req.standardDescription()) : existing.standardDescription())
                .param("archived", req.archived() != null ? req.archived() : existing.archived())
                .param("id", collectionId)
                .param("userId", userId)
                .update();
    }

    @Transactional
    public void reorderCollections(long userId, List<Long> ids) {
        if (ids == null) return;
        for (int i = 0; i < ids.size(); i++) {
            jdbc.sql("UPDATE collections SET sort_order = :ord WHERE id = :id AND user_id = :userId")
                    .param("ord", i).param("id", ids.get(i)).param("userId", userId).update();
        }
    }

    @Transactional
    public CollectionGroupDto createGroup(long userId, long collectionId, CreateGroupRequest req) {
        requireCollection(userId, collectionId);
        int nextOrder = jdbc.sql("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM collection_groups WHERE user_id = :userId AND collection_id = :collectionId")
                .param("userId", userId).param("collectionId", collectionId).query(Integer.class).single();
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("INSERT INTO collection_groups (collection_id, user_id, title, sort_order) VALUES (:collId, :userId, :title, :ord)")
                .param("collId", collectionId).param("userId", userId).param("title", req.title().trim()).param("ord", nextOrder)
                .update(kh, "id");
        return new CollectionGroupDto(kh.getKey().longValue(), collectionId, req.title().trim(), nextOrder, 0, 0, List.of());
    }

    @Transactional
    public void reorderGroups(long userId, long collectionId, List<Long> ids) {
        requireCollection(userId, collectionId);
        if (ids == null) return;
        for (int i = 0; i < ids.size(); i++) {
            jdbc.sql("UPDATE collection_groups SET sort_order = :ord WHERE id = :id AND collection_id = :collId AND user_id = :userId")
                    .param("ord", i).param("id", ids.get(i)).param("collId", collectionId).param("userId", userId).update();
        }
    }

    @Transactional
    public void updateGroup(long userId, long collectionId, long groupId, String title) {
        requireCollection(userId, collectionId);
        RawGroup grp = requireGroup(userId, groupId);
        if (grp.collectionId() != collectionId) {
            throw ApiException.badRequest("GROUP_MISMATCH", "Module or season does not belong to this course or show.");
        }
        if (title == null || title.isBlank()) {
            throw ApiException.badRequest("INVALID_TITLE", "Title cannot be empty.");
        }
        jdbc.sql("UPDATE collection_groups SET title = :title WHERE id = :id AND collection_id = :collId AND user_id = :userId")
                .param("title", title.trim()).param("id", groupId).param("collId", collectionId).param("userId", userId).update();
    }

    @Transactional
    public void reorderVideos(long userId, ReorderVideosRequest req) {
        if (req.ids() == null || req.ids().isEmpty()) return;
        Long collectionId = req.collectionId();
        Long groupId = req.groupId();
        Long targetChannelId = null;
        if (collectionId != null) {
            RawCollection coll = requireCollection(userId, collectionId);
            targetChannelId = coll.channelId();
        }
        if (groupId != null) {
            RawGroup grp = requireGroup(userId, groupId);
            if (collectionId == null) {
                RawCollection coll = requireCollection(userId, grp.collectionId());
                collectionId = coll.id();
                targetChannelId = coll.channelId();
            } else if (grp.collectionId() != collectionId) {
                throw ApiException.badRequest("GROUP_MISMATCH", "Module or season belongs to a different course or show.");
            }
        }
        for (int i = 0; i < req.ids().size(); i++) {
            long vidId = req.ids().get(i);
            if (targetChannelId != null) {
                jdbc.sql("""
                        UPDATE videos
                        SET collection_id = :collId,
                            group_id = :grpId,
                            sort_order = :ord,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = :id AND user_id = :userId AND channel_id = :channelId
                        """)
                        .param("collId", collectionId)
                        .param("grpId", groupId)
                        .param("ord", i)
                        .param("id", vidId)
                        .param("userId", userId)
                        .param("channelId", targetChannelId)
                        .update();
            } else {
                String fmt = (req.targetFormat() != null && List.of("ONE_OFF", "SHORT").contains(req.targetFormat().toUpperCase()))
                        ? req.targetFormat().toUpperCase()
                        : null;
                if (fmt != null) {
                    jdbc.sql("""
                            UPDATE videos
                            SET collection_id = NULL,
                                group_id = NULL,
                                format = :fmt,
                                sort_order = :ord,
                                updated_at = CURRENT_TIMESTAMP
                            WHERE id = :id AND user_id = :userId
                            """)
                            .param("fmt", fmt)
                            .param("ord", i)
                            .param("id", vidId)
                            .param("userId", userId)
                            .update();
                } else {
                    jdbc.sql("""
                            UPDATE videos
                            SET collection_id = NULL,
                                group_id = NULL,
                                sort_order = :ord,
                                updated_at = CURRENT_TIMESTAMP
                            WHERE id = :id AND user_id = :userId
                            """)
                            .param("ord", i)
                            .param("id", vidId)
                            .param("userId", userId)
                            .update();
                }
            }
        }
    }

    // ---------- Videos ----------

    public List<VideoSummaryDto> listVideos(long userId, long channelId, String stage, String format, String query, Long collectionId) {
        ChannelDto channel = channelService.getChannel(userId, channelId);
        Map<Long, RawCollection> collById = jdbc.sql("SELECT * FROM collections WHERE user_id = :userId AND channel_id = :channelId")
                .param("userId", userId).param("channelId", channelId).query(this::mapRawCollection)
                .list().stream().collect(Collectors.toMap(RawCollection::id, c -> c));
        Map<Long, RawGroup> groupById = jdbc.sql("""
                SELECT g.* FROM collection_groups g JOIN collections c ON c.id = g.collection_id
                WHERE g.user_id = :userId AND c.channel_id = :channelId
                """)
                .param("userId", userId).param("channelId", channelId).query(this::mapRawGroup)
                .list().stream().collect(Collectors.toMap(RawGroup::id, g -> g));
        return listVideosInternal(userId, channelId, stage, format, query, collectionId, channel, collById, groupById);
    }

    private List<VideoSummaryDto> listVideosInternal(
            long userId, long channelId, String stage, String format, String query, Long collectionId,
            ChannelDto channel, Map<Long, RawCollection> collById, Map<Long, RawGroup> groupById
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT v.*,
                       (SELECT COUNT(*) FROM script_blocks sb WHERE sb.video_id = v.id) AS block_count
                FROM videos v
                WHERE v.user_id = :userId AND v.channel_id = :channelId
                """);
        Map<String, Object> params = new HashMap<>();
        params.put("userId", userId);
        params.put("channelId", channelId);

        if (stage != null && !stage.isBlank()) {
            sql.append(" AND v.stage = :stage");
            params.put("stage", stage.trim().toUpperCase());
        }
        if (format != null && !format.isBlank()) {
            sql.append(" AND v.format = :format");
            params.put("format", format.trim().toUpperCase());
        }
        if (collectionId != null) {
            sql.append(" AND v.collection_id = :collectionId");
            params.put("collectionId", collectionId);
        }
        if (query != null && !query.isBlank()) {
            sql.append(" AND (LOWER(v.title) LIKE :q OR LOWER(COALESCE(v.notes, '')) LIKE :q)");
            params.put("q", "%" + query.trim().toLowerCase() + "%");
        }
        sql.append(" ORDER BY v.sort_order ASC, v.updated_at DESC");

        var spec = jdbc.sql(sql.toString());
        for (var e : params.entrySet()) {
            spec = spec.param(e.getKey(), e.getValue());
        }

        return spec.query((rs, rowNum) -> {
            long id = rs.getLong("id");
            Long collId = getNullableLong(rs, "collection_id");
            Long grpId = getNullableLong(rs, "group_id");
            RawCollection coll = collId != null ? collById.get(collId) : null;
            RawGroup grp = grpId != null ? groupById.get(grpId) : null;
            String lang = rs.getString("language");
            String effectiveLang = firstNonBlank(lang, coll != null ? coll.language() : null, channel.language());
            int blockCount = rs.getInt("block_count");
            List<ScriptBlockDto> pseudoBlocks = blockCount > 0 ? fetchScriptBlocks(userId, id) : List.of();
            ChecklistResult cl = checklistService.evaluate(
                    rs.getString("title"),
                    rs.getString("description"),
                    rs.getString("format"),
                    rs.getString("privacy"),
                    getNullableBoolean(rs, "paid_promotion"),
                    getNullableInt(rs, "duration_sec"),
                    getNullableInt(rs, "brand_section_sec"),
                    rs.getString("aspect_ratio"),
                    getNullableBoolean(rs, "synthetic_content"),
                    rs.getString("advice_type"),
                    rs.getString("script_mode"),
                    rs.getString("free_script_notes"),
                    pseudoBlocks
            );
            return new VideoSummaryDto(
                    id,
                    rs.getLong("channel_id"),
                    collId,
                    coll != null ? coll.title() : null,
                    grpId,
                    grp != null ? grp.title() : null,
                    rs.getString("title"),
                    rs.getString("format"),
                    rs.getString("stage"),
                    rs.getBoolean("upload_failed"),
                    rs.getString("last_upload_error"),
                    toInstant(rs.getTimestamp("scheduled_at")),
                    toInstant(rs.getTimestamp("published_at")),
                    getNullableInt(rs, "duration_sec"),
                    rs.getString("aspect_ratio"),
                    lang,
                    effectiveLang,
                    rs.getString("privacy"),
                    getNullableBoolean(rs, "paid_promotion"),
                    getNullableBoolean(rs, "synthetic_content"),
                    cl.ready(),
                    cl.completed(),
                    cl.total(),
                    rs.getInt("sort_order"),
                    toInstant(rs.getTimestamp("updated_at"))
            );
        }).list();
    }

    @Transactional
    public VideoDetailDto createVideo(long userId, CreateVideoRequest req) {
        ChannelDto channel = channelService.getChannel(userId, req.channelId());
        String format = req.format().trim().toUpperCase();
        if (!CreatorConstants.FORMATS.contains(format)) {
            throw ApiException.badRequest("INVALID_FORMAT", "Format must be Course, Show, One-off video, or Short.");
        }
        Long collectionId = req.collectionId();
        Long groupId = req.groupId();
        if (collectionId != null) {
            RawCollection coll = requireCollection(userId, collectionId);
            if (coll.channelId() != req.channelId()) {
                throw ApiException.badRequest("CHANNEL_MISMATCH", "Course or show belongs to a different channel.");
            }
        }
        if (groupId != null) {
            RawGroup grp = requireGroup(userId, groupId);
            if (collectionId == null) {
                collectionId = grp.collectionId();
            }
        }
        String defaultAspect = "SHORT".equals(format) ? "9:16" : "16:9";
        int nextOrder = jdbc.sql("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM videos WHERE user_id = :userId AND channel_id = :channelId")
                .param("userId", userId).param("channelId", req.channelId()).query(Integer.class).single();

        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO videos (user_id, channel_id, collection_id, group_id, title, format, stage, aspect_ratio, privacy, sort_order)
                VALUES (:userId, :channelId, :collId, :grpId, :title, :format, 'IDEA', :aspect, :privacy, :ord)
                """)
                .param("userId", userId)
                .param("channelId", req.channelId())
                .param("collId", collectionId)
                .param("grpId", groupId)
                .param("title", req.title().trim())
                .param("format", format)
                .param("aspect", defaultAspect)
                .param("privacy", channel.defaultPrivacy() == null ? "PRIVATE" : channel.defaultPrivacy())
                .param("ord", nextOrder)
                .update(kh, "id");

        return getVideo(userId, kh.getKey().longValue());
    }

    public VideoDetailDto getVideo(long userId, long videoId) {
        return jdbc.sql("SELECT * FROM videos WHERE id = :id AND user_id = :userId")
                .param("id", videoId)
                .param("userId", userId)
                .query((rs, rowNum) -> buildVideoDetail(userId, rs))
                .optional()
                .orElseThrow(() -> ApiException.notFound("Video not found."));
    }

    @Transactional
    public VideoDetailDto updateVideo(long userId, long videoId, UpdateVideoRequest req) {
        VideoDetailDto current = getVideo(userId, videoId);
        String title = (req.title() != null && !req.title().isBlank()) ? req.title().trim() : current.title();
        String format = req.format() != null ? req.format().trim().toUpperCase() : current.format();
        if (!CreatorConstants.FORMATS.contains(format)) {
            throw ApiException.badRequest("INVALID_FORMAT", "Unsupported format.");
        }
        String stage = req.stage() != null ? req.stage().trim().toUpperCase() : current.stage();
        if (!CreatorConstants.STAGES.contains(stage)) {
            throw ApiException.badRequest("INVALID_STAGE", "Unsupported stage.");
        }
        Long collectionId = Boolean.TRUE.equals(req.clearCollection()) ? null
                : (req.collectionId() != null ? req.collectionId() : current.collectionId());
        Long groupId = Boolean.TRUE.equals(req.clearGroup()) ? null
                : (req.groupId() != null ? req.groupId() : current.groupId());
        if (Boolean.TRUE.equals(req.clearCollection())) {
            groupId = null;
        }
        if (collectionId != null) {
            RawCollection coll = requireCollection(userId, collectionId);
            if (coll.channelId() != current.channelId()) {
                throw ApiException.badRequest("CHANNEL_MISMATCH", "Course or show belongs to a different channel.");
            }
        }
        if (groupId != null) {
            RawGroup grp = requireGroup(userId, groupId);
            if (collectionId == null) {
                RawCollection coll = requireCollection(userId, grp.collectionId());
                if (coll.channelId() != current.channelId()) {
                    throw ApiException.badRequest("CHANNEL_MISMATCH", "Module or season belongs to a different channel.");
                }
                collectionId = grp.collectionId();
            } else if (grp.collectionId() != collectionId) {
                groupId = null;
            }
        }
        Instant scheduledAt = Boolean.TRUE.equals(req.clearSlot()) ? null
                : (req.scheduledAt() != null ? req.scheduledAt() : current.scheduledAt());
        String aspect = req.aspectRatio() != null ? req.aspectRatio().trim() : current.aspectRatio();
        String privacy = req.privacy() != null ? req.privacy().trim().toUpperCase() : current.privacy();
        if (!CreatorConstants.PRIVACY_VALUES.contains(privacy)) {
            throw ApiException.badRequest("INVALID_PRIVACY", "Privacy must be Private, Unlisted, or Public.");
        }
        Boolean paidPromo = Boolean.TRUE.equals(req.clearPaidPromotion()) ? null
                : (req.paidPromotion() != null ? req.paidPromotion() : current.paidPromotion());
        Boolean synthetic = Boolean.TRUE.equals(req.clearSyntheticContent()) ? null
                : (req.syntheticContent() != null ? req.syntheticContent() : current.syntheticContent());
        String adviceType = req.adviceType() != null ? req.adviceType().trim().toUpperCase() : current.adviceType();
        if (!CreatorConstants.ADVICE_TYPES.contains(adviceType)) {
            adviceType = "NONE";
        }
        String scriptMode = req.scriptMode() != null ? req.scriptMode().trim().toUpperCase() : current.scriptMode();
        if (!List.of("NOTES", "BLOCKS").contains(scriptMode)) {
            scriptMode = "NOTES";
        }

        jdbc.sql("""
                UPDATE videos
                SET title = :title,
                    format = :format,
                    stage = :stage,
                    collection_id = :collId,
                    group_id = :grpId,
                    upload_failed = :uploadFailed,
                    last_upload_error = :lastErr,
                    scheduled_at = :schedAt,
                    duration_sec = :dur,
                    aspect_ratio = :aspect,
                    title_options_json = :titleOpts,
                    description = :description,
                    tags_json = :tags,
                    category = :category,
                    language = :language,
                    links_json = :links,
                    notes = :notes,
                    script_mode = :scriptMode,
                    free_script_notes = :freeScript,
                    privacy = :privacy,
                    paid_promotion = :paidPromo,
                    brand_section_sec = :brandSec,
                    synthetic_content = :synthetic,
                    advice_type = :adviceType,
                    youtube_video_id = :ytId,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id AND user_id = :userId
                """)
                .param("title", title)
                .param("format", format)
                .param("stage", stage)
                .param("collId", collectionId)
                .param("grpId", groupId)
                .param("uploadFailed", req.uploadFailed() != null ? req.uploadFailed() : current.uploadFailed())
                .param("lastErr", req.lastUploadError() != null ? blankToNull(req.lastUploadError()) : current.lastUploadError())
                .param("schedAt", scheduledAt != null ? Timestamp.from(scheduledAt) : null)
                .param("dur", req.durationSec() != null ? req.durationSec() : current.durationSec())
                .param("aspect", aspect)
                .param("titleOpts", json.toJson(req.titleOptions() != null ? req.titleOptions() : current.titleOptions()))
                .param("description", req.description() != null ? req.description() : current.description())
                .param("tags", json.toJson(req.tags() != null ? req.tags() : current.tags()))
                .param("category", req.category() != null ? blankToNull(req.category()) : current.category())
                .param("language", req.language() != null ? blankToNull(req.language()) : current.language())
                .param("links", json.toJson(req.links() != null ? req.links() : current.links()))
                .param("notes", req.notes() != null ? req.notes() : current.notes())
                .param("scriptMode", scriptMode)
                .param("freeScript", req.freeScriptNotes() != null ? req.freeScriptNotes() : current.freeScriptNotes())
                .param("privacy", privacy)
                .param("paidPromo", paidPromo)
                .param("brandSec", req.brandSectionSec() != null ? req.brandSectionSec() : current.brandSectionSec())
                .param("synthetic", synthetic)
                .param("adviceType", adviceType)
                .param("ytId", req.youtubeVideoId() != null ? blankToNull(req.youtubeVideoId()) : current.youtubeVideoId())
                .param("id", videoId)
                .param("userId", userId)
                .update();

        return getVideo(userId, videoId);
    }

    @Transactional
    public void updateSlot(long userId, long videoId, Instant scheduledAt) {
        getVideo(userId, videoId);
        jdbc.sql("UPDATE videos SET scheduled_at = :schedAt, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :userId")
                .param("schedAt", scheduledAt != null ? Timestamp.from(scheduledAt) : null)
                .param("id", videoId)
                .param("userId", userId)
                .update();
    }

    @Transactional
    public void deleteVideo(long userId, long videoId) {
        jdbc.sql("DELETE FROM videos WHERE id = :id AND user_id = :userId")
                .param("id", videoId)
                .param("userId", userId)
                .update();
    }

    @Transactional
    public VideoDetailDto moveOrCopyIdea(long userId, long videoId, MoveOrCopyRequest req) {
        VideoDetailDto current = getVideo(userId, videoId);
        if (current.scheduledAt() != null) {
            throw ApiException.badRequest("HAS_SLOT", "Remove the upload slot before moving or copying an idea to another channel.");
        }
        channelService.assertOwnsChannel(userId, req.targetChannelId());
        if (!req.copy()) {
            jdbc.sql("""
                    UPDATE videos
                    SET channel_id = :targetChannelId, collection_id = NULL, group_id = NULL, updated_at = CURRENT_TIMESTAMP
                    WHERE id = :id AND user_id = :userId
                    """)
                    .param("targetChannelId", req.targetChannelId())
                    .param("id", videoId)
                    .param("userId", userId)
                    .update();
            return getVideo(userId, videoId);
        }
        KeyHolder kh = new GeneratedKeyHolder();
        jdbc.sql("""
                INSERT INTO videos (user_id, channel_id, title, format, stage, aspect_ratio, title_options_json,
                                    description, tags_json, category, language, links_json, notes, script_mode,
                                    free_script_notes, privacy, advice_type)
                VALUES (:userId, :targetChannelId, :title, :format, 'IDEA', :aspect, :titleOpts,
                        :description, :tags, :category, :language, :links, :notes, :scriptMode,
                        :freeScript, 'PRIVATE', :adviceType)
                """)
                .param("userId", userId)
                .param("targetChannelId", req.targetChannelId())
                .param("title", current.title())
                .param("format", current.format())
                .param("aspect", current.aspectRatio())
                .param("titleOpts", json.toJson(current.titleOptions()))
                .param("description", current.description())
                .param("tags", json.toJson(current.tags()))
                .param("category", current.category())
                .param("language", current.language())
                .param("links", json.toJson(current.links()))
                .param("notes", current.notes())
                .param("scriptMode", current.scriptMode())
                .param("freeScript", current.freeScriptNotes())
                .param("adviceType", current.adviceType())
                .update(kh, "id");
        long newId = kh.getKey().longValue();
        for (int i = 0; i < current.scriptBlocks().size(); i++) {
            ScriptBlockDto b = current.scriptBlocks().get(i);
            jdbc.sql("""
                    INSERT INTO script_blocks (video_id, user_id, start_sec, end_sec, beat, visual, words, sort_order)
                    VALUES (:videoId, :userId, :start, :end, :beat, :visual, :words, :ord)
                    """)
                    .param("videoId", newId).param("userId", userId)
                    .param("start", b.startSec()).param("end", b.endSec())
                    .param("beat", b.beat()).param("visual", b.visual()).param("words", b.words()).param("ord", i)
                    .update();
        }
        return getVideo(userId, newId);
    }

    // ---------- Script Blocks & Versions ----------

    @Transactional
    public VideoDetailDto saveScriptBlocks(long userId, long videoId, SaveScriptBlocksRequest req) {
        VideoDetailDto current = getVideo(userId, videoId);
        if (req.saveVersion()) {
            saveScriptVersionInternal(userId, current, req.versionLabel());
        }
        jdbc.sql("DELETE FROM script_blocks WHERE video_id = :videoId AND user_id = :userId")
                .param("videoId", videoId).param("userId", userId).update();
        List<ScriptBlockDto> blocks = req.blocks() == null ? List.of() : req.blocks();
        for (int i = 0; i < blocks.size(); i++) {
            ScriptBlockDto b = blocks.get(i);
            jdbc.sql("""
                    INSERT INTO script_blocks (video_id, user_id, start_sec, end_sec, beat, visual, words, sort_order)
                    VALUES (:videoId, :userId, :start, :end, :beat, :visual, :words, :ord)
                    """)
                    .param("videoId", videoId)
                    .param("userId", userId)
                    .param("start", Math.max(0, b.startSec()))
                    .param("end", Math.max(0, b.endSec()))
                    .param("beat", blankToNull(b.beat()))
                    .param("visual", blankToNull(b.visual()))
                    .param("words", blankToNull(b.words()))
                    .param("ord", i)
                    .update();
        }
        jdbc.sql("UPDATE videos SET script_mode = 'BLOCKS', updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :userId")
                .param("id", videoId).param("userId", userId).update();
        return getVideo(userId, videoId);
    }

    @Transactional
    public VideoDetailDto snapshotScriptVersion(long userId, long videoId, String label) {
        VideoDetailDto current = getVideo(userId, videoId);
        saveScriptVersionInternal(userId, current, label);
        return getVideo(userId, videoId);
    }

    @Transactional
    public VideoDetailDto restoreScriptVersion(long userId, long videoId, long versionId) {
        VideoDetailDto current = getVideo(userId, videoId);
        ScriptVersionDto target = fetchScriptVersions(userId, videoId).stream()
                .filter(v -> v.id() == versionId)
                .findFirst()
                .orElseThrow(() -> ApiException.notFound("Script version not found."));
        saveScriptVersionInternal(userId, current, "Before restoring v" + target.versionNumber());
        jdbc.sql("UPDATE videos SET script_mode = :mode, free_script_notes = :notes, updated_at = CURRENT_TIMESTAMP WHERE id = :id AND user_id = :userId")
                .param("mode", target.scriptMode())
                .param("notes", target.freeScriptNotes())
                .param("id", videoId)
                .param("userId", userId)
                .update();
        jdbc.sql("DELETE FROM script_blocks WHERE video_id = :videoId AND user_id = :userId")
                .param("videoId", videoId).param("userId", userId).update();
        for (int i = 0; i < target.blocks().size(); i++) {
            ScriptBlockDto b = target.blocks().get(i);
            jdbc.sql("""
                    INSERT INTO script_blocks (video_id, user_id, start_sec, end_sec, beat, visual, words, sort_order)
                    VALUES (:videoId, :userId, :start, :end, :beat, :visual, :words, :ord)
                    """)
                    .param("videoId", videoId).param("userId", userId)
                    .param("start", b.startSec()).param("end", b.endSec())
                    .param("beat", b.beat()).param("visual", b.visual()).param("words", b.words()).param("ord", i)
                    .update();
        }
        return getVideo(userId, videoId);
    }

    private void saveScriptVersionInternal(long userId, VideoDetailDto current, String label) {
        int nextVer = jdbc.sql("SELECT COALESCE(MAX(version_number), 0) + 1 FROM script_versions WHERE video_id = :videoId AND user_id = :userId")
                .param("videoId", current.id()).param("userId", userId).query(Integer.class).single();
        jdbc.sql("""
                INSERT INTO script_versions (video_id, user_id, version_number, label, script_mode, free_script_notes, blocks_json)
                VALUES (:videoId, :userId, :ver, :label, :mode, :notes, :blocks)
                """)
                .param("videoId", current.id())
                .param("userId", userId)
                .param("ver", nextVer)
                .param("label", (label == null || label.isBlank()) ? "Version " + nextVer : label.trim())
                .param("mode", current.scriptMode())
                .param("notes", current.freeScriptNotes())
                .param("blocks", json.toJson(current.scriptBlocks()))
                .update();
    }

    // ---------- Upload Kit ----------

    public UploadKitDto buildUploadKit(long userId, long videoId) {
        VideoDetailDto v = getVideo(userId, videoId);
        ChannelDto channel = channelService.getChannel(userId, v.channelId());

        StringBuilder desc = new StringBuilder();
        if (v.description() != null && !v.description().isBlank()) {
            desc.append(v.description().trim());
        }
        if (v.generatedChapters() != null && !v.generatedChapters().isBlank()) {
            if (!desc.isEmpty()) desc.append("\n\n");
            desc.append("Chapters:\n").append(v.generatedChapters());
        }
        if (v.effectiveStandardDescription() != null && !v.effectiveStandardDescription().isBlank()) {
            if (!desc.isEmpty()) desc.append("\n\n");
            desc.append(v.effectiveStandardDescription().trim());
        }

        List<String> notes = new ArrayList<>();
        notes.add("Upload as Private first if scheduling a publish time on YouTube.");
        notes.add("Always select Paid Promotion explicitly in YouTube Studio (no default since 16 Nov 2026).");
        notes.add("Answer the Altered/Synthetic Content question (India IT Rules 2026).");
        if (v.checklist().asci().paidPromotion()) {
            notes.add(v.checklist().asci().labelRuleSummary());
        }
        if (v.checklist().asci().qualificationReminder() != null) {
            notes.add(v.checklist().asci().qualificationReminder());
        }

        return new UploadKitDto(
                v.id(),
                channel.name(),
                channel.timezone(),
                v.title(),
                desc.toString(),
                v.tags(),
                v.effectiveCategory(),
                v.effectiveLanguage(),
                v.privacy(),
                v.paidPromotion(),
                v.syntheticContent(),
                v.scheduledAt() != null ? v.scheduledAt().toString() : null,
                v.checklist().asci(),
                v.checklist(),
                notes
        );
    }

    // ---------- Helpers ----------

    private VideoDetailDto buildVideoDetail(long userId, ResultSet rs) throws SQLException {
        long id = rs.getLong("id");
        long channelId = rs.getLong("channel_id");
        Long collId = getNullableLong(rs, "collection_id");
        Long grpId = getNullableLong(rs, "group_id");

        ChannelDto channel = channelService.getChannel(userId, channelId);
        RawCollection coll = collId != null ? requireCollection(userId, collId) : null;
        RawGroup grp = grpId != null ? requireGroup(userId, grpId) : null;
        String collSource = coll != null ? coll.type() : null;

        String rawLang = rs.getString("language");
        String rawCat = rs.getString("category");

        Resolved lang = resolve(rawLang, coll != null ? coll.language() : null, collSource, channel.language());
        Resolved cat = resolve(rawCat, coll != null ? coll.category() : null, collSource, channel.defaultCategory());
        Resolved aud = resolve(null, coll != null ? coll.audience() : null, collSource, channel.audience());
        Resolved tone = resolve(null, coll != null ? coll.tone() : null, collSource, channel.tone());
        Resolved stdDesc = resolve(null, coll != null ? coll.standardDescription() : null, collSource, channel.standardDescription());

        List<ScriptBlockDto> blocks = fetchScriptBlocks(userId, id);
        List<ScriptVersionDto> versions = fetchScriptVersions(userId, id);
        String chapters = checklistService.generateChapters(blocks);

        ChecklistResult checklist = checklistService.evaluate(
                rs.getString("title"),
                rs.getString("description"),
                rs.getString("format"),
                rs.getString("privacy"),
                getNullableBoolean(rs, "paid_promotion"),
                getNullableInt(rs, "duration_sec"),
                getNullableInt(rs, "brand_section_sec"),
                rs.getString("aspect_ratio"),
                getNullableBoolean(rs, "synthetic_content"),
                rs.getString("advice_type"),
                rs.getString("script_mode"),
                rs.getString("free_script_notes"),
                blocks
        );

        return new VideoDetailDto(
                id,
                channelId,
                collId,
                coll != null ? coll.title() : null,
                grpId,
                grp != null ? grp.title() : null,
                rs.getString("title"),
                rs.getString("format"),
                rs.getString("stage"),
                rs.getBoolean("upload_failed"),
                rs.getString("last_upload_error"),
                toInstant(rs.getTimestamp("scheduled_at")),
                toInstant(rs.getTimestamp("published_at")),
                getNullableInt(rs, "duration_sec"),
                rs.getString("aspect_ratio"),
                json.readStringList(rs.getString("title_options_json")),
                rs.getString("description"),
                json.readStringList(rs.getString("tags_json")),
                rawCat,
                rawLang,
                json.readStringList(rs.getString("links_json")),
                rs.getString("notes"),
                rs.getString("script_mode"),
                rs.getString("free_script_notes"),
                rs.getString("privacy"),
                getNullableBoolean(rs, "paid_promotion"),
                getNullableInt(rs, "brand_section_sec"),
                getNullableBoolean(rs, "synthetic_content"),
                rs.getString("advice_type"),
                rs.getString("youtube_video_id"),
                rs.getInt("sort_order"),
                lang.value(), lang.source(),
                cat.value(), cat.source(),
                aud.value(), aud.source(),
                tone.value(), tone.source(),
                stdDesc.value(), stdDesc.source(),
                blocks,
                versions,
                chapters,
                checklist,
                toInstant(rs.getTimestamp("created_at")),
                toInstant(rs.getTimestamp("updated_at"))
        );
    }

    private List<ScriptBlockDto> fetchScriptBlocks(long userId, long videoId) {
        return jdbc.sql("SELECT * FROM script_blocks WHERE video_id = :videoId AND user_id = :userId ORDER BY sort_order ASC, id ASC")
                .param("videoId", videoId).param("userId", userId)
                .query((rs, rowNum) -> new ScriptBlockDto(
                        rs.getLong("id"),
                        rs.getInt("start_sec"),
                        rs.getInt("end_sec"),
                        rs.getString("beat"),
                        rs.getString("visual"),
                        rs.getString("words"),
                        rs.getInt("sort_order")
                )).list();
    }

    private List<ScriptVersionDto> fetchScriptVersions(long userId, long videoId) {
        return jdbc.sql("SELECT * FROM script_versions WHERE video_id = :videoId AND user_id = :userId ORDER BY version_number DESC")
                .param("videoId", videoId).param("userId", userId)
                .query((rs, rowNum) -> new ScriptVersionDto(
                        rs.getLong("id"),
                        rs.getInt("version_number"),
                        rs.getString("label"),
                        rs.getString("script_mode"),
                        rs.getString("free_script_notes"),
                        json.readList(rs.getString("blocks_json"), new TypeReference<List<ScriptBlockDto>>() {}),
                        toInstant(rs.getTimestamp("created_at"))
                )).list();
    }

    private RawCollection requireCollection(long userId, long id) {
        return jdbc.sql("SELECT * FROM collections WHERE id = :id AND user_id = :userId")
                .param("id", id).param("userId", userId).query(this::mapRawCollection)
                .optional().orElseThrow(() -> ApiException.notFound("Course or show not found."));
    }

    private RawGroup requireGroup(long userId, long id) {
        return jdbc.sql("SELECT * FROM collection_groups WHERE id = :id AND user_id = :userId")
                .param("id", id).param("userId", userId).query(this::mapRawGroup)
                .optional().orElseThrow(() -> ApiException.notFound("Module or season not found."));
    }

    private RawCollection mapRawCollection(ResultSet rs, int rowNum) throws SQLException {
        return new RawCollection(
                rs.getLong("id"), rs.getLong("channel_id"), rs.getString("type"),
                rs.getString("title"), rs.getString("description"), rs.getString("language"),
                rs.getString("category"), rs.getString("audience"), rs.getString("tone"),
                rs.getString("standard_description"), rs.getInt("sort_order"), rs.getBoolean("archived")
        );
    }

    private RawGroup mapRawGroup(ResultSet rs, int rowNum) throws SQLException {
        return new RawGroup(rs.getLong("id"), rs.getLong("collection_id"), rs.getString("title"), rs.getInt("sort_order"));
    }

    private Resolved resolve(String videoVal, String collVal, String collSource, String channelVal) {
        if (videoVal != null && !videoVal.isBlank()) return new Resolved(videoVal, "VIDEO");
        if (collVal != null && !collVal.isBlank()) return new Resolved(collVal, collSource != null ? collSource : "COLLECTION");
        return new Resolved(channelVal, "CHANNEL");
    }

    private String firstNonBlank(String... values) {
        for (String v : values) {
            if (v != null && !v.isBlank()) return v;
        }
        return null;
    }

    private String blankToNull(String s) {
        return (s == null || s.isBlank()) ? null : s.trim();
    }

    private Long getNullableLong(ResultSet rs, String col) throws SQLException {
        long val = rs.getLong(col);
        return rs.wasNull() ? null : val;
    }

    private Integer getNullableInt(ResultSet rs, String col) throws SQLException {
        int val = rs.getInt(col);
        return rs.wasNull() ? null : val;
    }

    private Boolean getNullableBoolean(ResultSet rs, String col) throws SQLException {
        boolean val = rs.getBoolean(col);
        return rs.wasNull() ? null : val;
    }

    private Instant toInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }

    private record RawCollection(long id, long channelId, String type, String title, String description,
                                 String language, String category, String audience, String tone,
                                 String standardDescription, int sortOrder, boolean archived) {}
    private record RawGroup(long id, long collectionId, String title, int sortOrder) {}
    private record Resolved(String value, String source) {}
}
