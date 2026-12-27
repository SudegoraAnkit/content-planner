package com.ytplanner.channel;

import com.ytplanner.auth.CurrentUser;
import com.ytplanner.channel.ChannelModels.*;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/channels")
public class ChannelController {

    private final ChannelService channelService;
    private final CurrentUser currentUser;

    public ChannelController(ChannelService channelService, CurrentUser currentUser) {
        this.channelService = channelService;
        this.currentUser = currentUser;
    }

    @GetMapping
    public List<ChannelDto> list(@RequestParam(defaultValue = "false") boolean includeArchived) {
        return channelService.listChannels(currentUser.requireUserId(), includeArchived);
    }

    @GetMapping("/{channelId}")
    public ChannelDto get(@PathVariable long channelId) {
        return channelService.getChannel(currentUser.requireUserId(), channelId);
    }

    @PostMapping
    public ResponseEntity<ChannelDto> create(@Valid @RequestBody CreateChannelRequest request) {
        ChannelDto created = channelService.createChannel(currentUser.requireUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/{channelId}")
    public ChannelDto update(@PathVariable long channelId, @Valid @RequestBody UpdateChannelRequest request) {
        return channelService.updateChannel(currentUser.requireUserId(), channelId, request);
    }

    @GetMapping("/{channelId}/rules")
    public List<ChannelRuleDto> listRules(@PathVariable long channelId) {
        return channelService.listRules(currentUser.requireUserId(), channelId);
    }

    @PostMapping("/{channelId}/rules")
    public ResponseEntity<ChannelRuleDto> addRule(
            @PathVariable long channelId,
            @Valid @RequestBody CreateRuleRequest request
    ) {
        ChannelRuleDto rule = channelService.addRule(currentUser.requireUserId(), channelId, request);
        return ResponseEntity.status(HttpStatus.CREATED).body(rule);
    }

    @DeleteMapping("/{channelId}/rules/{ruleId}")
    public Map<String, String> deleteRule(@PathVariable long channelId, @PathVariable long ruleId) {
        channelService.deleteRule(currentUser.requireUserId(), channelId, ruleId);
        return Map.of("status", "deleted");
    }
}
