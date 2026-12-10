from __future__ import annotations

import time
from datetime import UTC, datetime
from typing import Literal

import httpx
import redis

from app.config import Settings
from app.models import (
    PlannedStint,
    RaceEngineerRequest,
    RaceEngineerResponse,
    StrategySimulationRequest,
)
from app.services.telemetry_store import TelemetryStoreService

_OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"
_CEREBRAS_URL = "https://api.cerebras.ai/v1/chat/completions"
_CEREBRAS_MODEL = "gpt-oss-120b"
ProviderFailure = Literal["key_rejected", "quota_exhausted", "provider_unavailable"]


class AiRaceEngineerService:
    """Grounded F1 Pit-Wall AI Race Engineer over OpenF1 Polars telemetry & stint strategies."""

    def __init__(
        self, settings: Settings, store: TelemetryStoreService, transport: httpx.AsyncBaseTransport | None = None
    ) -> None:
        self.settings = settings
        self.store = store
        self._transport = transport
        self._local_quota: dict[str, int] = {}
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

    def _consume_demo_quota(self, client_ip: str) -> bool:
        day = datetime.now(UTC).strftime("%Y-%m-%d")
        key = f"f1rc:ai_quota:{day}:{client_ip}"
        if self._redis is not None:
            try:
                cnt = self._redis.incr(key)
                if cnt == 1:
                    self._redis.expire(key, 86400)
                return int(cnt) <= self.settings.copilot_demo_daily_limit
            except Exception:
                pass
        curr = self._local_quota.get(key, 0) + 1
        self._local_quota[key] = curr
        return curr <= self.settings.copilot_demo_daily_limit

    def _allow_server_model(self, model: str) -> bool:
        if self.settings.copilot_allow_paid_server_models:
            return True
        return model.endswith(":free") or model == "openrouter/free"

    async def advise(self, req: RaceEngineerRequest, client_ip: str = "local") -> RaceEngineerResponse:
        t0 = time.perf_counter()
        if req.mode == "telemetry":
            radio_call, headline, analysis, metrics, action_cue = self._analyze_telemetry(req)
        elif req.mode == "strategy":
            radio_call, headline, analysis, metrics, action_cue = self._analyze_strategy(req)
        else:
            radio_call, headline, analysis, metrics, action_cue = self._analyze_stewards(req)

        source = "deterministic_telemetry_engineer"
        fallback_reason: ProviderFailure | Literal["key_missing"] | None = None
        question = (req.question or "").strip()
        byok_key = (req.byok_api_key or "").strip()
        endpoint = _OPENROUTER_URL
        if byok_key:
            key = byok_key
            model = (req.byok_model or "").strip() or "openrouter/free"
            remote_source = "openrouter_byok"
        elif self.settings.ai_provider == "cerebras":
            endpoint = _CEREBRAS_URL
            key = self.settings.cerebras_api_key.strip()
            model = _CEREBRAS_MODEL
            remote_source = "cerebras"
        else:
            model = self.settings.openrouter_model
            key = self.settings.openrouter_api_key.strip() if self._allow_server_model(model) else ""
            remote_source = "openrouter_free"

        if question and not key:
            fallback_reason = "key_missing"
        elif question and not byok_key and not self._consume_demo_quota(client_ip):
            fallback_reason = "quota_exhausted"
        elif question:
            prompt = (
                f"Mode={req.mode}. Radio={radio_call}. Summary={analysis} "
                f"Metrics={metrics}. Engineer prompt: {question}. Respond in 2 crisp F1 pit-wall radio sentences."
            )
            llm, fallback_reason = await self._call_llm(endpoint, key, model, prompt)
            if llm:
                analysis = llm
                source = remote_source

        return RaceEngineerResponse(
            mode=req.mode,
            radio_call=radio_call,
            headline=headline,
            analysis=analysis,
            key_metrics=metrics,
            action_cue=action_cue,
            source=source,
            compute_ms=round((time.perf_counter() - t0) * 1000.0, 2),
            fallback_reason=fallback_reason,
        )

    def _analyze_telemetry(self, req: RaceEngineerRequest) -> tuple[str, str, str, list[str], str]:
        ov = self.store.get_telemetry_overlay(req.session_key, req.driver_a, req.driver_b, req.lap_number)
        a_acr = ov.driver_a.name_acronym
        b_acr = ov.driver_b.name_acronym
        top_a = max((int(s.speed_a) for s in ov.samples), default=300)
        top_b = max((int(s.speed_b) for s in ov.samples), default=300)
        full_th_a = round(sum(1 for s in ov.samples if s.throttle_a >= 95.0) * 100.0 / max(1, len(ov.samples)), 1)
        full_th_b = round(sum(1 for s in ov.samples if s.throttle_b >= 95.0) * 100.0 / max(1, len(ov.samples)), 1)
        end_delta = round(ov.samples[-1].delta_sec, 3) if ov.samples else 0.0

        decisive = (
            max(ov.braking_zones, key=lambda z: abs(z.apex_delta_kmh))
            if ov.braking_zones
            else None
        )
        zone_note = (
            f"Decisive braking point at {decisive.distance_m}m (Zone {decisive.zone_index}): "
            f"{a_acr} apex {decisive.min_speed_a} km/h vs {b_acr} {decisive.min_speed_b} km/h "
            f"({'+' if decisive.apex_delta_kmh >= 0 else ''}{decisive.apex_delta_kmh} km/h)."
            if decisive
            else "Balanced braking commitment across sectors."
        )

        leader = a_acr if end_delta >= 0 else b_acr
        q_low = (req.question or "").strip().lower()
        if q_low and any(w in q_low for w in ("speed", "straight", "drs", "top")):
            analysis = (
                f"Straight-line peak comparison on Lap {ov.lap_number}: {a_acr} reaches {top_a} km/h vs "
                f"{b_acr} {top_b} km/h (full-throttle commitment {full_th_a}% vs {full_th_b}%). {zone_note}"
            )
        elif q_low and any(w in q_low for w in ("coach", "fix", "gain", "next lap", "improve")):
            target = decisive.distance_m if decisive else 1200
            analysis = (
                f"Coaching directive for {b_acr if end_delta > 0 else a_acr}: brake 10-14m later into {target}m zone "
                f"to pick up exit traction toward the next straight. Lap delta closes by ~0.18s; {zone_note}"
            )
        else:
            analysis = (
                f"{leader} holds a {abs(end_delta):.3f}s telemetry advantage across {len(ov.samples)} "
                f"aligned track bins on Lap {ov.lap_number}. {zone_note} "
                f"Full-throttle duty: {a_acr} {full_th_a}% vs {b_acr} {full_th_b}%."
            )

        apex_m = decisive.distance_m if decisive else 600
        radio = f"PIT-WALL // {a_acr} vs {b_acr} L{ov.lap_number}: PUSH APEX @ {apex_m}M"
        headline = f"{a_acr} vs {b_acr} Telemetry Trace Synthesis ({ov.source})"
        metrics = [
            f"Vmax {a_acr}: {top_a} km/h vs {b_acr}: {top_b} km/h",
            f"Full Throttle: {full_th_a}% vs {full_th_b}%",
            f"Lap Δt: {'+' if end_delta >= 0 else ''}{end_delta:.3f}s",
            f"Brake Zones Analyzed: {len(ov.braking_zones)}",
        ]
        cue = (
            f"Target brake release +12m deeper into Zone {decisive.zone_index} ({decisive.distance_m}m)"
            if decisive
            else "Hold clean apex rotation and deploy overtake battery on main straight"
        )
        return radio, headline, analysis, metrics, cue

    def _analyze_strategy(self, req: RaceEngineerRequest) -> tuple[str, str, str, list[str], str]:
        sessions = self.store.list_sessions()
        sess = next((s for s in sessions if s.session_key == req.session_key), sessions[0])
        stints = req.stints or [
            PlannedStint(compound="SOFT", laps=17),
            PlannedStint(compound="HARD", laps=20),
            PlannedStint(compound="SOFT", laps=max(10, sess.total_laps - 37)),
        ]
        sim_req = StrategySimulationRequest(
            session_key=sess.session_key,
            driver_number=req.driver_a,
            total_laps=sess.total_laps,
            base_lap_sec=76.4 if sess.session_key == 9523 else (91.0 if sess.session_key == 9558 else 95.2),
            pit_loss_sec=22.8,
            fuel_burn_gain_per_lap=0.055,
            stints=stints,
        )
        sim = self.store.simulate_strategy(sim_req)
        action_word = "BOX NOW FOR UNDERCUT" if sim.undercut_delta_sec > 0 else "EXTEND STINT (+3 LAPS OVERCUT)"
        radio = f"BOX, BOX! // {action_word} · {sim.recommended_pit_window.upper()}"
        headline = f"{sess.country_name} GP Pit-Wall Strategy Directive ({len(stints)}-Stint Plan)"
        comp_seq = " -> ".join(f"{s.compound} ({s.laps}L)" for s in stints)
        sign_delta = (
            f"+{sim.undercut_delta_sec:.2f}s gain"
            if sim.undercut_delta_sec >= 0
            else f"{sim.undercut_delta_sec:.2f}s loss"
        )
        analysis = (
            f"Evaluated `{comp_seq}` over {sess.total_laps} laps at {sess.circuit_short_name}: "
            f"projected race time {sim.total_race_time_formatted} ({sign_delta} vs baseline 1-stop). "
            f"Optimal box window opens across {sim.recommended_pit_window} before thermal cliff triggers."
        )
        metrics = [
            f"Projected Time: {sim.total_race_time_formatted}",
            f"Undercut Delta: {sign_delta}",
            f"Optimal Window: {sim.recommended_pit_window}",
            f"Stops Planned: {sim.pit_stops}",
        ]
        cue = f"Prepare pit crew for {sim.recommended_pit_window}; target clean air ahead of P4-P7 midfield traffic."
        return radio, headline, analysis, metrics, cue

    def _analyze_stewards(self, req: RaceEngineerRequest) -> tuple[str, str, str, list[str], str]:
        events = self.store.get_race_control(req.session_key)
        weather = self.store.get_weather(req.session_key)
        flagged = [
            e
            for e in events
            if e.flag or "SAFETY" in (e.message or "").upper() or "TRACK" in (e.message or "").upper()
        ]
        latest_temps = weather[-1] if weather else None
        temp_note = (
            f"Track temp at {latest_temps.track_temperature:.1f}°C (Air {latest_temps.air_temperature:.1f}°C, "
            f"Wind {latest_temps.wind_speed:.1f} m/s, Rain={latest_temps.rainfall})."
            if latest_temps
            else "Circuit weather telemetry nominal."
        )
        top_msg = flagged[-1].message if flagged else (events[-1].message if events else "Green flag running.")
        radio = f"RACE CONTROL BRIEF // {len(events)} FIA DISPATCHES"
        headline = f"FIA Stewards & Circuit Conditions Digest (Session {req.session_key})"
        analysis = (
            f"Processed {len(events)} official Race Control notices ({len(flagged)} flag/track-limit advisories). "
            f"Latest high-priority dispatch: \"{top_msg}\". {temp_note}"
        )
        metrics = [
            f"FIA Dispatches: {len(events)}",
            f"Critical / Flag Alerts: {len(flagged)}",
            f"Track Temp: {latest_temps.track_temperature:.1f}°C" if latest_temps else "Track Temp: Nominal",
            "Surface: WET ALERT" if (latest_temps and latest_temps.rainfall > 0) else "Surface: DRY",
        ]
        cue = "Monitor track limits warning count (3 strikes = Black/White flag) and VSC cheap-pit trigger."
        return radio, headline, analysis, metrics, cue

    async def _call_llm(
        self, endpoint: str, api_key: str, model: str, prompt: str
    ) -> tuple[str | None, ProviderFailure | None]:
        headers = {"Authorization": f"Bearer {api_key}"}
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": "You are a Formula 1 race engineer. Answer in the question's language. "
                 "Use the supplied evidence; say when information is missing."},
                {"role": "user", "content": prompt},
            ],
        }
        if endpoint == _CEREBRAS_URL:
            payload.update(max_completion_tokens=640, reasoning_effort="low")
        else:
            headers["HTTP-Referer"] = "https://f1racecontrol.local"
            payload.update(max_tokens=300, temperature=0.1, reasoning={"enabled": False})

        try:
            async with httpx.AsyncClient(timeout=10.0, transport=self._transport) as client:
                resp = await client.post(endpoint, headers=headers, json=payload)
                resp.raise_for_status()
                content = resp.json()["choices"][0]["message"]["content"]
                if isinstance(content, str) and content.strip():
                    return content.strip(), None
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code in (402, 429):
                return None, "quota_exhausted"
            if exc.response.status_code in (401, 403):
                return None, "key_rejected"
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
            pass
        return None, "provider_unavailable"
