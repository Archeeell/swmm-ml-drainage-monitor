"""Tests for POST /predict endpoint."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient

from backend.api.main import app
from backend.core.points_repository import (
    PointSummary,
    _MockPointsRepository,
    get_points_repository,
)

client = TestClient(app)


def test_predict_within_range() -> None:
    """Test POST /predict with rainfall intensity within training range."""
    mock_repo = _MockPointsRepository(
        points=(
            PointSummary(
                id="point-1",
                name="Test Point 1",
                lat=-8.65,
                lng=115.21,
                params={
                    "land_slope": 1.5,
                    "catchment_area": 2.0,
                    "channel_width": 0.7,
                    "channel_roughness": 0.025,
                    "channel_depth": 0.8,
                    "imperviousness": 65.0,
                },
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=None,
            ),
            PointSummary(
                id="point-2",
                name="Test Point 2",
                lat=-8.66,
                lng=115.22,
                params={
                    "land_slope": 2.0,
                    "catchment_area": 1.5,
                    "channel_width": 0.6,
                    "channel_roughness": 0.025,
                    "channel_depth": 0.7,
                    "imperviousness": 70.0,
                },
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=None,
            ),
        )
    )

    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        response = client.post(
            "/api/v1/predict",
            json={"rainfall_intensity": 50.0},
        )
        assert response.status_code == 200
        data = response.json()

        # Check structure
        assert data["rainfall_intensity"] == 50.0
        assert data["out_of_range"] is False
        assert "model" in data
        assert data["model"]["kind"] == "stub"
        assert data["model"]["is_stub"] is True
        assert "computed_at" in data
        assert "predictions" in data

        # Should have predictions for both points
        assert len(data["predictions"]) == 2
        pred1 = data["predictions"][0]
        assert pred1["point_id"] == "point-1"
        assert "overflow_rate_m3s" in pred1
        assert pred1["overflow_rate_m3s"] >= 0.0
        assert pred1["status"] in ("safe", "warning", "flood", "unknown")

    finally:
        app.dependency_overrides.clear()


def test_predict_out_of_range() -> None:
    """Test POST /predict with rainfall intensity above training maximum."""
    mock_repo = _MockPointsRepository(
        points=(
            PointSummary(
                id="point-1",
                name="Test Point 1",
                lat=-8.65,
                lng=115.21,
                params={
                    "land_slope": 1.5,
                    "catchment_area": 2.0,
                    "channel_width": 0.7,
                    "channel_roughness": 0.025,
                    "channel_depth": 0.8,
                    "imperviousness": 65.0,
                },
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=None,
            ),
        )
    )

    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        # Rainfall above training max (150 mm/h)
        response = client.post(
            "/api/v1/predict",
            json={"rainfall_intensity": 200.0},
        )
        assert response.status_code == 200
        data = response.json()

        # out_of_range should be true
        assert data["rainfall_intensity"] == 200.0
        assert data["out_of_range"] is True
        assert data["model"]["kind"] == "stub"
        assert data["model"]["is_stub"] is True

        # predictions should be empty (no extrapolation)
        assert data["predictions"] == []

    finally:
        app.dependency_overrides.clear()


def test_predict_negative_rainfall() -> None:
    """Test POST /predict rejects negative rainfall intensity."""
    response = client.post(
        "/api/v1/predict",
        json={"rainfall_intensity": -10.0},
    )
    # Should return 422 validation error
    assert response.status_code == 422


def test_predict_with_point_ids_filter() -> None:
    """Test POST /predict with point_ids filter."""
    mock_repo = _MockPointsRepository(
        points=(
            PointSummary(
                id="point-a",
                name="Point A",
                lat=-8.65,
                lng=115.21,
                params={
                    "land_slope": 1.5,
                    "catchment_area": 2.0,
                    "channel_width": 0.7,
                    "channel_roughness": 0.025,
                    "channel_depth": 0.8,
                    "imperviousness": 65.0,
                },
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=None,
            ),
            PointSummary(
                id="point-b",
                name="Point B",
                lat=-8.66,
                lng=115.22,
                params={
                    "land_slope": 2.0,
                    "catchment_area": 1.5,
                    "channel_width": 0.6,
                    "channel_roughness": 0.025,
                    "channel_depth": 0.7,
                    "imperviousness": 70.0,
                },
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=None,
            ),
        )
    )

    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        # Request prediction for point-a only
        response = client.post(
            "/api/v1/predict",
            json={"rainfall_intensity": 30.0, "point_ids": ["point-a"]},
        )
        assert response.status_code == 200
        data = response.json()

        assert data["out_of_range"] is False
        assert len(data["predictions"]) == 1
        assert data["predictions"][0]["point_id"] == "point-a"

    finally:
        app.dependency_overrides.clear()


def test_predict_zero_rainfall() -> None:
    """Test POST /predict with zero rainfall (edge case, should produce zero overflow)."""
    mock_repo = _MockPointsRepository(
        points=(
            PointSummary(
                id="point-1",
                name="Test Point",
                lat=-8.65,
                lng=115.21,
                params={
                    "land_slope": 1.5,
                    "catchment_area": 2.0,
                    "channel_width": 0.7,
                    "channel_roughness": 0.025,
                    "channel_depth": 0.8,
                    "imperviousness": 65.0,
                },
                is_demo=True,
                is_stub=True,
                created_at=datetime(2026, 12, 1, 12, 0, 0, tzinfo=UTC),
                latest=None,
            ),
        )
    )

    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        response = client.post(
            "/api/v1/predict",
            json={"rainfall_intensity": 0.0},
        )
        assert response.status_code == 200
        data = response.json()

        assert data["rainfall_intensity"] == 0.0
        assert data["out_of_range"] is False
        assert len(data["predictions"]) == 1
        # Zero rainfall should produce zero or near-zero overflow
        assert data["predictions"][0]["overflow_rate_m3s"] == 0.0
        assert data["predictions"][0]["status"] == "safe"

    finally:
        app.dependency_overrides.clear()


def test_predict_empty_points() -> None:
    """Test POST /predict when no active points exist."""
    mock_repo = _MockPointsRepository(points=())

    app.dependency_overrides[get_points_repository] = lambda: mock_repo
    try:
        response = client.post(
            "/api/v1/predict",
            json={"rainfall_intensity": 50.0},
        )
        assert response.status_code == 200
        data = response.json()

        assert data["out_of_range"] is False
        assert data["predictions"] == []

    finally:
        app.dependency_overrides.clear()
