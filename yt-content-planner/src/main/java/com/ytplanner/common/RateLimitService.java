package com.ytplanner.common;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Thread-safe fixed-window rate limiter + outbound HTTP retry helper with growing gaps (exponential backoff).
 */
@Component
public class RateLimitService {

    private static final Logger log = LoggerFactory.getLogger(RateLimitService.class);

    private final Map<String, WindowCounter> buckets = new ConcurrentHashMap<>();

    public RateLimitResult tryAcquire(String key, int maxRequests, long windowSeconds) {
        long now = Instant.now().getEpochSecond();
        long windowId = now / windowSeconds;
        String bucketKey = key;

        WindowCounter counter = buckets.compute(bucketKey, (k, existing) -> {
            if (existing == null || existing.windowId != windowId) {
                return new WindowCounter(windowId, 1);
            }
            return new WindowCounter(windowId, existing.count + 1);
        });

        // Periodic light cleanup so map stays bounded
        if (buckets.size() > 5000) {
            buckets.entrySet().removeIf(e -> e.getValue().windowId < windowId - 2);
        }

        long resetIn = Math.max(1, ((windowId + 1) * windowSeconds) - now);
        int remaining = Math.max(0, maxRequests - counter.count);
        boolean allowed = counter.count <= maxRequests;
        return new RateLimitResult(allowed, maxRequests, remaining, resetIn);
    }

    /**
     * Retries transient HTTP failures (429, 500, 502, 503, 504) or IO exceptions with exponential backoff.
     */
    public HttpResponse<String> executeWithRetry(String label, SupplierWithException<HttpResponse<String>> call) throws Exception {
        int maxAttempts = 3;
        long delayMs = 600L;
        Exception lastEx = null;

        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
                HttpResponse<String> res = call.get();
                int status = res.statusCode();
                if (!isRetryableStatus(status) || attempt == maxAttempts) {
                    return res;
                }
                long sleepMs = computeBackoffMs(res, delayMs);
                log.warn("{} returned HTTP {} (attempt {}/{}), retrying in {}ms", label, status, attempt, maxAttempts, sleepMs);
                sleepQuietly(sleepMs);
                delayMs *= 2;
            } catch (Exception ex) {
                lastEx = ex;
                if (attempt == maxAttempts) {
                    throw ex;
                }
                log.warn("{} failed with {} (attempt {}/{}), retrying in {}ms", label, ex.getClass().getSimpleName(), attempt, maxAttempts, delayMs);
                sleepQuietly(delayMs);
                delayMs *= 2;
            }
        }
        throw lastEx != null ? lastEx : new IllegalStateException(label + " failed after retries");
    }

    public static boolean isRetryableStatus(int status) {
        return status == 429 || status == 500 || status == 502 || status == 503 || status == 504;
    }

    private long computeBackoffMs(HttpResponse<String> res, long defaultDelayMs) {
        String retryAfter = res.headers().firstValue("Retry-After").orElse(null);
        if (retryAfter != null && retryAfter.matches("\\d+")) {
            long secs = Long.parseLong(retryAfter);
            return Math.min(5000L, Math.max(defaultDelayMs, secs * 1000L));
        }
        long jitter = (long) (Math.random() * 180L);
        return Math.min(5000L, defaultDelayMs + jitter);
    }

    private void sleepQuietly(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
        }
    }

    @FunctionalInterface
    public interface SupplierWithException<T> {
        T get() throws Exception;
    }

    private record WindowCounter(long windowId, int count) {}
    public record RateLimitResult(boolean allowed, int limit, int remaining, long retryAfterSeconds) {}
}
