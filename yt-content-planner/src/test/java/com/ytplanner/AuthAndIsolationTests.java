package com.ytplanner;

import com.ytplanner.auth.AuthService;
import com.ytplanner.auth.UserAccount;
import com.ytplanner.channel.ChannelModels.CreateChannelRequest;
import com.ytplanner.channel.ChannelService;
import com.ytplanner.common.ApiException;
import com.ytplanner.plan.PlanModels.CreateCollectionRequest;
import com.ytplanner.plan.PlanModels.CreateGroupRequest;
import com.ytplanner.plan.PlanModels.CreateVideoRequest;
import com.ytplanner.plan.PlanModels.ReorderVideosRequest;
import com.ytplanner.plan.PlanModels.UpdateVideoRequest;
import com.ytplanner.plan.PlanService;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AuthAndIsolationTests {

    @Autowired
    AuthService authService;

    @Autowired
    ChannelService channelService;

    @Autowired
    PlanService planService;

    @Test
    void localAndGoogleAuthPlusMultiUserIsolation() {
        UserAccount alice = authService.registerLocal("alice@example.com", "alice", "Alice", "StrongPass1!");
        UserAccount authenticated = authService.authenticateLocal("alice@example.com", "StrongPass1!");
        assertEquals(alice.id(), authenticated.id());
        assertThrows(ApiException.class, () -> authService.authenticateLocal("alice", "wrongpass"));

        // Google sign-in links cleanly to existing verified email account
        UserAccount linked = authService.upsertGoogleUser("google-sub-alice", "alice@example.com", "Alice G", "https://example.com/a.png");
        assertEquals(alice.id(), linked.id());
        assertNotNull(linked.googleSub());

        // Separate user cannot see Alice's channel or video
        UserAccount bob = authService.upsertGoogleUser("google-sub-bob", "bob@example.com", "Bob", null);
        var aliceChannel = channelService.createChannel(alice.id(), new CreateChannelRequest(
                "Alice Channel", "Hinglish", "Devs", "Friendly", null, "18:30", "Asia/Kolkata", "27"));
        var aliceVideo = planService.createVideo(alice.id(), new CreateVideoRequest(
                aliceChannel.id(), "Spring Boot Hinglish Guide", "ONE_OFF", null, null));

        assertEquals(1, channelService.listChannels(alice.id(), false).size());
        assertEquals(0, channelService.listChannels(bob.id(), false).size());
        assertThrows(ApiException.class, () -> channelService.getChannel(bob.id(), aliceChannel.id()));
        assertThrows(ApiException.class, () -> planService.getVideo(bob.id(), aliceVideo.id()));

        // Inherited fields fall back from video -> channel
        assertEquals("Hinglish", aliceVideo.effectiveLanguage());
        assertEquals("CHANNEL", aliceVideo.languageSource());

        // Assign unassigned video to a Course -> Module, switch module, then clear
        var course = planService.createCollection(alice.id(), new CreateCollectionRequest(
                aliceChannel.id(), "COURSE", "Spring Boot Course", null, "Hindi", null, null, null, null));
        var mod1 = planService.createGroup(alice.id(), course.id(), new CreateGroupRequest("Basics"));
        var mod2 = planService.createGroup(alice.id(), course.id(), new CreateGroupRequest("Security"));

        var assigned = planService.updateVideo(alice.id(), aliceVideo.id(), new UpdateVideoRequest(
                null, null, null, course.id(), false, mod1.id(), false,
                null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null));
        assertEquals(course.id(), assigned.collectionId());
        assertEquals(mod1.id(), assigned.groupId());
        assertEquals("Hindi", assigned.effectiveLanguage());
        assertEquals("COURSE", assigned.languageSource());

        var switched = planService.updateVideo(alice.id(), aliceVideo.id(), new UpdateVideoRequest(
                null, null, null, course.id(), false, mod2.id(), false,
                null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null));
        assertEquals(mod2.id(), switched.groupId());

        // Reorder and move video back to mod1 via drag/drop endpoint, then detach as ONE_OFF
        var secondVideo = planService.createVideo(alice.id(), new CreateVideoRequest(
                aliceChannel.id(), "Second Video", "COURSE", course.id(), mod1.id()));
        planService.reorderVideos(alice.id(), new ReorderVideosRequest(
                course.id(), mod1.id(), null, List.of(aliceVideo.id(), secondVideo.id())));
        var tree = planService.getTree(alice.id(), aliceChannel.id());
        assertEquals(2, tree.collections().get(0).totalVideos());
        assertEquals(aliceVideo.id(), tree.collections().get(0).groups().get(0).videos().get(0).id());

        planService.reorderVideos(alice.id(), new ReorderVideosRequest(
                null, null, "ONE_OFF", List.of(secondVideo.id())));
        assertEquals(1, planService.getTree(alice.id(), aliceChannel.id()).oneOffVideos().size());

        // Bob cannot assign Alice's course/module
        var bobChannel = channelService.createChannel(bob.id(), new CreateChannelRequest(
                "Bob Channel", "English", null, null, null, "18:00", "Asia/Kolkata", "22"));
        var bobVideo = planService.createVideo(bob.id(), new CreateVideoRequest(
                bobChannel.id(), "Bob Video", "ONE_OFF", null, null));
        assertThrows(ApiException.class, () -> planService.updateVideo(bob.id(), bobVideo.id(), new UpdateVideoRequest(
                null, null, null, course.id(), false, mod1.id(), false,
                null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null)));
    }
}
