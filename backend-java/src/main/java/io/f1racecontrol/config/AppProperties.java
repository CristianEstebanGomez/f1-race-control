package io.f1racecontrol.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "f1")
public record AppProperties(
        String engineUrl,
        String jwtSecret,
        List<String> corsOrigins,
        RateLimitProperties rateLimit
) {
    public record RateLimitProperties(
            boolean enabled,
            int readPerMinute,
            int computePerMinute,
            int writePerMinute
    ) {}
}
