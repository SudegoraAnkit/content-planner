package com.ytplanner.channel;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class ChannelModels {

    private ChannelModels() {}

    public record ChannelDto(
            long id,
            String name,
            boolean archived,
            String language,
            String audience,
            String tone,
            String standardDescription,
            String usualUploadTime,
            String timezone,
            String defaultCategory,
            boolean autoUploadEnabled,
            String defaultPrivacy,
            String youtubeChannelId,
            boolean youtubeConnected,
            Instant youtubeTokenExpiresAt,
            boolean youtubeAppInTesting,
            List<ChannelRuleDto> rules,
            int videoCount,
            Instant createdAt,
            Instant updatedAt
    ) {}

    public record ChannelRuleDto(
            long id,
            long channelId,
            String ruleText,
            Long sourceVideoId,
            Instant createdAt
    ) {}

    public record CreateChannelRequest(
            @NotBlank @Size(max = 160) String name,
            String language,
            @Size(max = 300) String audience,
            @Size(max = 300) String tone,
            String standardDescription,
            @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "Use HH:mm format (e.g. 18:00)") String usualUploadTime,
            String timezone,
            String defaultCategory
    ) {}

    public record UpdateChannelRequest(
            @Size(max = 160) String name,
            Boolean archived,
            String language,
            @Size(max = 300) String audience,
            @Size(max = 300) String tone,
            String standardDescription,
            @Pattern(regexp = "^([01]\\d|2[0-3]):[0-5]\\d$", message = "Use HH:mm format (e.g. 18:00)") String usualUploadTime,
            String timezone,
            String defaultCategory,
            Boolean autoUploadEnabled,
            String defaultPrivacy
    ) {}

    public record CreateRuleRequest(
            @NotBlank @Size(max = 2000) String ruleText,
            Long sourceVideoId
    ) {}
}
