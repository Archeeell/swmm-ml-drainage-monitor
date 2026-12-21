"""Tests for GET /points endpoint."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from backend.api.main import app
from backend.core.points_repository import (
    PointLatest,
    PointSummary,
    _MockPointsRepository,
    get_points_repository,
)

client = TestClient(app)


def test_points_with_mock_repo() -> None:
    """Test GET /points with an injected mock repository."""
    mock_repo = _MockPointsRepository(
        points=(
            PointSummary(
                id="test-point-1",
                name="Test Point 1",
                lat=-8.65,
                lng=115.21,
                params={"land_slope": 1.0, "catchment_area": 2.0},
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=PointLatest(
                    rainfall_intensity=10.0,
                    overflow_rate_m3s=0.005,
                    status="warning",
                    updated_at=datetime(2026, 12, 13, 8, 0, 0, tzinfo=UTC),
                    model_version="stub-0",
                    is_stub=True,
                ),
            ),
        )
    )

    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        response = client.get("/api/v1/points")
        assert response.status_code == 200
        data = response.json()
        assert "points" in data
        assert len(data["points"]) == 1
        point = data["points"][0]
        assert point["id"] == "test-point-1"
        assert point["name"] == "Test Point 1"
        assert point["lat"] == -8.65
        assert point["lng"] == 115.21
        assert point["params"]["land_slope"] == 1.0
        assert point["params"]["catchment_area"] == 2.0
        assert point["is_demo"] is True
        assert point["is_stub"] is True
        assert point["created_at"] == "2026-12-01T12:00:00Z"
        assert point["latest"] is not None
        assert point["latest"]["rainfall_intensity"] == 10.0
        assert point["latest"]["overflow_rate_m3s"] == 0.005
        assert point["latest"]["status"] == "warning"
        assert point["latest"]["model_version"] == "stub-0"
        assert point["latest"]["is_stub"] is True
    finally:
        app.dependency_overrides.clear()


def test_points_empty() -> None:
    """Test GET /points returns empty list when no active points."""
    mock_repo = _MockPointsRepository(points=())
    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        response = client.get("/api/v1/points")
        assert response.status_code == 200
        data = response.json()
        assert data["points"] == []
    finally:
        app.dependency_overrides.clear()


def test_points_latest_is_none() -> None:
    """Test point without latest prediction (latest is None)."""
    mock_repo = _MockPointsRepository(
        points=(
            PointSummary(
                id="new-point",
                name="New Point",
                lat=-8.5,
                lng=115.0,
                params={},
                is_demo=False,
                is_stub=False,
                created_at=datetime(2026, 12, 10, 10, 0, 0, tzinfo=UTC),
                latest=None,
            ),
        )
    )
    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        response = client.get("/api/v1/points")
        assert response.status_code == 200
        data = response.json()
        assert len(data["points"]) == 1
        assert data["points"][0]["latest"] is None
    finally:
        app.dependency_overrides.clear()