export interface TrackPoint {
  dist_norm: number;
  x: number;
  y: number;
  speed_kmh: number;
  brake_pct: number;
}

export interface TrackGeometry {
  session_key: number;
  circuit_short_name: string;
  track_length_m: number;
  points: TrackPoint[];
}

export interface SessionSummary {
  session_key: number;
  meeting_key: number;
  year: number;
  country_name: string;
  location: string;
  circuit_short_name: string;
  session_name: string;
  date_start: string;
  total_laps: number;
  track_length_m: number;
  winner_acronym: string | null;
  driver_count: number;
}

export interface DriverInfo {
  driver_number: number;
  broadcast_name: string;
  full_name: string;
  name_acronym: string;
  team_name: string;
  team_colour: string;
  country_code?: string | null;
  headshot_url?: string | null;
}

export type SectorStatus = 'purple' | 'green' | 'yellow' | 'none';

export interface TimingRow {
  position: number;
  driver_number: number;
  name_acronym: string;
  full_name: string;
  team_name: string;
  team_colour: string;
  lap_number: number;
  last_lap_sec: number | null;
  best_lap_sec: number | null;
  gap_to_leader_sec: number;
  interval_sec: number;
  sector_1_sec: number | null;
  sector_2_sec: number | null;
  sector_3_sec: number | null;
  s1_status: SectorStatus;
  s2_status: SectorStatus;
  s3_status: SectorStatus;
  compound: string;
  tyre_age: number;
  pit_stops: number;
  top_speed_kmh: number | null;
  retired: boolean;
}

export interface CarTrackPosition {
  driver_number: number;
  name_acronym: string;
  team_colour: string;
  position: number;
  x: number;
  y: number;
  progress_norm: number;
  in_pit: boolean;
}

export interface RaceControlEvent {
  date: string;
  lap_number: number | null;
  category: string | null;
  flag: string | null;
  scope: string | null;
  driver_number: number | null;
  message: string;
}

export interface WeatherPoint {
  date: string;
  air_temperature: number;
  track_temperature: number;
  humidity: number;
  wind_speed: number;
  rainfall: number;
}

export interface TimingSnapshotResponse {
  session_key: number;
  circuit_short_name: string;
  lap_number: number;
  total_laps: number;
  track_status: 'GREEN' | 'YELLOW' | 'VSC' | 'SC' | 'RED' | 'CHEQUERED';
  status_label: string;
  leader_elapsed_sec: number;
  compute_ms: number;
  timing_rows: TimingRow[];
  car_positions: CarTrackPosition[];
  recent_events: RaceControlEvent[];
  weather: WeatherPoint | null;
}

export interface TelemetryTracePoint {
  distance_m: number;
  speed_a: number;
  speed_b: number;
  throttle_a: number;
  throttle_b: number;
  brake_a: number;
  brake_b: number;
  gear_a: number;
  gear_b: number;
  rpm_a: number;
  rpm_b: number;
  drs_a: number;
  drs_b: number;
  delta_sec: number;
}

export interface BrakingZoneSummary {
  zone_index: number;
  distance_m: number;
  entry_speed_a: number;
  entry_speed_b: number;
  min_speed_a: number;
  min_speed_b: number;
  apex_delta_kmh: number;
}

export interface TelemetryOverlayResponse {
  session_key: number;
  lap_number: number;
  driver_a: DriverInfo;
  driver_b: DriverInfo;
  lap_time_a: number | null;
  lap_time_b: number | null;
  track_length_m: number;
  source: string;
  compute_ms: number;
  samples: TelemetryTracePoint[];
  braking_zones: BrakingZoneSummary[];
}

export interface StintBar {
  driver_number: number;
  name_acronym: string;
  team_name: string;
  team_colour: string;
  stint_number: number;
  compound: string;
  lap_start: number;
  lap_end: number;
  tyre_age_at_start: number;
}

export interface StintsResponse {
  session_key: number;
  total_laps: number;
  stints: StintBar[];
  pit_stops: Array<Record<string, unknown>>;
}

export interface PlannedStintInput {
  compound: 'SOFT' | 'MEDIUM' | 'HARD' | 'INTERMEDIATE';
  laps: number;
}

export interface StrategySimulationInput {
  session_key: number;
  driver_number: number;
  total_laps: number;
  base_lap_sec: number;
  pit_loss_sec: number;
  fuel_burn_gain_per_lap: number;
  stints: PlannedStintInput[];
}

export interface SimulatedLapPoint {
  lap: number;
  compound: string;
  tyre_age: number;
  predicted_lap_sec: number;
  cumulative_sec: number;
  pit_in: boolean;
}

export interface StrategySimulationResponse {
  session_key: number;
  driver_number: number;
  total_race_time_sec: number;
  total_race_time_formatted: string;
  pit_stops: number;
  avg_lap_sec: number;
  baseline_one_stop_sec: number;
  undercut_delta_sec: number;
  recommended_pit_window: string;
  laps: SimulatedLapPoint[];
}

export interface SavedStrategyView {
  id: number;
  ownerUsername: string;
  sessionKey: number;
  driverNumber: number;
  title: string;
  stintPlanJson: string;
  totalRaceTimeSec: number;
  undercutDeltaSec: number;
  notes: string | null;
  createdAt: string;
}

export interface StewardNoteView {
  id: number;
  authorUsername: string;
  sessionKey: number;
  lapNumber: number;
  category: string;
  summary: string;
  createdAt: string;
}

export interface SessionSyncResponse {
  session_key: number;
  status: string;
  drivers: number;
  laps: number;
  stints: number;
  duration_ms: number;
}

export interface DemoTokenResponse {
  token: string;
  username: string;
  role: string;
  expiresInSeconds: number;
}

export interface RaceEngineerInput {
  mode: 'telemetry' | 'strategy' | 'stewards';
  session_key: number;
  driver_a: number;
  driver_b: number;
  lap_number: number;
  question?: string;
  stints?: PlannedStintInput[];
  total_laps?: number;
  base_lap_sec?: number;
  pit_loss_sec?: number;
  byok_model?: string;
}

export interface RaceEngineerResponse {
  mode: string;
  radio_call: string;
  headline: string;
  analysis: string;
  key_metrics: string[];
  action_cue: string;
  source: string;
  compute_ms: number;
  fallback_reason?: 'key_missing' | 'quota_exhausted' | 'key_rejected' | 'provider_unavailable' | null;
}
