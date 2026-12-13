from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class TrackPoint(BaseModel):
    dist_norm: float
    x: float
    y: float
    speed_kmh: float
    brake_pct: float


class TrackGeometry(BaseModel):
    session_key: int
    circuit_short_name: str
    track_length_m: int
    points: list[TrackPoint]


class SessionSummary(BaseModel):
    session_key: int
    meeting_key: int
    year: int
    country_name: str
    location: str
    circuit_short_name: str
    session_name: str
    date_start: str
    total_laps: int
    track_length_m: int
    winner_acronym: str | None = None
    driver_count: int


class DriverInfo(BaseModel):
    driver_number: int
    broadcast_name: str
    full_name: str
    name_acronym: str
    team_name: str
    team_colour: str
    country_code: str | None = None
    headshot_url: str | None = None


class TimingRow(BaseModel):
    position: int
    driver_number: int
    name_acronym: str
    full_name: str
    team_name: str
    team_colour: str
    lap_number: int
    last_lap_sec: float | None = None
    best_lap_sec: float | None = None
    gap_to_leader_sec: float
    interval_sec: float
    sector_1_sec: float | None = None
    sector_2_sec: float | None = None
    sector_3_sec: float | None = None
    s1_status: Literal["purple", "green", "yellow", "none"] = "none"
    s2_status: Literal["purple", "green", "yellow", "none"] = "none"
    s3_status: Literal["purple", "green", "yellow", "none"] = "none"
    compound: str = "UNKNOWN"
    tyre_age: int = 0
    pit_stops: int = 0
    top_speed_kmh: int | None = None
    retired: bool = False


class CarTrackPosition(BaseModel):
    driver_number: int
    name_acronym: str
    team_colour: str
    position: int
    x: float
    y: float
    progress_norm: float
    in_pit: bool = False


class RaceControlEvent(BaseModel):
    date: str
    lap_number: int | None = None
    category: str | None = None
    flag: str | None = None
    scope: str | None = None
    driver_number: int | None = None
    message: str


class WeatherPoint(BaseModel):
    date: str
    air_temperature: float
    track_temperature: float
    humidity: float
    wind_speed: float
    rainfall: int


class TimingSnapshotResponse(BaseModel):
    session_key: int
    circuit_short_name: str
    lap_number: int
    total_laps: int
    track_status: Literal["GREEN", "YELLOW", "VSC", "SC", "RED", "CHEQUERED"]
    status_label: str
    leader_elapsed_sec: float
    compute_ms: float
    timing_rows: list[TimingRow]
    car_positions: list[CarTrackPosition]
    recent_events: list[RaceControlEvent]
    weather: WeatherPoint | None = None


class TelemetryTracePoint(BaseModel):
    distance_m: float
    speed_a: float
    speed_b: float
    throttle_a: float
    throttle_b: float
    brake_a: float
    brake_b: float
    gear_a: int
    gear_b: int
    rpm_a: int
    rpm_b: int
    drs_a: int
    drs_b: int
    delta_sec: float


class BrakingZoneSummary(BaseModel):
    zone_index: int
    distance_m: int
    entry_speed_a: int
    entry_speed_b: int
    min_speed_a: int
    min_speed_b: int
    apex_delta_kmh: int


class TelemetryOverlayResponse(BaseModel):
    session_key: int
    lap_number: int
    driver_a: DriverInfo
    driver_b: DriverInfo
    lap_time_a: float | None = None
    lap_time_b: float | None = None
    track_length_m: int
    source: Literal["local_parquet", "openf1_live", "redis_cache", "timing_only"]
    compute_ms: float
    samples: list[TelemetryTracePoint]
    braking_zones: list[BrakingZoneSummary]


class StintBar(BaseModel):
    driver_number: int
    name_acronym: str
    team_name: str
    team_colour: str
    stint_number: int
    compound: str
    lap_start: int
    lap_end: int
    tyre_age_at_start: int


class StintsResponse(BaseModel):
    session_key: int
    total_laps: int
    stints: list[StintBar]
    pit_stops: list[dict[str, float | int | str | None]]


class PlannedStint(BaseModel):
    compound: Literal["SOFT", "MEDIUM", "HARD", "INTERMEDIATE"]
    laps: int = Field(ge=3, le=78)


class StrategySimulationRequest(BaseModel):
    session_key: int = 9472
    driver_number: int = 1
    total_laps: int = Field(default=57, ge=15, le=80)
    base_lap_sec: float = Field(default=95.2, ge=60.0, le=135.0)
    pit_loss_sec: float = Field(default=22.8, ge=14.0, le=35.0)
    fuel_burn_gain_per_lap: float = Field(default=0.055, ge=0.0, le=0.15)
    stints: list[PlannedStint] = Field(min_length=1, max_length=4)


class SimulatedLapPoint(BaseModel):
    lap: int
    compound: str
    tyre_age: int
    predicted_lap_sec: float
    cumulative_sec: float
    pit_in: bool = False


class StrategySimulationResponse(BaseModel):
    session_key: int
    driver_number: int
    total_race_time_sec: float
    total_race_time_formatted: str
    pit_stops: int
    avg_lap_sec: float
    baseline_one_stop_sec: float
    undercut_delta_sec: float
    recommended_pit_window: str
    laps: list[SimulatedLapPoint]


class SessionSyncRequest(BaseModel):
    session_key: int = Field(ge=1000, le=999999)


class SessionSyncResponse(BaseModel):
    session_key: int
    status: str
    drivers: int
    laps: int
    stints: int
    duration_ms: float


class RaceEngineerRequest(BaseModel):
    mode: Literal["telemetry", "strategy", "stewards"] = "telemetry"
    session_key: int = 9472
    driver_a: int = 1
    driver_b: int = 16
    lap_number: int = Field(default=5, ge=1, le=90)
    question: str | None = Field(default=None, max_length=400)
    stints: list[PlannedStint] | None = None
    total_laps: int | None = Field(default=None, ge=15, le=80)
    base_lap_sec: float | None = Field(default=None, ge=60, le=135)
    pit_loss_sec: float | None = Field(default=None, ge=14, le=35)
    byok_api_key: str | None = None
    byok_model: str | None = None


class RaceEngineerResponse(BaseModel):
    mode: str
    radio_call: str
    headline: str
    analysis: str
    key_metrics: list[str]
    action_cue: str
    source: str
    compute_ms: float
    fallback_reason: Literal["key_missing", "quota_exhausted", "key_rejected", "provider_unavailable"] | None = None
