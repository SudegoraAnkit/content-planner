package com.ytplanner.plan;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.plan.PlanModels.*;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class PlanController {

    private final PlanService planService;
    private final CurrentUser currentUser;

    public PlanController(PlanService planService, CurrentUser currentUser) {
        this.planService = planService;
        this.currentUser = currentUser;
    }

    @GetMapping("/channels/{channelId}/tree")
    public TreeResponse getTree(@PathVariable long channelId) {
        return planService.getTree(currentUser.requireUserId(), channelId);
    }

    @PostMapping("/collections")
    public ResponseEntity<CollectionDto> createCollection(@Valid @RequestBody CreateCollectionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(planService.createCollection(currentUser.requireUserId(), request));
    }

    @PatchMapping("/collections/{collectionId}")
    public Map<String, String> updateCollection(
            @PathVariable long collectionId,
            @Valid @RequestBody UpdateCollectionRequest request
    ) {
        planService.updateCollection(currentUser.requireUserId(), collectionId, request);
        return Map.of("status", "ok");
    }

    @PostMapping("/collections/reorder")
    public Map<String, String> reorderCollections(@RequestBody ReorderRequest request) {
        planService.reorderCollections(currentUser.requireUserId(), request.ids());
        return Map.of("status", "ok");
    }

    @PostMapping("/collections/{collectionId}/groups")
    public ResponseEntity<CollectionGroupDto> createGroup(
            @PathVariable long collectionId,
            @Valid @RequestBody CreateGroupRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(planService.createGroup(currentUser.requireUserId(), collectionId, request));
    }

    @PostMapping("/collections/{collectionId}/groups/reorder")
    public Map<String, String> reorderGroups(@PathVariable long collectionId, @RequestBody ReorderRequest request) {
        planService.reorderGroups(currentUser.requireUserId(), collectionId, request.ids());
        return Map.of("status", "ok");
    }

    @PatchMapping("/collections/{collectionId}/groups/{groupId}")
    public Map<String, String> updateGroup(
            @PathVariable long collectionId,
            @PathVariable long groupId,
            @Valid @RequestBody CreateGroupRequest request
    ) {
        planService.updateGroup(currentUser.requireUserId(), collectionId, groupId, request.title());
        return Map.of("status", "ok");
    }

    @PostMapping("/videos/reorder")
    public Map<String, String> reorderVideos(@RequestBody ReorderVideosRequest request) {
        planService.reorderVideos(currentUser.requireUserId(), request);
        return Map.of("status", "ok");
    }

    @GetMapping("/videos")
    public List<VideoSummaryDto> listVideos(
            @RequestParam long channelId,
            @RequestParam(required = false) String stage,
            @RequestParam(required = false) String format,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) Long collectionId
    ) {
        return planService.listVideos(currentUser.requireUserId(), channelId, stage, format, q, collectionId);
    }

    @PostMapping("/videos")
    public ResponseEntity<VideoDetailDto> createVideo(@Valid @RequestBody CreateVideoRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(planService.createVideo(currentUser.requireUserId(), request));
    }

    @GetMapping("/videos/{videoId}")
    public VideoDetailDto getVideo(@PathVariable long videoId) {
        return planService.getVideo(currentUser.requireUserId(), videoId);
    }

    @PatchMapping("/videos/{videoId}")
    public VideoDetailDto updateVideo(@PathVariable long videoId, @Valid @RequestBody UpdateVideoRequest request) {
        return planService.updateVideo(currentUser.requireUserId(), videoId, request);
    }

    @PatchMapping("/videos/{videoId}/slot")
    public Map<String, String> updateSlot(@PathVariable long videoId, @RequestBody UpdateSlotRequest request) {
        planService.updateSlot(currentUser.requireUserId(), videoId, request.scheduledAt());
        return Map.of("status", "ok");
    }

    @DeleteMapping("/videos/{videoId}")
    public Map<String, String> deleteVideo(@PathVariable long videoId) {
        planService.deleteVideo(currentUser.requireUserId(), videoId);
        return Map.of("status", "deleted");
    }

    @PostMapping("/videos/{videoId}/transfer")
    public VideoDetailDto moveOrCopy(@PathVariable long videoId, @RequestBody MoveOrCopyRequest request) {
        return planService.moveOrCopyIdea(currentUser.requireUserId(), videoId, request);
    }

    @PutMapping("/videos/{videoId}/script-blocks")
    public VideoDetailDto saveScriptBlocks(@PathVariable long videoId, @RequestBody SaveScriptBlocksRequest request) {
        return planService.saveScriptBlocks(currentUser.requireUserId(), videoId, request);
    }

    @PostMapping("/videos/{videoId}/script-versions")
    public VideoDetailDto saveScriptVersion(@PathVariable long videoId, @RequestBody(required = false) Map<String, String> body) {
        String label = body != null ? body.get("label") : null;
        return planService.snapshotScriptVersion(currentUser.requireUserId(), videoId, label);
    }

    @PostMapping("/videos/{videoId}/script-versions/{versionId}/restore")
    public VideoDetailDto restoreScriptVersion(@PathVariable long videoId, @PathVariable long versionId) {
        return planService.restoreScriptVersion(currentUser.requireUserId(), videoId, versionId);
    }

    @GetMapping("/videos/{videoId}/upload-kit")
    public UploadKitDto uploadKit(@PathVariable long videoId) {
        return planService.buildUploadKit(currentUser.requireUserId(), videoId);
    }
}
