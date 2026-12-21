"""Tests for GET /health endpoints."""

from fastapi.testclient import TestClient

from backend.api.main import app

client = TestClient(app)


def test_api_v1_health() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_root_health() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_root_info() -> None:
    response = client.get("/")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["health"] == "/api/v1/health"
    assert body["meta"] == "/api/v1/meta"
