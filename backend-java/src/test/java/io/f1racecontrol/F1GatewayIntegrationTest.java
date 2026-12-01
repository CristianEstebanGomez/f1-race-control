package io.f1racecontrol;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import io.f1racecontrol.client.F1EngineClient;
import io.f1racecontrol.dto.EngineDtos.DriverInfo;
import io.f1racecontrol.dto.EngineDtos.RaceEngineerResponse;
import io.f1racecontrol.dto.EngineDtos.SessionSummary;
import io.f1racecontrol.dto.EngineDtos.SimulatedLapPoint;
import io.f1racecontrol.dto.EngineDtos.StrategySimulationResponse;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class F1GatewayIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("f1racecontrol_test")
            .withUsername("f1test")
            .withPassword("f1test");

    @DynamicPropertySource
    static void registerProps(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
    }

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper mapper;

    @MockitoBean
    F1EngineClient engineClient;

    @BeforeEach
    void setupMocks() {
        when(engineClient.listSessions()).thenReturn(List.of(
                new SessionSummary(9472, 1229, 2024, "Bahrain", "Sakhir", "Sakhir", "Race", "2024-03-02", 57, 5412, "VER", 20)
        ));
        when(engineClient.getDrivers(9472)).thenReturn(List.of(
                new DriverInfo(1, "M VERSTAPPEN", "Max VERSTAPPEN", "VER", "Red Bull Racing", "#3671c6", "NED", null)
        ));
        when(engineClient.simulateStrategy(any())).thenReturn(
                new StrategySimulationResponse(
                        9472, 1, 5431.42, "1:30:31.420", 2, 95.28, 5438.2, 6.78, "Laps 15-19",
                        List.of(new SimulatedLapPoint(1, "SOFT", 1, 94.3, 94.3, false))
                )
        );
        when(engineClient.adviseRaceEngineer(any(), any())).thenReturn(
                new RaceEngineerResponse(
                        "strategy",
                        "BOX, BOX! UNDERSHIFT WINDOW",
                        "Two-stop SOFT-HARD-SOFT saves 6.78s vs 1-stop",
                        "Target pit window Laps 15-19 to jump LEC before Turn 1.",
                        List.of("Undercut +6.78s", "Window Laps 15-19"),
                        "Prepare Soft set at 190 kPa",
                        "heuristic-telemetry-analyzer",
                        1.8,
                        "key_missing"
                )
        );
    }

    @Test
    void seededStrategiesLoadAndRequireJwtForMutations() throws Exception {
        mvc.perform(get("/api/v1/strategies"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(org.hamcrest.Matchers.greaterThanOrEqualTo(2)));

        mvc.perform(post("/api/v1/strategies")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"sessionKey":9472,"driverNumber":1,"title":"Unauth Test","stintPlanJson":"[]","totalRaceTimeSec":5400,"undercutDeltaSec":2.1}
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void jwtStrategyCrudAndStewardNotePersistInPostgreSQL() throws Exception {
        String tokenBody = mvc.perform(post("/api/v1/auth/demo-token"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String token = mapper.readTree(tokenBody).get("token").asText();

        String created = mvc.perform(post("/api/v1/strategies")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"sessionKey":9472,"driverNumber":16,"title":"Leclerc Undercut Test","stintPlanJson":"[{\\"compound\\":\\"SOFT\\",\\"laps\\":15}]","totalRaceTimeSec":5440.5,"undercutDeltaSec":4.2,"notes":"Integration test"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.ownerUsername").value("race-engineer"))
                .andReturn().getResponse().getContentAsString();

        long id = mapper.readTree(created).get("id").asLong();
        assertThat(id).isPositive();

        mvc.perform(post("/api/v1/steward-notes")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"sessionKey":9472,"lapNumber":17,"category":"PIT_UNDERCUT","summary":"Early Medium swap undercut +2.3s clear air"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.category").value("PIT_UNDERCUT"));

        mvc.perform(delete("/api/v1/strategies/" + id)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk());
    }

    @Test
    void graphqlBatchMappingHydratesSessionDriversAndSimulatesStrategy() throws Exception {
        String gqlRes = mvc.perform(post("/graphql")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"query":"{ sessions { sessionKey circuitShortName drivers { nameAcronym teamColour } } savedStrategies { id title } }"}
                                """))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();

        JsonNode data = mapper.readTree(gqlRes).get("data");
        assertThat(data.get("sessions").get(0).get("drivers").get(0).get("nameAcronym").asText()).isEqualTo("VER");

        mvc.perform(post("/api/v1/strategy/simulate")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"session_key":9472,"driver_number":1,"total_laps":57,"base_lap_sec":95.2,"pit_loss_sec":22.8,"fuel_burn_gain_per_lap":0.055,"stints":[{"compound":"SOFT","laps":17},{"compound":"HARD","laps":40}]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total_race_time_formatted").value("1:30:31.420"));
    }

    @Test
    void aiRaceEngineerForwardsByokHeaderAndRejectsInvalidMode() throws Exception {
        mvc.perform(post("/api/v1/ai/race-engineer")
                        .header("X-OpenRouter-Key", "sk-or-test-123")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"mode":"strategy","session_key":9472,"driver_a":1,"driver_b":16,"lap_number":5,"question":"When should we box?"}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.radio_call").value("BOX, BOX! UNDERSHIFT WINDOW"))
                .andExpect(jsonPath("$.key_metrics[0]").value("Undercut +6.78s"))
                .andExpect(jsonPath("$.fallback_reason").value("key_missing"));

        verify(engineClient).adviseRaceEngineer(any(), eq("sk-or-test-123"));

        mvc.perform(post("/api/v1/ai/race-engineer")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"mode":"hack_pitwall","session_key":9472,"driver_a":1,"driver_b":16,"lap_number":5}
                                """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").value("VALIDATION_ERROR"));
    }
}
