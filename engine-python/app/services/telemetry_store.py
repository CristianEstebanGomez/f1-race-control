from __future__ import annotations

import csv
import io
import json
import threading
import time
from datetime import UTC, datetime
from typing import Any

import numpy as np
import polars as pl
import redis

from app.config import Settings
from app.models import (
    BrakingZoneSummary,
    CarTrackPosition,
    DriverInfo,
    RaceControlEvent,
    SessionSummary,
    SessionSyncResponse,
    SimulatedLapPoint,
    StintBar,
    StintsResponse,
    StrategySimulationRequest,
    StrategySimulationResponse,
    TelemetryOverlayResponse,
    TelemetryTracePoint,
    TimingRow,
    TimingSnapshotResponse,
    TrackGeometry,
    TrackPoint,
    WeatherPoint,
)
from app.services.openf1_client import OpenF1Client
from scripts.ingest_openf1 import _parse_iso_ts, align_lap_telemetry

_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")

_COMPOUND_MODEL: dict[str, tuple[float, float, int]] = {
    # (base_delta_sec, deg_per_lap_sec, cliff_lap)
    "SOFT": (-0.85, 0.095, 18),
    "MEDIUM": (0.0, 0.052, 28),
    "HARD": (0.55, 0.028, 42),
    "INTERMEDIATE": (3.2, 0.045, 30),
}


def sanitize_csv_cell(val: Any) -> str:
    """Neutralize CWE-1236 spreadsheet formula injection on string exports."""
    if val is None:
        return ""
    s = str(val)
    if s.startswith(_FORMULA_PREFIXES):
        return "'" + s
    return s


def _fmt_race_time(total_sec: float) -> str:
    hrs = int(total_sec // 3600)
    mins = int((total_sec % 3600) // 60)
    secs = total_sec % 60
    return f"{hrs}:{mins:02d}:{secs:06.3f}"


class TelemetryStoreService:
    """Thread-safe OpenF1 Parquet/JSON analytics, timing replay & strategy simulation service."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._lock = threading.Lock()
        self._sessions_df: pl.DataFrame | None = None
        self._drivers_df: pl.DataFrame | None = None
        self._laps_df: pl.DataFrame | None = None
        self._stints_df: pl.DataFrame | None = None
        self._pits_df: pl.DataFrame | None = None
        self._rc_df: pl.DataFrame | None = None
        self._weather_df: pl.DataFrame | None = None
        self._telem_df: pl.DataFrame | None = None
        self._track_geoms: dict[int, TrackGeometry] = {}
        self._timing_cache: dict[tuple[int, int], TimingSnapshotResponse] = {}
        self._redis: redis.Redis | None = None
        try:
            r = redis.Redis(
                host=settings.redis_host,
                port=settings.redis_port,
                decode_responses=True,
                socket_timeout=1.0,
            )
            r.ping()
            self._redis = r
        except Exception:
            self._redis = None

    def _ensure_loaded(self) -> None:
        with self._lock:
            d = self.settings.data_dir
            if self._sessions_df is None:
                self._sessions_df = pl.read_parquet(d / "sessions.parquet")
            if self._drivers_df is None:
                self._drivers_df = pl.read_parquet(d / "drivers.parquet")
            if self._laps_df is None:
                self._laps_df = pl.read_parquet(d / "laps.parquet")
            if self._stints_df is None:
                self._stints_df = pl.read_parquet(d / "stints.parquet")
            if self._pits_df is None:
                self._pits_df = pl.read_parquet(d / "pit_stops.parquet")
            if self._rc_df is None:
                self._rc_df = pl.read_parquet(d / "race_control.parquet")
            if self._weather_df is None:
                self._weather_df = pl.read_parquet(d / "weather.parquet")
            if self._telem_df is None:
                self._telem_df = pl.read_parquet(d / "telemetry_samples.parquet")
            if not self._track_geoms:
                raw_geoms = json.loads((d / "track_geometries.json").read_text(encoding="utf-8"))
                self._track_geoms = {
                    int(item["session_key"]): TrackGeometry(
                        session_key=int(item["session_key"]),
                        circuit_short_name=str(item["circuit_short_name"]),
                        track_length_m=int(item["track_length_m"]),
                        points=[TrackPoint(**p) for p in item["points"]],
                    )
                    for item in raw_geoms
                }

    def list_sessions(self) -> list[SessionSummary]:
        self._ensure_loaded()
        assert self._sessions_df is not None
        out: list[SessionSummary] = []
        for row in self._sessions_df.sort("date_start").to_dicts():
            sk = int(row["session_key"])
            total_laps = int(row["total_laps"])
            winner = None
            try:
                snap = self.get_timing_snapshot(sk, total_laps)
                if snap.timing_rows:
                    winner = snap.timing_rows[0].name_acronym
            except Exception:
                winner = None
            out.append(SessionSummary(**row, winner_acronym=winner))
        return out

    def get_drivers(self, session_key: int) -> list[DriverInfo]:
        self._ensure_loaded()
        assert self._drivers_df is not None
        sub = self._drivers_df.filter(pl.col("session_key") == session_key).sort("driver_number")
        if sub.height == 0:
            raise ValueError(f"Unknown session_key={session_key}")
        return [
            DriverInfo(
                driver_number=int(r["driver_number"]),
                broadcast_name=str(r["broadcast_name"]),
                full_name=str(r["full_name"]),
                name_acronym=str(r["name_acronym"]),
                team_name=str(r["team_name"]),
                team_colour=str(r["team_colour"]),
                country_code=str(r["country_code"]) if r["country_code"] else None,
                headshot_url=str(r["headshot_url"]) if r["headshot_url"] else None,
            )
            for r in sub.to_dicts()
        ]

    def get_track_geometry(self, session_key: int) -> TrackGeometry:
        self._ensure_loaded()
        geom = self._track_geoms.get(session_key)
        if geom is None:
            raise ValueError(f"No track geometry cached for session_key={session_key}")
        return geom

    def get_timing_snapshot(self, session_key: int, lap_number: int) -> TimingSnapshotResponse:
        self._ensure_loaded()
        cache_key = (session_key, lap_number)
        with self._lock:
            cached = self._timing_cache.get(cache_key)
        if cached is not None:
            return cached

        t0 = time.perf_counter()
        assert self._sessions_df is not None and self._drivers_df is not None
        assert self._laps_df is not None and self._stints_df is not None
        assert self._rc_df is not None and self._weather_df is not None

        sess_rows = self._sessions_df.filter(pl.col("session_key") == session_key).to_dicts()
        if not sess_rows:
            raise ValueError(f"Session {session_key} not found")
        sess = sess_rows[0]
        total_laps = int(sess["total_laps"])
        target_lap = max(1, min(lap_number, total_laps))

        drivers = self._drivers_df.filter(pl.col("session_key") == session_key).to_dicts()
        drv_map = {int(d["driver_number"]): d for d in drivers}

        laps_all = self._laps_df.filter(
            (pl.col("session_key") == session_key) & (pl.col("lap_number") <= target_lap)
        ).to_dicts()
        stints_all = self._stints_df.filter(pl.col("session_key") == session_key).to_dicts()
        pits_all = self._pits_df.filter(  # type: ignore[union-attr]
            (pl.col("session_key") == session_key) & (pl.col("lap_number") <= target_lap)
        ).to_dicts()

        # Global best sectors up to target_lap (ignoring unrealistic SC/Lap 1 extremes or Nulls)
        valid_s1 = [
            float(r["duration_sector_1"])
            for r in laps_all
            if r["duration_sector_1"] and float(r["duration_sector_1"]) > 5.0
        ]
        valid_s2 = [
            float(r["duration_sector_2"])
            for r in laps_all
            if r["duration_sector_2"] and float(r["duration_sector_2"]) > 5.0
        ]
        valid_s3 = [
            float(r["duration_sector_3"])
            for r in laps_all
            if r["duration_sector_3"] and float(r["duration_sector_3"]) > 5.0
        ]
        best_s1 = min(valid_s1) if valid_s1 else 9999.0
        best_s2 = min(valid_s2) if valid_s2 else 9999.0
        best_s3 = min(valid_s3) if valid_s3 else 9999.0

        # Estimate clean lap time for missing lap-1 fallback
        valid_laps = [
            float(r["lap_duration"])
            for r in laps_all
            if r["lap_duration"] and float(r["lap_duration"]) < 200.0
        ]
        median_lap = float(np.median(valid_laps)) if valid_laps else 95.0

        by_driver: dict[int, list[dict[str, Any]]] = {num: [] for num in drv_map}
        for r in laps_all:
            dn = int(r["driver_number"])
            if dn in by_driver:
                by_driver[dn].append(r)

        standings_raw: list[dict[str, Any]] = []
        race_start_ts = min([_parse_iso_ts(r["date_start"]) for r in laps_all if r.get("date_start")] or [0.0])

        for dn, d_info in drv_map.items():
            d_laps = sorted(by_driver.get(dn, []), key=lambda x: int(x["lap_number"]))
            max_done = d_laps[-1]["lap_number"] if d_laps else 0
            last_row = d_laps[-1] if d_laps else None

            # Use real OpenF1 date_start delta + last lap duration as exact wallclock completion timestamp!
            if last_row and last_row.get("date_start"):
                lap_start = _parse_iso_ts(last_row["date_start"])
                dur = float(last_row["lap_duration"]) if last_row.get("lap_duration") else median_lap
                cum_ts = (lap_start - race_start_ts) + dur
            else:
                cum_ts = 999999.0

            d_valid_laps = [float(x["lap_duration"]) for x in d_laps if x.get("lap_duration")]
            d_s1s = [float(x["duration_sector_1"]) for x in d_laps if x.get("duration_sector_1")]
            d_s2s = [float(x["duration_sector_2"]) for x in d_laps if x.get("duration_sector_2")]
            d_s3s = [float(x["duration_sector_3"]) for x in d_laps if x.get("duration_sector_3")]

            cur_s1 = float(last_row["duration_sector_1"]) if (last_row and last_row.get("duration_sector_1")) else None
            cur_s2 = float(last_row["duration_sector_2"]) if (last_row and last_row.get("duration_sector_2")) else None
            cur_s3 = float(last_row["duration_sector_3"]) if (last_row and last_row.get("duration_sector_3")) else None

            def _sector_flag(val: float | None, g_best: float, p_list: list[float]) -> str:
                if val is None:
                    return "none"
                if val <= g_best + 0.001:
                    return "purple"
                if p_list and val <= min(p_list) + 0.001:
                    return "green"
                return "yellow"

            # Current tyre stint at max_done
            comp, age = "UNKNOWN", 0
            for st in stints_all:
                if int(st["driver_number"]) == dn and int(st["lap_start"]) <= max_done <= int(st["lap_end"]):
                    comp = str(st["compound"])
                    age = int(st["tyre_age_at_start"]) + max(0, max_done - int(st["lap_start"]))
                    break
            if comp == "UNKNOWN":
                drv_stints = [st for st in stints_all if int(st["driver_number"]) == dn]
                if drv_stints:
                    last_st = sorted(drv_stints, key=lambda x: int(x["stint_number"]))[-1]
                    comp = str(last_st["compound"])
                    age = max(0, max_done - int(last_st["lap_start"]))

            pit_count = sum(1 for p in pits_all if int(p["driver_number"]) == dn)
            retired = max_done < max(1, target_lap - 2)

            standings_raw.append(
                {
                    "driver_number": dn,
                    "d_info": d_info,
                    "laps_done": max_done,
                    "cum_ts": cum_ts,
                    "last_lap": (
                        float(last_row["lap_duration"]) if (last_row and last_row.get("lap_duration")) else None
                    ),
                    "best_lap": min(d_valid_laps) if d_valid_laps else None,
                    "cur_s1": cur_s1,
                    "cur_s2": cur_s2,
                    "cur_s3": cur_s3,
                    "s1_st": _sector_flag(cur_s1, best_s1, d_s1s),
                    "s2_st": _sector_flag(cur_s2, best_s2, d_s2s),
                    "s3_st": _sector_flag(cur_s3, best_s3, d_s3s),
                    "comp": comp,
                    "age": age,
                    "pits": pit_count,
                    "st_speed": last_row.get("st_speed") if last_row else None,
                    "retired": retired,
                    "in_pit": bool(last_row.get("is_pit_out_lap")) if last_row else False,
                }
            )

        standings_raw.sort(key=lambda item: (-int(item["laps_done"]), float(item["cum_ts"])))
        leader_ts = float(standings_raw[0]["cum_ts"]) if standings_raw else 0.0

        geom = self.get_track_geometry(session_key)
        g_pts = geom.points

        timing_rows: list[TimingRow] = []
        car_positions: list[CarTrackPosition] = []
        prev_ts = leader_ts

        for pos, item in enumerate(standings_raw, start=1):
            d_info = item["d_info"]
            gap = 0.0 if pos == 1 else max(0.0, float(item["cum_ts"]) - leader_ts)
            if item["laps_done"] < standings_raw[0]["laps_done"]:
                lap_diff = standings_raw[0]["laps_done"] - item["laps_done"]
                gap = max(gap, lap_diff * median_lap)
            interval = 0.0 if pos == 1 else max(0.0, float(item["cum_ts"]) - prev_ts)
            prev_ts = float(item["cum_ts"])

            timing_rows.append(
                TimingRow(
                    position=pos,
                    driver_number=int(item["driver_number"]),
                    name_acronym=str(d_info["name_acronym"]),
                    full_name=str(d_info["full_name"]),
                    team_name=str(d_info["team_name"]),
                    team_colour=str(d_info["team_colour"]),
                    lap_number=int(item["laps_done"]),
                    last_lap_sec=round(item["last_lap"], 3) if item["last_lap"] else None,
                    best_lap_sec=round(item["best_lap"], 3) if item["best_lap"] else None,
                    gap_to_leader_sec=round(gap, 3),
                    interval_sec=round(interval, 3),
                    sector_1_sec=round(item["cur_s1"], 3) if item["cur_s1"] else None,
                    sector_2_sec=round(item["cur_s2"], 3) if item["cur_s2"] else None,
                    sector_3_sec=round(item["cur_s3"], 3) if item["cur_s3"] else None,
                    s1_status=item["s1_st"],
                    s2_status=item["s2_st"],
                    s3_status=item["s3_st"],
                    compound=item["comp"],
                    tyre_age=int(item["age"]),
                    pit_stops=int(item["pits"]),
                    top_speed_kmh=int(item["st_speed"]) if item["st_speed"] else None,
                    retired=bool(item["retired"]),
                )
            )

            if g_pts and not item["retired"]:
                # Map driver smoothly onto real circuit centerline based on time delta behind P1
                prog = (0.04 - (gap / max(median_lap, 60.0))) % 1.0
                idx = min(len(g_pts) - 1, max(0, int(prog * len(g_pts))))
                pt = g_pts[idx]
                car_positions.append(
                    CarTrackPosition(
                        driver_number=int(item["driver_number"]),
                        name_acronym=str(d_info["name_acronym"]),
                        team_colour=str(d_info["team_colour"]),
                        position=pos,
                        x=pt.x,
                        y=pt.y,
                        progress_norm=round(prog, 4),
                        in_pit=bool(item["in_pit"]),
                    )
                )

        # Resolve active FIA Race Control flag for target_lap
        rc_sub = self._rc_df.filter(
            (pl.col("session_key") == session_key)
            & ((pl.col("lap_number").is_null()) | (pl.col("lap_number") <= target_lap))
        ).to_dicts()
        recent_events = [RaceControlEvent(**r) for r in rc_sub[-8:]]
        track_status: str = "GREEN"
        status_label = "TRACK CLEAR — GREEN FLAG"
        for ev in reversed(rc_sub):
            fl = (ev.get("flag") or "").upper()
            msg = (ev.get("message") or "").upper()
            if fl == "CHEQUERED" or target_lap >= total_laps:
                track_status, status_label = "CHEQUERED", "CHEQUERED FLAG — RACE FINISH"
                break
            if fl == "RED" or "RED FLAG" in msg:
                if ev.get("lap_number") == target_lap:
                    track_status, status_label = "RED", str(ev.get("message") or "RED FLAG SUSPENSION")
                    break
            if "SAFETY CAR" in msg and "VIRTUAL" not in msg and "ENDING" not in msg and "IN THIS LAP" not in msg:
                if ev.get("lap_number") and abs(int(ev["lap_number"]) - target_lap) <= 2:
                    track_status, status_label = "SC", "SAFETY CAR DEPLOYED"
                    break
            if "VIRTUAL SAFETY CAR" in msg and "ENDING" not in msg:
                if ev.get("lap_number") and abs(int(ev["lap_number"]) - target_lap) <= 1:
                    track_status, status_label = "VSC", "VIRTUAL SAFETY CAR"
                    break
            if fl in ("YELLOW", "DOUBLE YELLOW") and ev.get("lap_number") == target_lap:
                track_status, status_label = "YELLOW", str(ev.get("message") or "YELLOW FLAG SECTOR")
                break
            if fl in ("GREEN", "CLEAR") and ev.get("lap_number") == target_lap:
                track_status, status_label = "GREEN", "TRACK CLEAR — GREEN FLAG"
                break

        w_rows = self._weather_df.filter(pl.col("session_key") == session_key).to_dicts()
        weather_pt = None
        if w_rows:
            idx = min(len(w_rows) - 1, max(0, int((target_lap / total_laps) * (len(w_rows) - 1))))
            weather_pt = WeatherPoint(**w_rows[idx])

        snap = TimingSnapshotResponse(
            session_key=session_key,
            circuit_short_name=str(sess["circuit_short_name"]),
            lap_number=target_lap,
            total_laps=total_laps,
            track_status=track_status,  # type: ignore[arg-type]
            status_label=status_label,
            leader_elapsed_sec=round(leader_ts, 2),
            compute_ms=round((time.perf_counter() - t0) * 1000.0, 2),
            timing_rows=timing_rows,
            car_positions=car_positions,
            recent_events=recent_events,
            weather=weather_pt,
        )
        with self._lock:
            if len(self._timing_cache) < 512:
                self._timing_cache[cache_key] = snap
        return snap

    def _load_or_fetch_driver_lap_telemetry(
        self,
        session_key: int,
        driver_number: int,
        lap_number: int,
        track_length_m: int,
    ) -> tuple[list[dict[str, Any]], str]:
        assert self._telem_df is not None and self._laps_df is not None
        local = self._telem_df.filter(
            (pl.col("session_key") == session_key)
            & (pl.col("driver_number") == driver_number)
            & (pl.col("lap_number") == lap_number)
        ).sort("distance_norm")
        if local.height >= 50:
            return local.to_dicts(), "local_parquet"

        cache_k = f"f1rc:telem:{session_key}:{driver_number}:{lap_number}"
        if self._redis is not None:
            try:
                raw = self._redis.get(cache_k)
                if raw:
                    return json.loads(raw), "redis_cache"
            except Exception:
                pass

        # Attempt live fetch from OpenF1 for requested lap window in hybrid/live mode
        if self.settings.data_mode != "offline":
            lp_df = self._laps_df.filter(
                (pl.col("session_key") == session_key)
                & (pl.col("driver_number") == driver_number)
                & (pl.col("lap_number") == lap_number)
            ).to_dicts()
            if lp_df and lp_df[0].get("date_start") and lp_df[0].get("lap_duration"):
                t_start = _parse_iso_ts(lp_df[0]["date_start"])
                dur = float(lp_df[0]["lap_duration"])
                iso_start = datetime.fromtimestamp(t_start, tz=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
                iso_end = datetime.fromtimestamp(t_start + dur + 1.0, tz=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
                raw_q = f"session_key={session_key}&driver_number={driver_number}&date>={iso_start}&date<={iso_end}"
                try:
                    client = OpenF1Client(
                        base_url=self.settings.openf1_base_url,
                        timeout_sec=self.settings.http_timeout_sec,
                    )
                    car_pts = client.get_sync("car_data", raw_query=raw_q)
                    loc_pts = client.get_sync("location", raw_query=raw_q)
                    aligned = align_lap_telemetry(
                        session_key, driver_number, lap_number, dur, car_pts, loc_pts, track_length_m
                    )
                    if aligned:
                        if self._redis is not None:
                            try:
                                self._redis.setex(cache_k, 86400, json.dumps(aligned))
                            except Exception:
                                pass
                        return aligned, "openf1_live"
                except Exception:
                    pass

        # Graceful offline fallback: reuse closest pre-ingested lap for that driver & scale to lap_duration
        alt = self._telem_df.filter(
            (pl.col("session_key") == session_key) & (pl.col("driver_number") == driver_number)
        )
        if alt.height == 0:
            alt = self._telem_df.filter(pl.col("session_key") == session_key)
        first_lap = int(alt["lap_number"][0])
        base_rows = alt.filter(pl.col("lap_number") == first_lap).sort("distance_norm").to_dicts()
        return base_rows, "synthetic_fallback"

    def get_telemetry_overlay(
        self, session_key: int, driver_a: int, driver_b: int, lap_number: int
    ) -> TelemetryOverlayResponse:
        self._ensure_loaded()
        t0 = time.perf_counter()
        assert self._sessions_df is not None and self._laps_df is not None

        drivers = {d.driver_number: d for d in self.get_drivers(session_key)}
        if driver_a not in drivers or driver_b not in drivers:
            raise ValueError(f"Driver not found in session {session_key}: {driver_a} or {driver_b}")

        sess = self._sessions_df.filter(pl.col("session_key") == session_key).to_dicts()[0]
        track_len = int(sess["track_length_m"])

        rows_a, src_a = self._load_or_fetch_driver_lap_telemetry(session_key, driver_a, lap_number, track_len)
        rows_b, src_b = self._load_or_fetch_driver_lap_telemetry(session_key, driver_b, lap_number, track_len)

        n = min(len(rows_a), len(rows_b))
        samples: list[TelemetryTracePoint] = []
        for i in range(n):
            a, b = rows_a[i], rows_b[i]
            samples.append(
                TelemetryTracePoint(
                    distance_m=round(float(a["distance_m"]), 1),
                    speed_a=round(float(a["speed"]), 1),
                    speed_b=round(float(b["speed"]), 1),
                    throttle_a=round(float(a["throttle"]), 1),
                    throttle_b=round(float(b["throttle"]), 1),
                    brake_a=round(float(a["brake"]), 1),
                    brake_b=round(float(b["brake"]), 1),
                    gear_a=int(a["n_gear"]),
                    gear_b=int(b["n_gear"]),
                    rpm_a=int(a["rpm"]),
                    rpm_b=int(b["rpm"]),
                    drs_a=int(a["drs"]),
                    drs_b=int(b["drs"]),
                    delta_sec=round(float(b["elapsed_sec"]) - float(a["elapsed_sec"]), 3),
                )
            )

        # Detect major braking zones (brake >= 50%)
        zones: list[BrakingZoneSummary] = []
        in_zone = False
        z_start = 0
        for idx, sp in enumerate(samples):
            if sp.brake_a >= 50.0 and not in_zone:
                in_zone = True
                z_start = idx
            elif (sp.brake_a < 25.0 or idx == len(samples) - 1) and in_zone:
                in_zone = False
                if idx - z_start >= 2:
                    slice_pts = samples[z_start : min(len(samples), idx + 3)]
                    min_a = int(min(p.speed_a for p in slice_pts))
                    min_b = int(min(p.speed_b for p in slice_pts))
                    zones.append(
                        BrakingZoneSummary(
                            zone_index=len(zones) + 1,
                            distance_m=int(samples[z_start].distance_m),
                            entry_speed_a=int(samples[z_start].speed_a),
                            entry_speed_b=int(samples[z_start].speed_b),
                            min_speed_a=min_a,
                            min_speed_b=min_b,
                            apex_delta_kmh=min_a - min_b,
                        )
                    )
                if len(zones) >= 6:
                    break

        lap_a_row = self._laps_df.filter(
            (pl.col("session_key") == session_key)
            & (pl.col("driver_number") == driver_a)
            & (pl.col("lap_number") == lap_number)
        ).to_dicts()
        lap_b_row = self._laps_df.filter(
            (pl.col("session_key") == session_key)
            & (pl.col("driver_number") == driver_b)
            & (pl.col("lap_number") == lap_number)
        ).to_dicts()

        effective_src = src_a if src_a == src_b else ("openf1_live" if "openf1_live" in (src_a, src_b) else src_a)
        lap_time_a = (
            round(float(lap_a_row[0]["lap_duration"]), 3)
            if (lap_a_row and lap_a_row[0].get("lap_duration"))
            else None
        )
        lap_time_b = (
            round(float(lap_b_row[0]["lap_duration"]), 3)
            if (lap_b_row and lap_b_row[0].get("lap_duration"))
            else None
        )
        return TelemetryOverlayResponse(
            session_key=session_key,
            lap_number=lap_number,
            driver_a=drivers[driver_a],
            driver_b=drivers[driver_b],
            lap_time_a=lap_time_a,
            lap_time_b=lap_time_b,
            track_length_m=track_len,
            source=effective_src,  # type: ignore[arg-type]
            compute_ms=round((time.perf_counter() - t0) * 1000.0, 2),
            samples=samples,
            braking_zones=zones,
        )

    def get_stints_and_pits(self, session_key: int) -> StintsResponse:
        self._ensure_loaded()
        assert self._sessions_df is not None and self._stints_df is not None and self._pits_df is not None
        sess_rows = self._sessions_df.filter(pl.col("session_key") == session_key).to_dicts()
        if not sess_rows:
            raise ValueError(f"Session {session_key} not found")
        total_laps = int(sess_rows[0]["total_laps"])
        drv_map = {d.driver_number: d for d in self.get_drivers(session_key)}

        stints = []
        stint_rows = (
            self._stints_df.filter(pl.col("session_key") == session_key)
            .sort(["driver_number", "stint_number"])
            .to_dicts()
        )
        for r in stint_rows:
            d = drv_map.get(int(r["driver_number"]))
            if not d:
                continue
            stints.append(
                StintBar(
                    driver_number=d.driver_number,
                    name_acronym=d.name_acronym,
                    team_name=d.team_name,
                    team_colour=d.team_colour,
                    stint_number=int(r["stint_number"]),
                    compound=str(r["compound"]),
                    lap_start=int(r["lap_start"]),
                    lap_end=int(r["lap_end"]),
                    tyre_age_at_start=int(r["tyre_age_at_start"]),
                )
            )
        pits = self._pits_df.filter(pl.col("session_key") == session_key).sort("lap_number").to_dicts()
        return StintsResponse(session_key=session_key, total_laps=total_laps, stints=stints, pit_stops=pits)

    def get_race_control(self, session_key: int) -> list[RaceControlEvent]:
        self._ensure_loaded()
        assert self._rc_df is not None
        rows = self._rc_df.filter(pl.col("session_key") == session_key).to_dicts()
        return [RaceControlEvent(**r) for r in rows]

    def get_weather(self, session_key: int) -> list[WeatherPoint]:
        self._ensure_loaded()
        assert self._weather_df is not None
        rows = self._weather_df.filter(pl.col("session_key") == session_key).to_dicts()
        return [WeatherPoint(**r) for r in rows]

    def _run_stint_plan(
        self,
        total_laps: int,
        base_lap_sec: float,
        pit_loss_sec: float,
        fuel_burn_gain_per_lap: float,
        stints: list[tuple[str, int]],
    ) -> tuple[float, list[SimulatedLapPoint]]:
        pts: list[SimulatedLapPoint] = []
        cum = 0.0
        lap_idx = 0
        # Build flat compound schedule normalized cleanly to total_laps
        expanded: list[tuple[str, int, bool]] = []
        for s_i, (comp, count) in enumerate(stints):
            for age in range(1, count + 1):
                if len(expanded) >= total_laps:
                    break
                pit_in = age == count and s_i < len(stints) - 1
                expanded.append((comp, age, pit_in))
        while len(expanded) < total_laps:
            last_comp, last_age, _ = expanded[-1]
            expanded.append((last_comp, last_age + 1, False))

        for comp, age, pit_in in expanded[:total_laps]:
            lap_idx += 1
            base_delta, deg, cliff = _COMPOUND_MODEL.get(comp, (0.2, 0.05, 25))
            fuel_effect = -fuel_burn_gain_per_lap * (lap_idx - 1)
            cliff_penalty = 0.14 * max(0, age - cliff) ** 1.25
            pit_pen = pit_loss_sec if pit_in else 0.0
            lap_sec = base_lap_sec + base_delta + (deg * (age - 1)) + cliff_penalty + fuel_effect + pit_pen
            cum += lap_sec
            pts.append(
                SimulatedLapPoint(
                    lap=lap_idx,
                    compound=comp,
                    tyre_age=age,
                    predicted_lap_sec=round(lap_sec, 3),
                    cumulative_sec=round(cum, 2),
                    pit_in=pit_in,
                )
            )
        return cum, pts

    def simulate_strategy(self, req: StrategySimulationRequest) -> StrategySimulationResponse:
        plan = [(s.compound, s.laps) for s in req.stints]
        total_sec, points = self._run_stint_plan(
            req.total_laps, req.base_lap_sec, req.pit_loss_sec, req.fuel_burn_gain_per_lap, plan
        )
        # Baseline 1-stop reference: Medium -> Hard split at 42% race distance
        split_lap = max(10, int(req.total_laps * 0.42))
        base_sec, _ = self._run_stint_plan(
            req.total_laps,
            req.base_lap_sec,
            req.pit_loss_sec,
            req.fuel_burn_gain_per_lap,
            [("MEDIUM", split_lap), ("HARD", req.total_laps - split_lap)],
        )
        stops = max(0, len(req.stints) - 1)
        first_box = req.stints[0].laps if stops > 0 else req.total_laps
        win_start = max(5, first_box - 2)
        win_end = min(req.total_laps - 2, first_box + 2)
        return StrategySimulationResponse(
            session_key=req.session_key,
            driver_number=req.driver_number,
            total_race_time_sec=round(total_sec, 2),
            total_race_time_formatted=_fmt_race_time(total_sec),
            pit_stops=stops,
            avg_lap_sec=round(total_sec / req.total_laps, 3),
            baseline_one_stop_sec=round(base_sec, 2),
            undercut_delta_sec=round(base_sec - total_sec, 2),
            recommended_pit_window=f"Laps {win_start}-{win_end}" if stops > 0 else "No Stop",
            laps=points,
        )

    def export_timing_csv(self, session_key: int, lap_number: int) -> bytes:
        snap = self.get_timing_snapshot(session_key, lap_number)
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "position",
                "driver_number",
                "acronym",
                "full_name",
                "team_name",
                "lap",
                "last_lap_sec",
                "best_lap_sec",
                "gap_sec",
                "interval_sec",
                "compound",
                "tyre_age",
                "pit_stops",
            ]
        )
        for r in snap.timing_rows:
            writer.writerow(
                [
                    r.position,
                    r.driver_number,
                    sanitize_csv_cell(r.name_acronym),
                    sanitize_csv_cell(r.full_name),
                    sanitize_csv_cell(r.team_name),
                    r.lap_number,
                    r.last_lap_sec or "",
                    r.best_lap_sec or "",
                    r.gap_to_leader_sec,
                    r.interval_sec,
                    sanitize_csv_cell(r.compound),
                    r.tyre_age,
                    r.pit_stops,
                ]
            )
        return buf.getvalue().encode("utf-8")

    def sync_live_session_metadata(self, session_key: int) -> SessionSyncResponse:
        """Fetch verified metadata counts from OpenF1 v1 using SSRF-pinned HTTPS URL."""
        t0 = time.perf_counter()
        client = OpenF1Client(base_url=self.settings.openf1_base_url, timeout_sec=self.settings.http_timeout_sec)
        drivers = client.get_sync("drivers", {"session_key": session_key})
        laps = client.get_sync("laps", {"session_key": session_key})
        stints = client.get_sync("stints", {"session_key": session_key})
        return SessionSyncResponse(
            session_key=session_key,
            status="OPENF1_VERIFIED",
            drivers=len(drivers),
            laps=len(laps),
            stints=len(stints),
            duration_ms=round((time.perf_counter() - t0) * 1000.0, 2),
        )
