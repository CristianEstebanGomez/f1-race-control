package io.f1racecontrol.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

    @Bean
    public OpenAPI f1OpenApi() {
        return new OpenAPI()
                .info(new Info()
                        .title("F1 Race Control Gateway API")
                        .version("0.1.0")
                        .description("REST, GraphQL (@BatchMapping) & SSE Race Replay gateway over OpenF1 telemetry and PostgreSQL persistence"))
                .schemaRequirement("bearerAuth", new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT"));
    }
}
