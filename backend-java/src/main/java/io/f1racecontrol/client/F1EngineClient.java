package io.f1racecontrol.client;

import io.f1racecontrol.config.AppProperties;
import io.f1racecontrol.dto.ApiDtos.StrategySimulationInput;
import io.f1racecontrol.dto.EngineDtos.DriverInfo;
import io.f1racecontrol.dto.EngineDtos.RaceControlEvent;
import io.f1racecontrol.dto.EngineDtos.RaceEngineerResponse;
import io.f1racecontrol.dto.EngineDtos.SessionSummary;
import io.f1racecontrol.dto.EngineDtos.SessionSyncResponse;
import io.f1racecontrol.dto.EngineDtos.StintsResponse;
import io.f1racecontrol.dto.EngineDtos.StrategySimulationResponse;
import io.f1racecontrol.dto.EngineDtos.TelemetryOverlayResponse;
import io.f1racecontrol.dto.EngineDtos.TimingSnapshotResponse;
import io.f1racecontrol.dto.EngineDtos.TrackGeometry;
import io.f1racecontrol.dto.EngineDtos.WeatherPoint;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class F1EngineClient {

    private final RestClient restClient;

    public F1EngineClient(AppProperties properties, RestClient.Builder builder) {
        HttpClient http1Client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .connectTimeout(Duration.ofSeconds(5))
                .build();
        this.restClient = builder
                .baseUrl(properties.engineUrl())
                .requestFactory(new JdkClientHttpRequestFactory(http1Client))
                .build();
    }

    @CircuitBreaker(name = "f1Engine")
    public List<SessionSummary> listSessions() {
        return restClient.get()
                .uri("/sessions")
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    @CircuitBreaker(name = "f1Engine")
    public List<DriverInfo> getDrivers(int sessionKey) {
        return restClient.get()
                .uri("/sessions/{key}/drivers", sessionKey)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    @CircuitBreaker(name = "f1Engine")
    public TrackGeometry getTrack(int sessionKey) {
        return restClient.get()
                .uri("/sessions/{key}/track", sessionKey)
                .retrieve()
                .body(TrackGeometry.class);
    }

    @CircuitBreaker(name = "f1Engine")
    public TimingSnapshotResponse getTiming(int sessionKey, int lap) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder.path("/sessions/{key}/timing")
                        .queryParam("lap", lap)
                        .build(sessionKey))
                .retrieve()
                .body(TimingSnapshotResponse.class);
    }

    @CircuitBreaker(name = "f1Engine")
    public TelemetryOverlayResponse getTelemetry(int sessionKey, int driverA, int driverB, int lap) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder.path("/sessions/{key}/telemetry")
                        .queryParam("driver_a", driverA)
                        .queryParam("driver_b", driverB)
                        .queryParam("lap", lap)
                        .build(sessionKey))
                .retrieve()
                .body(TelemetryOverlayResponse.class);
    }

    @CircuitBreaker(name = "f1Engine")
    public StintsResponse getStints(int sessionKey) {
        return restClient.get()
                .uri("/sessions/{key}/stints", sessionKey)
                .retrieve()
                .body(StintsResponse.class);
    }

    @CircuitBreaker(name = "f1Engine")
    public List<RaceControlEvent> getRaceControl(int sessionKey) {
        return restClient.get()
                .uri("/sessions/{key}/race-control", sessionKey)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    @CircuitBreaker(name = "f1Engine")
    public List<WeatherPoint> getWeather(int sessionKey) {
        return restClient.get()
                .uri("/sessions/{key}/weather", sessionKey)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    @CircuitBreaker(name = "f1Engine")
    public StrategySimulationResponse simulateStrategy(StrategySimulationInput input) {
        return restClient.post()
                .uri("/strategy/simulate")
                .contentType(MediaType.APPLICATION_JSON)
                .body(input)
                .retrieve()
                .body(StrategySimulationResponse.class);
    }

    @CircuitBreaker(name = "f1Engine")
    public byte[] exportTimingCsv(int sessionKey, int lap) {
        return restClient.get()
                .uri(uriBuilder -> uriBuilder.path("/export/timing.csv")
                        .queryParam("session_key", sessionKey)
                        .queryParam("lap", lap)
                        .build())
                .retrieve()
                .body(byte[].class);
    }

    @CircuitBreaker(name = "f1Engine")
    public SessionSyncResponse syncSession(int sessionKey) {
        return restClient.post()
                .uri("/ingest/session")
                .contentType(MediaType.APPLICATION_JSON)
                .body(Map.of("session_key", sessionKey))
                .retrieve()
                .body(SessionSyncResponse.class);
    }

    @CircuitBreaker(name = "f1Engine")
    public RaceEngineerResponse adviseRaceEngineer(Object input, String openRouterKey) {
        var req = restClient.post()
                .uri("/ai/race-engineer")
                .contentType(MediaType.APPLICATION_JSON)
                .body(input);
        if (openRouterKey != null && !openRouterKey.isBlank()) {
            req = req.header("X-OpenRouter-Key", openRouterKey.trim());
        }
        return req.retrieve().body(RaceEngineerResponse.class);
    }
}
