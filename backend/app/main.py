import asyncio
import csv
import io
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

from app import database
from app.auth import authenticate, require_admin
from app.config import settings
from app.schemas import ExperimentRequest, LoginRequest, SimulationRequest
from app.simulation import simulator

@asynccontextmanager
async def lifespan(_: FastAPI):
    database.initialize()
    yield


app = FastAPI(
    title="RuView Educational WiFi Sensing",
    description="Local educational demonstration of synthetic CSI-like signal processing.",
    version="0.1.0",
    lifespan=lifespan,
)
experiment_start_sequences: dict[int, int] = {}


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "processing": "ready", "local_only": settings.local_only}


@app.post("/api/auth/login")
def login(request: LoginRequest) -> dict:
    return {"token": authenticate(request.password), "token_type": "bearer"}


@app.get("/api/sensors", dependencies=[Depends(require_admin)])
def sensors() -> dict:
    return {
        "sensors": [
            {
                "id": "simulation-01",
                "name": "Software simulator",
                "mode": "simulation",
                "connected": simulator.status()["running"],
                "data_status": "generating" if simulator.status()["running"] else "stopped",
            },
            {
                "id": "live-source",
                "name": "ESP32-S3 compatible source",
                "mode": "live",
                "connected": False,
                "available": settings.live_source_enabled,
                "data_status": "not configured",
                "message": "Live CSI adapter is unavailable until a compatible, validated source is configured.",
            },
        ]
    }


@app.get("/api/simulation/status", dependencies=[Depends(require_admin)])
def simulation_status() -> dict:
    return simulator.status()


@app.post("/api/simulation/start", dependencies=[Depends(require_admin)])
def simulation_start(request: SimulationRequest) -> dict:
    simulator.start(request.condition)
    return {"status": "running", **simulator.status()}


@app.post("/api/simulation/stop", dependencies=[Depends(require_admin)])
def simulation_stop() -> dict:
    simulator.stop()
    return {"status": "stopped", **simulator.status()}


@app.get("/api/signals/latest", dependencies=[Depends(require_admin)])
def latest_signal() -> dict:
    latest = simulator.latest()
    if not latest:
        raise HTTPException(status_code=409, detail="No signal samples yet; start the simulation first.")
    return latest


@app.get("/api/presence", dependencies=[Depends(require_admin)])
def presence() -> dict:
    sample = simulator.latest()
    if not sample:
        raise HTTPException(status_code=409, detail="No signal estimates yet; start the simulation first.")
    return {
        "estimate": sample["presence"],
        "confidence": sample["presence_confidence"],
        "experimental": True,
        "source": "synthetic",
        "method": sample["processing"],
    }


@app.get("/api/motion", dependencies=[Depends(require_admin)])
def motion() -> dict:
    sample = simulator.latest()
    if not sample:
        raise HTTPException(status_code=409, detail="No motion estimates yet; start the simulation first.")
    return {
        "classification": sample["motion"],
        "experimental": True,
        "source": "synthetic",
        "method": sample["processing"],
    }


@app.post("/api/experiments", dependencies=[Depends(require_admin)])
def start_experiment(request: ExperimentRequest) -> dict:
    if request.mode == "live":
        if not request.consent_confirmed:
            raise HTTPException(status_code=400, detail="Explicit participant consent is required.")
        if not settings.live_source_enabled:
            raise HTTPException(status_code=503, detail="Live sensing is unavailable; configure a validated local CSI source.")
        raise HTTPException(status_code=501, detail="The configured live-source adapter is not implemented.")
    simulator.start()
    record = database.create_experiment(request.label, request.mode, datetime.now(timezone.utc).isoformat())
    experiment_start_sequences[record["id"]] = simulator.latest().get("sequence", -1) + 1
    return record


@app.post("/api/experiments/{experiment_id}/stop", dependencies=[Depends(require_admin)])
def stop_experiment(experiment_id: int) -> dict:
    latest = simulator.latest()
    start_sequence = experiment_start_sequences.pop(experiment_id, latest.get("sequence", -1) + 1)
    record = database.finish_experiment(
        experiment_id,
        datetime.now(timezone.utc).isoformat(),
        max(0, latest.get("sequence", -1) + 1 - start_sequence),
    )
    if not record:
        raise HTTPException(status_code=404, detail="Experiment not found.")
    simulator.stop()
    return record


@app.get("/api/experiments", dependencies=[Depends(require_admin)])
def experiments() -> dict:
    return {"experiments": database.list_experiments()}


@app.get("/api/experiments/export", dependencies=[Depends(require_admin)])
def export_experiments() -> StreamingResponse:
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=["id", "label", "mode", "started_at", "ended_at", "sample_count", "status"])
    writer.writeheader()
    writer.writerows(database.list_experiments())
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="ruview-experiments.csv"'},
    )


@app.delete("/api/experiments", dependencies=[Depends(require_admin)])
def delete_experiments() -> dict:
    deleted = database.delete_experiments()
    return {"deleted": deleted}


@app.websocket("/api/ws/stream")
async def stream(websocket: WebSocket) -> None:
    token = websocket.query_params.get("token", "")
    try:
        require_admin(f"Bearer {token}")
    except HTTPException:
        await websocket.close(code=1008, reason="Admin login required.")
        return
    await websocket.accept()
    try:
        while True:
            if simulator.status()["running"]:
                await websocket.send_json(simulator.sample())
            await asyncio.sleep(0.75)
    except WebSocketDisconnect:
        return
