from __future__ import annotations

from functools import lru_cache

from fastapi import FastAPI, Header, HTTPException, Query, Request, Response
from prometheus_fastapi_instrumentator import Instrumentator

from app.config import Settings, get_settings
from app.models import (
    DriverInfo,
    RaceControlEvent,
    RaceEngineerRequest,
    RaceEngineerResponse,
    SessionSummary,
    SessionSyncRequest,
    SessionSyncResponse,
    StintsResponse,
    StrategySimulationRequest,
    StrategySimulationResponse,
    TelemetryOverlayResponse,
    TimingSnapshotResponse,
    TrackGeometry,
    WeatherPoint,
)
from app.services.ai_race_engineer import AiRaceEngineerService
from app.services.telemetry_store import TelemetryStoreService

app = FastAPI(
    title="F1 Race Control Engine",
    version="0.1.0",
    description="OpenF1 historical timing, distance-aligned 3.7Hz telemetry, pit strategy & AI Race Engineer engine",
)
Instrumentator().instrument(app).expose(app, include_in_schema=False)


@lru_cache
def get_store() -> TelemetryStoreService:
    settings: Settings = get_settings()
    return TelemetryStoreService(settings)


@lru_cache
def get_ai_engineer() -> AiRaceEngineerService:
    return AiRaceEngineerService(settings=get_settings(), store=get_store())


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "UP", "service": "f1-race-control-engine"}


@app.get("/sessions", response_model=list[SessionSummary])
def list_sessions() -> list[SessionSummary]:
    return get_store().list_sessions()


@app.get("/sessions/{session_key}/drivers", response_model=list[DriverInfo])
def list_drivers(session_key: int) -> list[DriverInfo]:
    try:
        return get_store().get_drivers(session_key)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/sessions/{session_key}/track", response_model=TrackGeometry)
def get_track(session_key: int) -> TrackGeometry:
    try:
        return get_store().get_track_geometry(session_key)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/sessions/{session_key}/timing", response_model=TimingSnapshotResponse)
def get_timing(session_key: int, lap: int = Query(default=15, ge=1, le=90)) -> TimingSnapshotResponse:
    try:
        return get_store().get_timing_snapshot(session_key, lap)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/sessions/{session_key}/telemetry", response_model=TelemetryOverlayResponse)
def get_telemetry(
    session_key: int,
    driver_a: int = Query(default=1),
    driver_b: int = Query(default=16),
    lap: int = Query(default=5, ge=1, le=90),
) -> TelemetryOverlayResponse:
    try:
        return get_store().get_telemetry_overlay(session_key, driver_a, driver_b, lap)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/sessions/{session_key}/stints", response_model=StintsResponse)
def get_stints(session_key: int) -> StintsResponse:
    try:
        return get_store().get_stints_and_pits(session_key)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/sessions/{session_key}/race-control", response_model=list[RaceControlEvent])
def get_race_control(session_key: int) -> list[RaceControlEvent]:
    return get_store().get_race_control(session_key)


@app.get("/sessions/{session_key}/weather", response_model=list[WeatherPoint])
def get_weather(session_key: int) -> list[WeatherPoint]:
    return get_store().get_weather(session_key)


@app.post("/strategy/simulate", response_model=StrategySimulationResponse)
def simulate_strategy(req: StrategySimulationRequest) -> StrategySimulationResponse:
    return get_store().simulate_strategy(req)


@app.get("/export/timing.csv")
def export_timing_csv(session_key: int = Query(default=9472), lap: int = Query(default=57, ge=1, le=90)) -> Response:
    try:
        content = get_store().export_timing_csv(session_key, lap)
        return Response(
            content=content,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="f1_timing_{session_key}_lap{lap}.csv"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.post("/ingest/session", response_model=SessionSyncResponse)
def ingest_session(req: SessionSyncRequest) -> SessionSyncResponse:
    try:
        return get_store().sync_live_session_metadata(req.session_key)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/ai/race-engineer", response_model=RaceEngineerResponse)
async def ai_race_engineer(
    req: RaceEngineerRequest,
    request: Request,
    x_openrouter_key: str | None = Header(default=None),
) -> RaceEngineerResponse:
    if x_openrouter_key and not req.byok_api_key:
        req.byok_api_key = x_openrouter_key
    ip = request.client.host if request.client else "local"
    try:
        return await get_ai_engineer().advise(req, client_ip=ip)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
