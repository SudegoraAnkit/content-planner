package com.ytplanner.config;

import com.ytplanner.auth.AuthUserPrincipal;
import com.ytplanner.common.RateLimitService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.annotation.Order;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Protects all /api/** endpoints from accidental bursts or quota exhaustion.
 * Stricter limits apply to external YouTube & Gemini endpoints.
 */
@Component
@Order(10)
public class RateLimitFilter extends OncePerRequestFilter {

    private final RateLimitService rateLimitService;

    public RateLimitFilter(RateLimitService rateLimitService) {
        this.rateLimitService = rateLimitService;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getRequestURI();
        return !path.startsWith("/api/") || path.equals("/api/health") || "OPTIONS".equalsIgnoreCase(request.getMethod());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        String path = request.getRequestURI();
        String method = request.getMethod();
        String actor = resolveActorKey(request);

        boolean expensive = isExpensiveExternalCall(path, method);
        String bucket = expensive ? "ext:" + actor : "api:" + actor;
        int limit = expensive ? 12 : 120; // 12 external API calls/min, 120 general API calls/min

        RateLimitService.RateLimitResult res = rateLimitService.tryAcquire(bucket, limit, 60);
        response.setHeader("X-RateLimit-Limit", String.valueOf(res.limit()));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(res.remaining()));

        if (!res.allowed()) {
            response.setStatus(429);
            response.setHeader("Retry-After", String.valueOf(res.retryAfterSeconds()));
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("{\"error\":\"Too many requests — please wait "
                    + res.retryAfterSeconds() + " seconds to avoid exhausting API quota.\","
                    + "\"code\":\"RATE_LIMITED\",\"retryAfterSeconds\":" + res.retryAfterSeconds() + "}");
            return;
        }

        filterChain.doFilter(request, response);
    }

    private boolean isExpensiveExternalCall(String path, String method) {
        if ("GET".equalsIgnoreCase(method) && path.contains("/youtube/analytics")) {
            return false; // Cached snapshot reads are cheap
        }
        return path.contains("/youtube/analytics/refresh")
                || path.contains("/youtube/fetch-stats")
                || (path.contains("/performance-checks/") && path.endsWith("/refresh"))
                || ("POST".equalsIgnoreCase(method) && path.endsWith("/ai-suggestions"));
    }

    private String resolveActorKey(HttpServletRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AuthUserPrincipal p) {
            return "u:" + p.getUserId();
        }
        return "ip:" + request.getRemoteAddr();
    }
}
