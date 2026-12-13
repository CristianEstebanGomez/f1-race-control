package io.f1racecontrol.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.OffsetDateTime;
import java.util.List;

public final class ApiDtos {

    private ApiDtos() {}

    public record DemoTokenResponse(String token, String username, String role, long expiresInSeconds) {}

    public record PlannedStintRequest(
            @NotBlank @Pattern(regexp = "^(SOFT|MEDIUM|HARD|INTERMEDIATE)$") String compound,
            @Min(3) @Max(78) int laps
    ) {}

    public record StrategySimulationInput(
            @Min(1000) @JsonProperty("session_key") int sessionKey,
            @Min(1) @Max(99) @JsonProperty("driver_number") int driverNumber,
            @Min(15) @Max(80) @JsonProperty("total_laps") int totalLaps,
            @JsonProperty("base_lap_sec") double baseLapSec,
            @JsonProperty("pit_loss_sec") double pitLossSec,
            @JsonProperty("fuel_burn_gain_per_lap") double fuelBurnGainPerLap,
            @NotEmpty @Size(max = 4) @Valid List<PlannedStintRequest> stints
    ) {}

    public record SaveStrategyRequest(
            @Min(1000) int sessionKey,
            @Min(1) @Max(99) int driverNumber,
            @NotBlank @Size(max = 140) String title,
            @NotBlank String stintPlanJson,
            double totalRaceTimeSec,
            double undercutDeltaSec,
            @Size(max = 800) String notes
    ) {}

    public record SavedStrategyView(
            Long id,
            String ownerUsername,
            int sessionKey,
            int driverNumber,
            String title,
            String stintPlanJson,
            double totalRaceTimeSec,
            double undercutDeltaSec,
            String notes,
            OffsetDateTime createdAt
    ) {}

    public record CreateStewardNoteRequest(
            @Min(1000) int sessionKey,
            @Min(1) @Max(90) int lapNumber,
            @NotBlank @Size(max = 40) String category,
            @NotBlank @Size(max = 280) String summary
    ) {}

    public record StewardNoteView(
            Long id,
            String authorUsername,
            int sessionKey,
            int lapNumber,
            String category,
            String summary,
            OffsetDateTime createdAt
    ) {}

    public record SyncAuditView(
            Long id,
            int sessionKey,
            String status,
            int drivers,
            int laps,
            int stints,
            double durationMs,
            OffsetDateTime syncedAt
    ) {}

    public record RaceEngineerInput(
            @NotBlank @Pattern(regexp = "^(telemetry|strategy|stewards)$") String mode,
            @Min(1000) @JsonProperty("session_key") int sessionKey,
            @Min(1) @Max(99) @JsonProperty("driver_a") int driverA,
            @Min(1) @Max(99) @JsonProperty("driver_b") int driverB,
            @Min(1) @Max(90) @JsonProperty("lap_number") int lapNumber,
            @Size(max = 400) String question,
            @Size(max = 4) @Valid List<PlannedStintRequest> stints,
            @Min(15) @Max(80) @JsonProperty("total_laps") Integer totalLaps,
            @Min(60) @Max(135) @JsonProperty("base_lap_sec") Double baseLapSec,
            @Min(14) @Max(35) @JsonProperty("pit_loss_sec") Double pitLossSec,
            @Size(max = 120) @JsonProperty("byok_model") String byokModel
    ) {}
}
