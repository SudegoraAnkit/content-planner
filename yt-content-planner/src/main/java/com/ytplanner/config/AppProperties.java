package com.ytplanner.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public record AppProperties(
        String dataDir,
        String encryptionKey,
        String corsOrigins,
        Auth auth,
        Youtube youtube,
        Ai ai
) {
    public record Auth(boolean allowRegistration, Google google) {
        public record Google(String clientId, String clientSecret, String redirectUri) {
            public boolean isEnabled() {
                return clientId != null && !clientId.isBlank()
                        && clientSecret != null && !clientSecret.isBlank();
            }
        }
    }

    public record Youtube(int dailyUploadLimit, int dailyQuotaLimit, int testingTokenExpiryDays) {}

    public record Ai(String apiKey, String provider, String model) {
        public boolean isConfigured() {
            return apiKey != null && !apiKey.isBlank();
        }
    }
}
