"""Ingest authentic 2024 Formula 1 Grand Prix snapshots from OpenF1 v1 into Parquet + JSON."""

from __future__ import annotations

import json
import time
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import polars as pl

from app.config import get_settings
from app.services.openf1_client import OpenF1Client

# Curated showcase 2024 Grands Prix: Dry night race, Red Flag street race, Changeable British GP
TARGET_SESSIONS: list[dict[str, Any]] = [
    {"session_key": 9472, "track_length_m": 5412, "showcase_drivers": [1, 11, 55, 16, 63, 4], "showcase_laps": [5, 22]},
    {
        "session_key": 9523,
        "track_length_m": 3337,
        "showcase_drivers": [16, 81, 55, 4, 63, 1],
        "showcase_laps": [12, 48],
    },
    {
        "session_key": 9558,
        "track_length_m": 5891,
        "showcase_drivers": [44, 1, 4, 81, 55, 16],
        "showcase_laps": [18, 39],
    },
]


def _parse_iso_ts(val: str | None) -> float:
    if not val:
        return 0.0
    try:
        return datetime.fromisoformat(val.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0


def build_track_geometry(
    loc_rows: list[dict[str, Any]],
    car_rows: list[dict[str, Any]],
    track_length_m: int,
    n_samples: int = 240,
) -> list[dict[str, Any]]:
    """Interpolate a clean closed circuit trace with speed & braking metadata from a clean lap."""
    if len(loc_rows) < 20:
        return []

    locs = sorted(loc_rows, key=lambda r: _parse_iso_ts(r.get("date")))
    loc_ts = np.array([_parse_iso_ts(r["date"]) for r in locs], dtype=float)
    xs = np.array([float(r["x"]) for r in locs], dtype=float)
    ys = np.array([float(r["y"]) for r in locs], dtype=float)

    # Deduplicate monotonic timestamps
    mask = np.concatenate(([True], np.diff(loc_ts) > 1e-4))
    loc_ts, xs, ys = loc_ts[mask], xs[mask], ys[mask]
    if len(loc_ts) < 20:
        return []

    # Normalize coordinates into [0, 1] bounding box preserving aspect ratio
    min_x, max_x = float(xs.min()), float(xs.max())
    min_y, max_y = float(ys.min()), float(ys.max())
    span = max(max_x - min_x, max_y - min_y, 1.0)
    nx = (xs - min_x) / span
    ny = (ys - min_y) / span

    # Map car speed & brake onto location timestamps
    if car_rows:
        cars = sorted(car_rows, key=lambda r: _parse_iso_ts(r.get("date")))
        c_ts = np.array([_parse_iso_ts(r["date"]) for r in cars], dtype=float)
        c_spd = np.array([float(r.get("speed") or 0.0) for r in cars], dtype=float)
        c_brk = np.array([float(r.get("brake") or 0.0) for r in cars], dtype=float)
        speeds = np.interp(loc_ts, c_ts, c_spd)
        brakes = np.interp(loc_ts, c_ts, c_brk)
    else:
        speeds = np.full_like(nx, 210.0)
        brakes = np.zeros_like(nx)

    dists = np.concatenate(([0.0], np.cumsum(np.sqrt(np.diff(nx) ** 2 + np.diff(ny) ** 2))))
    total_d = max(float(dists[-1]), 1e-6)
    norms = dists / total_d

    grid = np.linspace(0.0, 1.0, n_samples, endpoint=False)
    gx = np.interp(grid, norms, nx)
    gy = np.interp(grid, norms, ny)
    gspd = np.interp(grid, norms, speeds)
    gbrk = np.interp(grid, norms, brakes)

    return [
        {
            "dist_norm": round(float(grid[i]), 5),
            "x": round(float(gx[i]), 5),
            "y": round(float(gy[i]), 5),
            "speed_kmh": round(float(gspd[i]), 1),
            "brake_pct": round(float(gbrk[i]), 1),
        }
        for i in range(n_samples)
    ]


def align_lap_telemetry(
    session_key: int,
    driver_number: int,
    lap_number: int,
    lap_duration: float,
    car_rows: list[dict[str, Any]],
    loc_rows: list[dict[str, Any]],
    track_length_m: int,
    n_bins: int = 200,
) -> list[dict[str, Any]]:
    """Resample 3.7 Hz telemetry strictly onto equidistant track progress bins."""
    if len(car_rows) < 15:
        return []

    cars = sorted(car_rows, key=lambda r: _parse_iso_ts(r.get("date")))
    c_ts = np.array([_parse_iso_ts(r["date"]) for r in cars], dtype=float)
    mask = np.concatenate(([True], np.diff(c_ts) > 1e-4))
    cars = [cars[i] for i in range(len(cars)) if mask[i]]
    c_ts = c_ts[mask]
    if len(c_ts) < 15:
        return []

    # Compute cumulative travelled distance from car speed if location missing
    if len(loc_rows) >= 15:
        locs = sorted(loc_rows, key=lambda r: _parse_iso_ts(r.get("date")))
        l_ts = np.array([_parse_iso_ts(r["date"]) for r in locs], dtype=float)
        lx = np.interp(c_ts, l_ts, [float(r["x"]) for r in locs])
        ly = np.interp(c_ts, l_ts, [float(r["y"]) for r in locs])
        step_d = np.sqrt(np.diff(lx) ** 2 + np.diff(ly) ** 2)
    else:
        spds = np.array([float(r.get("speed") or 180.0) / 3.6 for r in cars], dtype=float)
        step_d = ((spds[:-1] + spds[1:]) * 0.5) * np.diff(c_ts)

    cum_d = np.concatenate(([0.0], np.cumsum(step_d)))
    total_d = max(float(cum_d[-1]), 1e-6)
    prog = cum_d / total_d
    elapsed = c_ts - c_ts[0]

    grid = np.linspace(0.0, 1.0, n_bins, endpoint=True)
    speed_arr = np.interp(grid, prog, [float(r.get("speed") or 0.0) for r in cars])
    throttle_arr = np.interp(grid, prog, [float(r.get("throttle") or 0.0) for r in cars])
    brake_arr = np.interp(grid, prog, [float(r.get("brake") or 0.0) for r in cars])
    rpm_arr = np.interp(grid, prog, [float(r.get("rpm") or 0.0) for r in cars])
    gear_arr = np.interp(grid, prog, [float(r.get("n_gear") or 1) for r in cars])
    drs_arr = np.interp(grid, prog, [float(r.get("drs") or 0) for r in cars])
    elapsed_arr = np.interp(grid, prog, elapsed)
    # Normalize elapsed end smoothly to real lap_duration so Δt is realistic
    if elapsed_arr[-1] > 1.0 and lap_duration > 10.0:
        elapsed_arr = elapsed_arr * (lap_duration / elapsed_arr[-1])

    rows: list[dict[str, Any]] = []
    for i in range(n_bins):
        rows.append(
            {
                "session_key": session_key,
                "driver_number": driver_number,
                "lap_number": lap_number,
                "distance_norm": round(float(grid[i]), 5),
                "distance_m": round(float(grid[i] * track_length_m), 1),
                "elapsed_sec": round(float(elapsed_arr[i]), 3),
                "speed": round(float(speed_arr[i]), 1),
                "throttle": round(float(throttle_arr[i]), 1),
                "brake": round(float(brake_arr[i]), 1),
                "n_gear": int(round(gear_arr[i])),
                "rpm": int(round(rpm_arr[i])),
                "drs": 1 if drs_arr[i] >= 10 else 0,
            }
        )
    return rows


def ingest_all(data_dir: Path | None = None) -> dict[str, Any]:
    settings = get_settings()
    target_dir = data_dir or settings.data_dir
    target_dir.mkdir(parents=True, exist_ok=True)
    client = OpenF1Client(base_url=settings.openf1_base_url)

    t0 = time.perf_counter()
    all_sessions_2024 = client.get_sync("sessions", {"year": 2024, "session_type": "Race"})
    by_key = {int(s["session_key"]): s for s in all_sessions_2024 if s.get("session_key")}

    sessions_rows: list[dict[str, Any]] = []
    drivers_rows: list[dict[str, Any]] = []
    laps_rows: list[dict[str, Any]] = []
    stints_rows: list[dict[str, Any]] = []
    pit_rows: list[dict[str, Any]] = []
    rc_rows: list[dict[str, Any]] = []
    weather_rows: list[dict[str, Any]] = []
    telemetry_rows: list[dict[str, Any]] = []
    track_geoms: list[dict[str, Any]] = []

    for cfg in TARGET_SESSIONS:
        sk = int(cfg["session_key"])
        meta = by_key.get(sk)
        if not meta:
            continue

        drivers = client.get_sync("drivers", {"session_key": sk})
        laps = client.get_sync("laps", {"session_key": sk})
        stints = client.get_sync("stints", {"session_key": sk})
        pits = client.get_sync("pit", {"session_key": sk})
        rcs = client.get_sync("race_control", {"session_key": sk})
        weathers = client.get_sync("weather", {"session_key": sk})

        max_lap = max([int(lp["lap_number"]) for lp in laps if lp.get("lap_number")] or [57])
        sessions_rows.append(
            {
                "session_key": sk,
                "meeting_key": int(meta.get("meeting_key") or 0),
                "year": int(meta.get("year") or 2024),
                "country_name": str(meta.get("country_name") or ""),
                "location": str(meta.get("location") or ""),
                "circuit_short_name": str(meta.get("circuit_short_name") or ""),
                "session_name": str(meta.get("session_name") or "Race"),
                "date_start": str(meta.get("date_start") or ""),
                "total_laps": max_lap,
                "track_length_m": int(cfg["track_length_m"]),
                "driver_count": len(drivers),
            }
        )

        for d in drivers:
            drivers_rows.append(
                {
                    "session_key": sk,
                    "driver_number": int(d["driver_number"]),
                    "broadcast_name": str(d.get("broadcast_name") or ""),
                    "full_name": str(d.get("full_name") or ""),
                    "name_acronym": str(d.get("name_acronym") or ""),
                    "team_name": str(d.get("team_name") or ""),
                    "team_colour": "#" + str(d.get("team_colour") or "334155").lstrip("#"),
                    "country_code": str(d.get("country_code") or ""),
                    "headshot_url": str(d.get("headshot_url") or ""),
                }
            )

        for lp in laps:
            dur = lp.get("lap_duration")
            s1 = lp.get("duration_sector_1")
            s2 = lp.get("duration_sector_2")
            s3 = lp.get("duration_sector_3")
            laps_rows.append(
                {
                    "session_key": sk,
                    "driver_number": int(lp["driver_number"]),
                    "lap_number": int(lp["lap_number"]),
                    "date_start": str(lp.get("date_start") or ""),
                    "lap_duration": float(dur) if dur is not None else None,
                    "duration_sector_1": float(s1) if s1 is not None else None,
                    "duration_sector_2": float(s2) if s2 is not None else None,
                    "duration_sector_3": float(s3) if s3 is not None else None,
                    "is_pit_out_lap": bool(lp.get("is_pit_out_lap") or False),
                    "st_speed": int(lp["st_speed"]) if lp.get("st_speed") is not None else None,
                }
            )

        for st in stints:
            stints_rows.append(
                {
                    "session_key": sk,
                    "driver_number": int(st["driver_number"]),
                    "stint_number": int(st.get("stint_number") or 1),
                    "compound": str(st.get("compound") or "UNKNOWN").upper(),
                    "lap_start": int(st.get("lap_start") or 1),
                    "lap_end": int(st.get("lap_end") or max_lap),
                    "tyre_age_at_start": int(st.get("tyre_age_at_start") or 0),
                }
            )

        for pt in pits:
            pit_rows.append(
                {
                    "session_key": sk,
                    "driver_number": int(pt["driver_number"]),
                    "lap_number": int(pt.get("lap_number") or 1),
                    "pit_duration": float(pt.get("pit_duration") or pt.get("lane_duration") or 22.5),
                    "date": str(pt.get("date") or ""),
                }
            )

        for rc in rcs:
            rc_rows.append(
                {
                    "session_key": sk,
                    "date": str(rc.get("date") or ""),
                    "lap_number": int(rc["lap_number"]) if rc.get("lap_number") is not None else None,
                    "category": str(rc.get("category") or "Other"),
                    "flag": str(rc["flag"]) if rc.get("flag") else None,
                    "scope": str(rc["scope"]) if rc.get("scope") else None,
                    "driver_number": int(rc["driver_number"]) if rc.get("driver_number") is not None else None,
                    "message": str(rc.get("message") or ""),
                }
            )

        # Sample weather every 3rd reading to keep dataset snappy
        for w in weathers[::3]:
            weather_rows.append(
                {
                    "session_key": sk,
                    "date": str(w.get("date") or ""),
                    "air_temperature": float(w.get("air_temperature") or 20.0),
                    "track_temperature": float(w.get("track_temperature") or 30.0),
                    "humidity": float(w.get("humidity") or 50.0),
                    "wind_speed": float(w.get("wind_speed") or 1.5),
                    "rainfall": int(w.get("rainfall") or 0),
                }
            )

        # Fetch clean showcase car_data + location laps and build official track outline
        lap_lookup = {
            (int(lp["driver_number"]), int(lp["lap_number"])): lp
            for lp in laps
            if lp.get("date_start") and lp.get("lap_duration")
        }
        geom_built = False
        for target_lap in cfg["showcase_laps"]:
            for drv_num in cfg["showcase_drivers"]:
                lp_info = lap_lookup.get((drv_num, target_lap))
                if not lp_info:
                    continue
                t_start = _parse_iso_ts(lp_info["date_start"])
                dur = float(lp_info["lap_duration"])
                t_end = t_start + dur + 1.0
                from datetime import UTC
                iso_start = datetime.fromtimestamp(t_start, tz=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
                iso_end = datetime.fromtimestamp(t_end, tz=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
                raw_q = f"session_key={sk}&driver_number={drv_num}&date>={iso_start}&date<={iso_end}"
                car_pts = client.get_sync("car_data", raw_query=raw_q)
                loc_pts = client.get_sync("location", raw_query=raw_q)

                if not geom_built and len(loc_pts) >= 40:
                    pts = build_track_geometry(loc_pts, car_pts, int(cfg["track_length_m"]))
                    if pts:
                        track_geoms.append(
                            {
                                "session_key": sk,
                                "circuit_short_name": str(meta.get("circuit_short_name") or ""),
                                "track_length_m": int(cfg["track_length_m"]),
                                "points": pts,
                            }
                        )
                        geom_built = True

                aligned = align_lap_telemetry(
                    session_key=sk,
                    driver_number=drv_num,
                    lap_number=target_lap,
                    lap_duration=dur,
                    car_rows=car_pts,
                    loc_rows=loc_pts,
                    track_length_m=int(cfg["track_length_m"]),
                )
                telemetry_rows.extend(aligned)

        print(
            f"[OpenF1] Ingested session {sk} ({meta.get('circuit_short_name')}): "
            f"{len(drivers)} drivers, {len(laps)} laps, {len(stints)} stints"
        )

    pl.DataFrame(sessions_rows).write_parquet(target_dir / "sessions.parquet")
    pl.DataFrame(drivers_rows).write_parquet(target_dir / "drivers.parquet")
    pl.DataFrame(laps_rows).write_parquet(target_dir / "laps.parquet")
    pl.DataFrame(stints_rows).write_parquet(target_dir / "stints.parquet")
    pl.DataFrame(pit_rows).write_parquet(target_dir / "pit_stops.parquet")
    pl.DataFrame(rc_rows).write_parquet(target_dir / "race_control.parquet")
    pl.DataFrame(weather_rows).write_parquet(target_dir / "weather.parquet")
    pl.DataFrame(telemetry_rows).write_parquet(target_dir / "telemetry_samples.parquet")

    (target_dir / "track_geometries.json").write_text(
        json.dumps(track_geoms, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    meta_summary = {
        "status": "LIVE_OPENF1_SYNC",
        "synced_at": int(time.time()),
        "duration_ms": elapsed_ms,
        "sessions": len(sessions_rows),
        "laps": len(laps_rows),
        "telemetry_points": len(telemetry_rows),
    }
    (target_dir / "meta.json").write_text(json.dumps(meta_summary, indent=2), encoding="utf-8")
    return meta_summary


if __name__ == "__main__":
    summary = ingest_all()
    print("INGEST_SUMMARY:", json.dumps(summary))
