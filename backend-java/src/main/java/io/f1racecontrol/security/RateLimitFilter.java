package io.f1racecontrol.security;

import io.f1racecontrol.config.AppProperties;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private final AppProperties properties;
    private final ObjectProvider<StringRedisTemplate> redisProvider;
    private final Map<String, WindowCounter> localCounters = new ConcurrentHashMap<>();

    public RateLimitFilter(AppProperties properties, ObjectProvider<StringRedisTemplate> redisProvider) {
        this.properties = properties;
        this.redisProvider = redisProvider;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain
    ) throws ServletException, IOException {
        if (!properties.rateLimit().enabled()) {
            filterChain.doFilter(request, response);
            return;
        }

        String path = request.getRequestURI();
        if (!path.startsWith("/api/") && !path.startsWith("/graphql")) {
            filterChain.doFilter(request, response);
            return;
        }

        String clientIp = resolveClientIp(request);
        BucketSpec spec = classifyRequest(request, path);
        String key = "f1rc:rl:" + spec.name() + ":" + clientIp + ":" + (Instant.now().getEpochSecond() / 60);

        long count = incrementCounter(key);
        if (count > spec.limitPerMinute()) {
            response.setStatus(429);
            response.setHeader("Retry-After", "60");
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.getWriter().write("""
                    {"error":"RATE_LIMIT_EXCEEDED","message":"Too many requests for %s endpoints; retry in 60s."}
                    """.formatted(spec.name()));
            return;
        }

        filterChain.doFilter(request, response);
    }

    private BucketSpec classifyRequest(HttpServletRequest request, String path) {
        String method = request.getMethod();
        if (path.startsWith("/api/v1/strategy/simulate")
                || path.startsWith("/api/v1/ai")
                || path.startsWith("/api/v1/ingest")
                || path.contains("/telemetry")) {
            return new BucketSpec("compute", Math.max(5, properties.rateLimit().computePerMinute()));
        }
        if (path.startsWith("/graphql")) {
            boolean hasAuth = request.getHeader("Authorization") != null;
            return hasAuth
                    ? new BucketSpec("write", Math.max(10, properties.rateLimit().writePerMinute()))
                    : new BucketSpec("read", Math.max(60, properties.rateLimit().readPerMinute()));
        }
        if ("POST".equals(method) || "DELETE".equals(method) || "PATCH".equals(method)) {
            return new BucketSpec("write", Math.max(10, properties.rateLimit().writePerMinute()));
        }
        return new BucketSpec("read", Math.max(60, properties.rateLimit().readPerMinute()));
    }

    private long incrementCounter(String key) {
        StringRedisTemplate redis = redisProvider.getIfAvailable();
        if (redis != null) {
            try {
                Long val = redis.opsForValue().increment(key);
                if (val != null && val == 1L) {
                    redis.expire(key, Duration.ofSeconds(65));
                }
                if (val != null) {
                    return val;
                }
            } catch (Exception ignored) {
                // Fall back to in-memory counter if Redis is briefly unavailable
            }
        }
        long epochMin = Instant.now().getEpochSecond() / 60;
        WindowCounter wc = localCounters.compute(key, (k, existing) -> {
            if (existing == null || existing.minute != epochMin) {
                return new WindowCounter(epochMin);
            }
            return existing;
        });
        if (localCounters.size() > 2048) {
            localCounters.entrySet().removeIf(e -> e.getValue().minute < epochMin - 1);
        }
        return wc.count.incrementAndGet();
    }

    private static String resolveClientIp(HttpServletRequest req) {
        String realIp = req.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return req.getRemoteAddr() == null ? "unknown" : req.getRemoteAddr();
    }

    private record BucketSpec(String name, int limitPerMinute) {}

    private static final class WindowCounter {
        final long minute;
        final AtomicInteger count = new AtomicInteger(0);

        WindowCounter(long minute) {
            this.minute = minute;
        }
    }
}
