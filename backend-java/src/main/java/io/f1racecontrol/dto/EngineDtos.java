package io.f1racecontrol.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Map;

public final class EngineDtos {

    private EngineDtos() {}

    public record TrackPoint(
            @JsonProperty("dist_norm") double distNorm,
            double x,
            double y,
            @JsonProperty("speed_kmh") double speedKmh,
            @JsonProperty("brake_pct") double brakePct
    ) {}

    public record TrackGeometry(
            @JsonProperty("session_key") int sessionKey,
            @JsonProperty("circuit_short_name") String circuitShortName,
            @JsonProperty("track_length_m") int trackLengthM,
            List<TrackPoint> points
    ) {}

    public record SessionSummary(
            @JsonProperty("session_key") int sessionKey,
            @JsonProperty("meeting_key") int meetingKey,
            int year,
            @JsonProperty("country_name") String countryName,
            String location,
            @JsonProperty("circuit_short_name") String circuitShortName,
            @JsonProperty("session_name") String sessionName,
            @JsonProperty("date_start") String dateStart,
            @JsonProperty("total_laps") int totalLaps,
            @JsonProperty("track_length_m") int trackLengthM,
            @JsonProperty("winner_acronym") String winnerAcronym,
            @JsonProperty("driver_count") int driverCount
    ) {}

    public record DriverInfo(
            @JsonProperty("driver_number") int driverNumber,
            @JsonProperty("broadcast_name") String broadcastName,
            @JsonProperty("full_name") String fullName,
            @JsonProperty("name_acronym") String nameAcronym,
            @JsonProperty("team_name") String teamName,
            @JsonProperty("team_colour") String teamColour,
            @JsonProperty("country_code") String countryCode,
            @JsonProperty("headshot_url") String headshotUrl
    ) {}

    public record TimingRow(
            int position,
            @JsonProperty("driver_number") int driverNumber,
            @JsonProperty("name_acronym") String nameAcronym,
            @JsonProperty("full_name") String fullName,
            @JsonProperty("team_name") String teamName,
            @JsonProperty("team_colour") String teamColour,
            @JsonProperty("lap_number") int lapNumber,
            @JsonProperty("last_lap_sec") Double lastLapSec,
            @JsonProperty("best_lap_sec") Double bestLapSec,
            @JsonProperty("gap_to_leader_sec") double gapToLeaderSec,
            @JsonProperty("interval_sec") double intervalSec,
            @JsonProperty("sector_1_sec") Double sector1Sec,
            @JsonProperty("sector_2_sec") Double sector2Sec,
            @JsonProperty("sector_3_sec") Double sector3Sec,
            @JsonProperty("s1_status") String s1Status,
            @JsonProperty("s2_status") String s2Status,
            @JsonProperty("s3_status") String s3Status,
            String compound,
            @JsonProperty("tyre_age") int tyreAge,
            @JsonProperty("pit_stops") int pitStops,
            @JsonProperty("top_speed_kmh") Integer topSpeedKmh,
            boolean retired
    ) {}

    public record CarTrackPosition(
            @JsonProperty("driver_number") int driverNumber,
            @JsonProperty("name_acronym") String nameAcronym,
            @JsonProperty("team_colour") String teamColour,
            int position,
            double x,
            double y,
            @JsonProperty("progress_norm") double progressNorm,
            @JsonProperty("in_pit") boolean inPit
    ) {}

    public record RaceControlEvent(
            String date,
            @JsonProperty("lap_number") Integer lapNumber,
            String category,
            String flag,
            String scope,
            @JsonProperty("driver_number") Integer driverNumber,
            String message
    ) {}

    public record WeatherPoint(
            String date,
            @JsonProperty("air_temperature") double airTemperature,
            @JsonProperty("track_temperature") double trackTemperature,
            double humidity,
            @JsonProperty("wind_speed") double windSpeed,
            int rainfall
    ) {}

    public record TimingSnapshotResponse(
            @JsonProperty("session_key") int sessionKey,
            @JsonProperty("circuit_short_name") String circuitShortName,
            @JsonProperty("lap_number") int lapNumber,
            @JsonProperty("total_laps") int totalLaps,
            @JsonProperty("track_status") String trackStatus,
            @JsonProperty("status_label") String statusLabel,
            @JsonProperty("leader_elapsed_sec") double leaderElapsedSec,
            @JsonProperty("compute_ms") double computeMs,
            @JsonProperty("timing_rows") List<TimingRow> timingRows,
            @JsonProperty("car_positions") List<CarTrackPosition> carPositions,
            @JsonProperty("recent_events") List<RaceControlEvent> recentEvents,
            WeatherPoint weather
    ) {}

    public record TelemetryTracePoint(
            @JsonProperty("distance_m") double distanceM,
            @JsonProperty("speed_a") double speedA,
            @JsonProperty("speed_b") double speedB,
            @JsonProperty("throttle_a") double throttleA,
            @JsonProperty("throttle_b") double throttleB,
            @JsonProperty("brake_a") double brakeA,
            @JsonProperty("brake_b") double brakeB,
            @JsonProperty("gear_a") int gearA,
            @JsonProperty("gear_b") int gearB,
            @JsonProperty("rpm_a") int rpmA,
            @JsonProperty("rpm_b") int rpmB,
            @JsonProperty("drs_a") int drsA,
            @JsonProperty("drs_b") int drsB,
            @JsonProperty("delta_sec") double deltaSec
    ) {}

    public record BrakingZoneSummary(
            @JsonProperty("zone_index") int zoneIndex,
            @JsonProperty("distance_m") int distanceM,
            @JsonProperty("entry_speed_a") int entrySpeedA,
            @JsonProperty("entry_speed_b") int entrySpeedB,
            @JsonProperty("min_speed_a") int minSpeedA,
            @JsonProperty("min_speed_b") int minSpeedB,
            @JsonProperty("apex_delta_kmh") int apexDeltaKmh
    ) {}

    public record TelemetryOverlayResponse(
            @JsonProperty("session_key") int sessionKey,
            @JsonProperty("lap_number") int lapNumber,
            @JsonProperty("driver_a") DriverInfo driverA,
            @JsonProperty("driver_b") DriverInfo driverB,
            @JsonProperty("lap_time_a") Double lapTimeA,
            @JsonProperty("lap_time_b") Double lapTimeB,
            @JsonProperty("track_length_m") int trackLengthM,
            String source,
            @JsonProperty("compute_ms") double computeMs,
            List<TelemetryTracePoint> samples,
            @JsonProperty("braking_zones") List<BrakingZoneSummary> brakingZones
    ) {}

    public record StintBar(
            @JsonProperty("driver_number") int driverNumber,
            @JsonProperty("name_acronym") String nameAcronym,
            @JsonProperty("team_name") String teamName,
            @JsonProperty("team_colour") String teamColour,
            @JsonProperty("stint_number") int stintNumber,
            String compound,
            @JsonProperty("lap_start") int lapStart,
            @JsonProperty("lap_end") int lapEnd,
            @JsonProperty("tyre_age_at_start") int tyreAgeAtStart
    ) {}

    public record StintsResponse(
            @JsonProperty("session_key") int sessionKey,
            @JsonProperty("total_laps") int totalLaps,
            List<StintBar> stints,
            @JsonProperty("pit_stops") List<Map<String, Object>> pitStops
    ) {}

    public record SimulatedLapPoint(
            int lap,
            String compound,
            @JsonProperty("tyre_age") int tyreAge,
            @JsonProperty("predicted_lap_sec") double predictedLapSec,
            @JsonProperty("cumulative_sec") double cumulativeSec,
            @JsonProperty("pit_in") boolean pitIn
    ) {}

    public record StrategySimulationResponse(
            @JsonProperty("session_key") int sessionKey,
            @JsonProperty("driver_number") int driverNumber,
            @JsonProperty("total_race_time_sec") double totalRaceTimeSec,
            @JsonProperty("total_race_time_formatted") String totalRaceTimeFormatted,
            @JsonProperty("pit_stops") int pitStops,
            @JsonProperty("avg_lap_sec") double avgLapSec,
            @JsonProperty("baseline_one_stop_sec") double baselineOneStopSec,
            @JsonProperty("undercut_delta_sec") double undercutDeltaSec,
            @JsonProperty("recommended_pit_window") String recommendedPitWindow,
            List<SimulatedLapPoint> laps
    ) {}

    public record SessionSyncResponse(
            @JsonProperty("session_key") int sessionKey,
            String status,
            int drivers,
            int laps,
            int stints,
            @JsonProperty("duration_ms") double durationMs
    ) {}

    public record RaceEngineerResponse(
            String mode,
            @JsonProperty("radio_call") String radioCall,
            String headline,
            String analysis,
            @JsonProperty("key_metrics") List<String> keyMetrics,
            @JsonProperty("action_cue") String actionCue,
            String source,
            @JsonProperty("compute_ms") double computeMs,
            @JsonProperty("fallback_reason") String fallbackReason
    ) {}
}
