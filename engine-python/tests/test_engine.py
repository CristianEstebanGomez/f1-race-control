import asyncio
import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app, get_store
from app.models import RaceEngineerRequest
from app.services.ai_race_engineer import AiRaceEngineerService
from app.services.openf1_client import validate_openf1_url
from app.services.telemetry_store import sanitize_csv_cell

client = TestClient(app)


@pytest.mark.parametrize(
    ("byok", "status", "content", "source", "fallback_reason"),
    [
        (False, 200, "Watch the yellow flags.", "cerebras", None),
        (False, 200, "  ", "deterministic_telemetry_engineer", "provider_unavailable"),
        (False, 429, "", "deterministic_telemetry_engineer", "quota_exhausted"),
        (True, 401, "", "deterministic_telemetry_engineer", "key_rejected"),
        (True, 200, "Watch the yellow flags.", "openrouter_byok", None),
    ],
)
def test_ai_race_engineer_provider_contract(
    byok: bool, status: int, content: str, source: str, fallback_reason: str | None
) -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(status, json={"choices": [{"message": {"content": content}}]})

    calls: list[httpx.Request] = []
    settings = Settings(
        _env_file=None, ai_provider="cerebras", cerebras_api_key="test-cerebras",
        redis_host="127.0.0.1", redis_port=1,
    )
    service = AiRaceEngineerService(settings, get_store(), httpx.MockTransport(handle))
    automatic = asyncio.run(service.advise(RaceEngineerRequest(mode="stewards", session_key=9472)))
    assert automatic.source == "deterministic_telemetry_engineer"
    assert automatic.fallback_reason is None
    assert not calls
    result = asyncio.run(service.advise(RaceEngineerRequest(
        mode="stewards", session_key=9472, question="How should we respond to the flags?",
        byok_api_key="test-openrouter" if byok else None,
    )))

    (request,) = calls
    expected_url = (
        "https://openrouter.ai/api/v1/chat/completions" if byok
        else "https://api.cerebras.ai/v1/chat/completions"
    )
    assert str(request.url) == expected_url
    assert request.headers["Authorization"] == ("Bearer test-openrouter" if byok else "Bearer test-cerebras")
    payload = json.loads(request.content)
    assert payload["model"] == ("openrouter/free" if byok else "gpt-oss-120b")
    if byok:
        assert payload["reasoning"] == {"enabled": False}
        assert payload["max_tokens"] == 300
    assert "How should we respond to the flags?" in payload["messages"][-1]["content"]
    assert "Metrics=" in payload["messages"][-1]["content"]
    assert result.source == source
    assert result.fallback_reason == fallback_reason
    if source.startswith("deterministic"):
        assert result.analysis.strip()
    else:
        assert result.analysis == content


def test_health_and_sessions_and_track_geometry() -> None:
    assert client.get("/health").status_code == 200
    sessions = client.get("/sessions").json()
    assert len(sessions) >= 3
    first_sk = sessions[0]["session_key"]

    track = client.get(f"/sessions/{first_sk}/track")
    assert track.status_code == 200
    assert len(track.json()["points"]) >= 100

    timing = client.get(f"/sessions/{first_sk}/timing", params={"lap": 12})
    assert timing.status_code == 200
    body = timing.json()
    assert len(body["timing_rows"]) >= 15
    assert body["timing_rows"][0]["position"] == 1
    assert len(body["car_positions"]) >= 10


def test_telemetry_overlay_alignment_and_braking_zones() -> None:
    resp = client.get("/sessions/9472/telemetry", params={"driver_a": 1, "driver_b": 16, "lap": 5})
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["samples"]) >= 100
    assert data["source"] == "local_parquet"
    assert len(data["braking_zones"]) >= 2


def test_strategy_simulator_stints_and_csv_sanitization() -> None:
    sim = client.post(
        "/strategy/simulate",
        json={
            "session_key": 9472,
            "driver_number": 1,
            "total_laps": 57,
            "base_lap_sec": 95.2,
            "pit_loss_sec": 22.8,
            "fuel_burn_gain_per_lap": 0.055,
            "stints": [
                {"compound": "SOFT", "laps": 17},
                {"compound": "HARD", "laps": 20},
                {"compound": "HARD", "laps": 20},
            ],
        },
    )
    assert sim.status_code == 200
    s_json = sim.json()
    assert len(s_json["laps"]) == 57
    assert s_json["pit_stops"] == 2

    assert sanitize_csv_cell("=CMD('calc')") == "'=CMD('calc')"
    assert sanitize_csv_cell("+SUM(A1)") == "'+SUM(A1)"
    assert sanitize_csv_cell("VER") == "VER"


def test_ai_race_engineer_telemetry_strategy_and_stewards() -> None:
    telem = client.post(
        "/ai/race-engineer",
        json={
            "mode": "telemetry",
            "session_key": 9472,
            "driver_a": 1,
            "driver_b": 16,
            "lap_number": 5,
            "question": "Where is apex gain sharpest?",
        },
    )
    assert telem.status_code == 200
    t_body = telem.json()
    assert t_body["mode"] == "telemetry"
    assert "PIT-WALL" in t_body["radio_call"]
    assert len(t_body["key_metrics"]) >= 3

    strat = client.post(
        "/ai/race-engineer",
        json={
            "mode": "strategy",
            "session_key": 9472,
            "driver_a": 1,
            "stints": [{"compound": "SOFT", "laps": 16}, {"compound": "HARD", "laps": 41}],
        },
    )
    assert strat.status_code == 200
    assert "BOX" in strat.json()["radio_call"] or "EXTEND" in strat.json()["radio_call"]

    stew = client.post(
        "/ai/race-engineer",
        json={"mode": "stewards", "session_key": 9558},
    )
    assert stew.status_code == 200
    assert "RACE CONTROL" in stew.json()["radio_call"]

    bad = client.post("/ai/race-engineer", json={"mode": "telemetry", "session_key": 999999})
    assert bad.status_code == 404


def test_ssrf_openf1_pinning_blocks_internal_hosts() -> None:
    assert validate_openf1_url("https://api.openf1.org/v1/sessions").startswith("https://")
    with pytest.raises(ValueError):
        validate_openf1_url("http://169.254.169.254/latest/meta-data/")
    with pytest.raises(ValueError):
        validate_openf1_url("https://evil.example.com/v1/sessions")
    with pytest.raises(ValueError):
        validate_openf1_url("https://api.openf1.org/admin")


def test_engineer_resolves_alonso_outside_the_selected_pair() -> None:
    result = client.post("/ai/race-engineer", json={
        "session_key": 9472, "mode": "telemetry", "lap_number": 5,
        "driver_a": 1, "driver_b": 16, "question": "¿Cómo va Alonso?",
    })
    assert result.status_code == 200
    evidence = result.json()["key_metrics"][0]
    assert "ALO" in evidence and "L5" in evidence and "S1/S2/S3" in evidence


def test_missing_channels_never_relabel_another_driver(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_store().settings, "data_mode", "offline")
    monkeypatch.setattr(get_store(), "_redis", None)
    body = client.get("/sessions/9472/telemetry", params={"driver_a": 14, "driver_b": 1, "lap": 5}).json()
    assert body["driver_a"]["name_acronym"] == "ALO" and body["lap_time_a"]
    assert body["source"] == "timing_only"
    assert body["samples"] == [] and body["braking_zones"] == []
