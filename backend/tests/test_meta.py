"""Tests for GET /meta endpoint."""

from fastapi.testclient import TestClient

from backend.api.main import app

client = TestClient(app)


def test_meta() -> None:
    response = client.get("/api/v1/meta")
    assert response.status_code == 200
    data = response.json()

    # Check structure matches API-CONTRACT.md
    assert "model" in data
    assert "params_schema_version" in data
    assert "rainfall_range" in data
    assert "thresholds" in data
    assert "bounds" in data
    assert "max_points" in data

    # Model info
    assert data["model"]["kind"] in ("stub", "model")
    assert "version" in data["model"]
    assert data["model"]["is_stub"] is True  # stub is default

    # Params schema version
    assert data["params_schema_version"] == "0.1.0-provisional"

    # Rainfall range
    assert data["rainfall_range"]["min"] == 0
    assert data["rainfall_range"]["max"] == 150
    assert data["rainfall_range"]["unit"] == "mm/h"

    # Thresholds
    assert data["thresholds"]["metric"] == "overflow_rate_m3s"
    assert data["thresholds"]["unit"] == "m3/s"
    assert data["thresholds"]["warning_from"] == 0.001
    assert data["thresholds"]["flood_from"] == 0.05
    assert data["thresholds"]["provisional"] is True

    # Bounds (Bali)
    assert data["bounds"]["south"] == -8.95
    assert data["bounds"]["north"] == -8.0
    assert data["bounds"]["west"] == 114.4
    assert data["bounds"]["east"] == 115.75

    # Max points
    assert data["max_points"] == 20