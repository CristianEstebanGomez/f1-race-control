package io.f1racecontrol;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.f1racecontrol.config.AppProperties;
import io.f1racecontrol.config.AppProperties.RateLimitProperties;
import io.f1racecontrol.security.RateLimitFilter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

class RateLimitFilterTest {

    @RestController
    static class StubController {
        @GetMapping("/api/v1/sessions")
        public String sessions() {
            return "ok";
        }

        @PostMapping("/api/v1/strategy/simulate")
        public String simulate() {
            return "ok";
        }

        @PostMapping("/graphql")
        public String graphql() {
            return "ok";
        }
    }

    @Test
    void enforcesComputeRateLimitWhileRoutingAnonymousGraphqlToReadBucket() throws Exception {
        AppProperties props = new AppProperties(
                "http://localhost:8001",
                "test-secret-000000000000000000000000",
                null,
                new RateLimitProperties(true, 100, 5, 10)
        );
        @SuppressWarnings("unchecked")
        ObjectProvider<StringRedisTemplate> emptyRedis = (ObjectProvider<StringRedisTemplate>) org.mockito.Mockito.mock(ObjectProvider.class);
        RateLimitFilter filter = new RateLimitFilter(props, emptyRedis);
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new StubController()).addFilters(filter).build();

        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/v1/strategy/simulate").header("X-Real-IP", "203.0.113.10"))
                    .andExpect(status().isOk());
        }

        mvc.perform(post("/api/v1/strategy/simulate").header("X-Real-IP", "203.0.113.10"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error").value("RATE_LIMIT_EXCEEDED"));

        for (int i = 0; i < 15; i++) {
            mvc.perform(post("/graphql").header("X-Real-IP", "203.0.113.11"))
                    .andExpect(status().isOk());
        }

        mvc.perform(get("/api/v1/sessions").header("X-Real-IP", "203.0.113.11"))
                .andExpect(status().isOk());
    }
}
