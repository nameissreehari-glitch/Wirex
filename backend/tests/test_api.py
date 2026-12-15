from fastapi.testclient import TestClient

from app.config import settings
from app.main import app


def test_health_is_public():
    with TestClient(app) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_experiment_endpoints_require_admin():
    with TestClient(app) as client:
        response = client.get("/api/experiments")
    assert response.status_code == 401


def test_live_experiment_requires_consent_and_configured_adapter(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "database_path", str(tmp_path / "test.sqlite3"))
    monkeypatch.setattr(settings, "live_source_enabled", False)
    monkeypatch.setattr(settings, "admin_password", "test-password")
    monkeypatch.setattr(settings, "auth_secret", "test-secret")
    from app.auth import authenticate
    token = authenticate("test-password")
    with TestClient(app) as client:
        no_consent = client.post(
            "/api/experiments",
            headers={"Authorization": f"Bearer {token}"},
            json={"label": "test", "mode": "live", "consent_confirmed": False},
        )
        unavailable = client.post(
            "/api/experiments",
            headers={"Authorization": f"Bearer {token}"},
            json={"label": "test", "mode": "live", "consent_confirmed": True},
        )
    assert no_consent.status_code == 400
    assert unavailable.status_code == 503


def test_simulation_experiment_can_be_exported_and_deleted(monkeypatch):
    monkeypatch.setattr(settings, "admin_password", "test-password")
    monkeypatch.setattr(settings, "auth_secret", "test-secret")
    from app.auth import authenticate
    token = authenticate("test-password")
    headers = {"Authorization": f"Bearer {token}"}
    with TestClient(app) as client:
        started = client.post(
            "/api/experiments",
            headers=headers,
            json={"label": "Synthetic run", "mode": "simulation"},
        )
        experiment_id = started.json()["id"]
        stopped = client.post(f"/api/experiments/{experiment_id}/stop", headers=headers)
        exported = client.get("/api/experiments/export", headers=headers)
        deleted = client.delete("/api/experiments", headers=headers)
        records = client.get("/api/experiments", headers=headers)
    assert started.status_code == 200
    assert stopped.json()["status"] == "stopped"
    assert stopped.json()["sample_count"] >= 0
    assert "Synthetic run" in exported.text
    assert deleted.json()["deleted"] == 1
    assert records.json()["experiments"] == []


def test_authenticated_websocket_streams_synthetic_samples(monkeypatch):
    monkeypatch.setattr(settings, "admin_password", "test-password")
    monkeypatch.setattr(settings, "auth_secret", "test-secret")
    from app.auth import authenticate
    from app.simulation import simulator
    token = authenticate("test-password")
    simulator.start("moving")
    try:
        with TestClient(app) as client:
            with client.websocket_connect(f"/api/ws/stream?token={token}") as websocket:
                sample = websocket.receive_json()
        assert sample["synthetic"] is True
        assert len(sample["amplitude"]) == 64
    finally:
        simulator.stop()
