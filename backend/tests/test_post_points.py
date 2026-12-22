"""Tests for POST /points endpoint and security helpers (M4-01)."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient

from backend.api.main import app
from backend.api.routes.points import get_rainfall_source
from backend.api.security import SlidingWindowRateLimiter, get_points_rate_limiter
from backend.core.points_repository import (
    READING_SOURCE_ADD_POINT,
    FirestorePointsRepository,
    PointSummary,
    _MockPointsRepository,
    get_points_repository,
)
from backend.worker.open_meteo import OpenMeteoRequestError, RainfallReading

ADMIN_PASSCODE = "super-secret-passcode-123"
OBSERVED_AT = datetime(2026, 12, 21, 3, 0, 0, tzinfo=UTC)

VALID_PARAMS: dict[str, float] = {
    "land_slope": 1.5,
    "catchment_area": 2.0,
    "channel_width": 0.7,
    "channel_roughness": 0.025,
    "channel_depth": 0.8,
    "imperviousness": 65.0,
}

VALID_PAYLOAD: dict[str, Any] = {
    "name": "  Jl. Example - Point 7  ",
    "lat": -8.66,
    "lng": 115.22,
    "params": VALID_PARAMS,
}

VALID_SITE_PROFILE: dict[str, Any] = {
    "jenis_material": 1,
    "geometry_by_conduit": {
        cid: {
            "shape": "RECT_OPEN",
            "tinggi": 1.0,
            "lebar": 1.2,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        }
        for cid in ("C1", "C2", "C3", "C4")
    },
    "manning_by_conduit": {"C1": 0.025, "C2": 0.025, "C3": 0.025, "C4": 0.025},
    "conduits": {cid: {"s0": 0.003, "length_m": 120.0} for cid in ("C1", "C2", "C3", "C4")},
    "subcatchments": {
        sid: {
            "area_ha": 5.5,
            "impervious_percent": 65.0,
            "slope_percent": 1.5,
            "flow_length_m": 120.0,
        }
        for sid in ("S1", "S2", "S3", "S4")
    },
}


class _FakeRainfallSource:
    def __init__(self, rainfall_mm_h: float = 25.0, error: Exception | None = None) -> None:
        self._rainfall = rainfall_mm_h
        self._error = error

    def fetch_current_rainfall(self, lat: float, lng: float) -> RainfallReading:
        if self._error is not None:
            raise self._error
        return RainfallReading(
            rainfall_intensity_mm_h=self._rainfall,
            observed_at=OBSERVED_AT,
            latitude=lat,
            longitude=lng,
        )


def _setup_overrides(
    repo: _MockPointsRepository,
    *,
    rainfall: _FakeRainfallSource | None = None,
    limiter: SlidingWindowRateLimiter | None = None,
) -> tuple[TestClient, SlidingWindowRateLimiter]:
    active_limiter = limiter or SlidingWindowRateLimiter(max_requests=10, window_seconds=3600.0)
    active_rainfall = rainfall or _FakeRainfallSource()
    app.dependency_overrides[get_points_repository] = lambda: repo
    app.dependency_overrides[get_points_rate_limiter] = lambda: active_limiter
    app.dependency_overrides[get_rainfall_source] = lambda: active_rainfall
    return TestClient(app), active_limiter


@pytest.fixture(autouse=True)
def _clean_overrides() -> Any:
    yield
    app.dependency_overrides.clear()


def test_create_point_success_writes_latest_and_first_reading(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    monkeypatch.setenv("MAX_POINTS", "20")
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo, rainfall=_FakeRainfallSource(rainfall_mm_h=30.0))

    response = client.post(
        "/api/v1/points",
        json=VALID_PAYLOAD,
        headers={"X-Admin-Passcode": ADMIN_PASSCODE},
    )

    assert response.status_code == 201
    data = response.json()
    assert data["id"] == "mock-point-1"
    point = data["point"]
    assert point["id"] == data["id"]
    assert point["name"] == "Jl. Example - Point 7"
    assert point["lat"] == -8.66
    assert point["lng"] == 115.22
    assert point["is_active"] is True
    assert point["is_demo"] is False
    assert point["is_stub"] is False
    assert point["created_at"].endswith("Z")
    assert point["latest"]["rainfall_intensity"] == 30.0
    assert point["latest"]["model_version"] == "stub-0"
    assert point["latest"]["is_stub"] is True
    assert point["latest"]["status"] in ("safe", "warning", "flood")

    assert len(repo.created_readings) == 1
    reading_point_id, reading = repo.created_readings[0]
    assert reading_point_id == data["id"]
    assert reading.t == OBSERVED_AT
    assert reading.rainfall_intensity == 30.0
    assert reading.overflow_rate_m3s == point["latest"]["overflow_rate_m3s"]
    assert reading.status == point["latest"]["status"]
    assert reading.is_stub is True
    assert reading.source == READING_SOURCE_ADD_POINT


@pytest.mark.parametrize(
    ("env_passcode", "header"),
    [
        (ADMIN_PASSCODE, None),
        (ADMIN_PASSCODE, ""),
        (ADMIN_PASSCODE, "wrong-passcode"),
        ("", ADMIN_PASSCODE),
    ],
)
def test_create_point_rejects_unauthorized(
    monkeypatch: pytest.MonkeyPatch,
    env_passcode: str,
    header: str | None,
) -> None:
    if env_passcode:
        monkeypatch.setenv("ADMIN_PASSCODE", env_passcode)
    else:
        monkeypatch.delenv("ADMIN_PASSCODE", raising=False)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo)
    headers = {"X-Admin-Passcode": header} if header is not None else {}

    response = client.post("/api/v1/points", json=VALID_PAYLOAD, headers=headers)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
    assert repo.get_active_points() == ()


def test_create_point_rate_limited_and_recovers_after_window(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    now = [100.0]
    limiter = SlidingWindowRateLimiter(max_requests=2, window_seconds=3600.0, clock=lambda: now[0])
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo, limiter=limiter)
    headers = {"X-Admin-Passcode": ADMIN_PASSCODE}

    assert client.post("/api/v1/points", json=VALID_PAYLOAD, headers=headers).status_code == 201
    assert client.post("/api/v1/points", json=VALID_PAYLOAD, headers=headers).status_code == 201

    limited = client.post("/api/v1/points", json=VALID_PAYLOAD, headers=headers)
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "rate_limited"

    # Advance past the 1-hour sliding window
    now[0] += 3601.0
    assert client.post("/api/v1/points", json=VALID_PAYLOAD, headers=headers).status_code == 201


def test_create_point_enforces_max_points_cap(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    monkeypatch.setenv("MAX_POINTS", "1")
    existing = PointSummary(
        id="existing-1",
        name="Existing Point",
        lat=-8.65,
        lng=115.21,
        params=VALID_PARAMS,
        is_demo=True,
        is_stub=True,
        created_at=OBSERVED_AT,
        latest=None,
    )
    repo = _MockPointsRepository(points=(existing,))
    client, _ = _setup_overrides(repo)

    response = client.post(
        "/api/v1/points",
        json=VALID_PAYLOAD,
        headers={"X-Admin-Passcode": ADMIN_PASSCODE},
    )

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "point_limit_reached"


def test_create_point_rejects_out_of_bounds_coordinates(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo)

    response = client.post(
        "/api/v1/points",
        json={**VALID_PAYLOAD, "lat": -6.2, "lng": 106.8},  # Jakarta, outside Bali
        headers={"X-Admin-Passcode": ADMIN_PASSCODE},
    )

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "out_of_bounds"
    assert error["fields"] == {"lat": "out_of_bounds", "lng": "out_of_bounds"}


def test_create_point_rejects_blank_name(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo)

    response = client.post(
        "/api/v1/points",
        json={**VALID_PAYLOAD, "name": "   "},
        headers={"X-Admin-Passcode": ADMIN_PASSCODE},
    )

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "validation_error"
    assert error["fields"] == {"name": "required"}


def test_create_point_validates_params_against_shared_schema(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo)
    headers = {"X-Admin-Passcode": ADMIN_PASSCODE}

    # Out of range
    bad_range = {**VALID_PARAMS, "land_slope": 999.0}
    resp = client.post(
        "/api/v1/points",
        json={**VALID_PAYLOAD, "params": bad_range},
        headers=headers,
    )
    assert resp.status_code == 422
    error = resp.json()["error"]
    assert error["code"] == "validation_error"
    assert error["fields"] == {"params.land_slope": "out_of_range"}

    # Missing key + unknown key
    bad_keys = {k: v for k, v in VALID_PARAMS.items() if k != "imperviousness"}
    bad_keys["unexpected_param"] = 1.0
    resp_keys = client.post(
        "/api/v1/points",
        json={**VALID_PAYLOAD, "params": bad_keys},
        headers=headers,
    )
    assert resp_keys.status_code == 422
    fields = resp_keys.json()["error"]["fields"]
    assert fields["params.imperviousness"] == "required"
    assert fields["params.unexpected_param"] == "unknown_field"


def test_create_point_rejects_channel_roughness_outside_model_range(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo)
    headers = {"X-Admin-Passcode": ADMIN_PASSCODE}

    for bad_value in (0.0249, 0.0252):
        response = client.post(
            "/api/v1/points",
            json={
                **VALID_PAYLOAD,
                "params": {**VALID_PARAMS, "channel_roughness": bad_value},
            },
            headers=headers,
        )
        assert response.status_code == 422
        error = response.json()["error"]
        assert error["code"] == "validation_error"
        assert error["fields"] == {"params.channel_roughness": "out_of_range"}
    assert repo.get_active_points() == ()


def test_create_point_validates_optional_site_profile(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo)
    headers = {"X-Admin-Passcode": ADMIN_PASSCODE}

    ok_resp = client.post(
        "/api/v1/points",
        json={**VALID_PAYLOAD, "site_profile": VALID_SITE_PROFILE},
        headers=headers,
    )
    assert ok_resp.status_code == 201
    stored = repo.get_active_points()[0]
    assert stored.site_profile is not None
    assert stored.site_profile["jenis_material"] == 1

    bad_profile = {**VALID_SITE_PROFILE, "manning_by_conduit": {"C1": 0.025}}
    bad_resp = client.post(
        "/api/v1/points",
        json={**VALID_PAYLOAD, "site_profile": bad_profile},
        headers=headers,
    )
    assert bad_resp.status_code == 422
    error = bad_resp.json()["error"]
    assert error["code"] == "validation_error"
    assert any(key.startswith("site_profile.") for key in error["fields"])


def test_create_point_open_meteo_error_still_creates_without_latest(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(
        repo,
        rainfall=_FakeRainfallSource(error=OpenMeteoRequestError("timeout")),
    )

    response = client.post(
        "/api/v1/points",
        json=VALID_PAYLOAD,
        headers={"X-Admin-Passcode": ADMIN_PASSCODE},
    )

    assert response.status_code == 201
    point = response.json()["point"]
    assert "latest" not in point
    assert repo.created_readings == []


def test_create_point_out_of_range_initial_rainfall_does_not_extrapolate(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ADMIN_PASSCODE", ADMIN_PASSCODE)
    repo = _MockPointsRepository()
    client, _ = _setup_overrides(repo, rainfall=_FakeRainfallSource(rainfall_mm_h=250.0))

    response = client.post(
        "/api/v1/points",
        json=VALID_PAYLOAD,
        headers={"X-Admin-Passcode": ADMIN_PASSCODE},
    )

    assert response.status_code == 201
    point = response.json()["point"]
    assert "latest" not in point
    assert repo.created_readings == []


def test_firestore_repository_create_point_uses_single_atomic_batch() -> None:
    class _Ref:
        def __init__(self, path: str, doc_id: str) -> None:
            self.path = path
            self.id = doc_id

        def collection(self, name: str) -> _Col:
            return _Col(f"{self.path}/{name}")

    class _Col:
        def __init__(self, path: str) -> None:
            self.path = path

        def document(self) -> _Ref:
            db.counter += 1
            doc_id = f"doc-{db.counter}"
            return _Ref(f"{self.path}/{doc_id}", doc_id)

    class _Batch:
        def __init__(self) -> None:
            self.ops: list[tuple[str, str, dict[str, Any]]] = []

        def set(self, ref: _Ref, data: dict[str, Any]) -> None:
            self.ops.append(("set", ref.path, dict(data)))

        def commit(self) -> None:
            db.batches.append(tuple(self.ops))

    class _Db:
        def __init__(self) -> None:
            self.counter = 0
            self.batches: list[tuple[tuple[str, str, dict[str, Any]], ...]] = []

        def collection(self, name: str) -> _Col:
            return _Col(name)

        def batch(self) -> _Batch:
            return _Batch()

    from backend.core.points_repository import InitialReading, PointLatest

    db = _Db()
    repo = FirestorePointsRepository(cast(Any, db))
    latest = PointLatest(
        rainfall_intensity=12.0,
        overflow_rate_m3s=0.002,
        status="warning",
        updated_at=OBSERVED_AT,
        model_version="stub-0",
        is_stub=True,
    )
    reading = InitialReading(
        t=OBSERVED_AT,
        rainfall_intensity=12.0,
        overflow_rate_m3s=0.002,
        status="warning",
        model_version="stub-0",
        is_stub=True,
        source=READING_SOURCE_ADD_POINT,
    )

    summary = repo.create_point(
        name="Jl. Test",
        lat=-8.66,
        lng=115.22,
        params=VALID_PARAMS,
        created_at=OBSERVED_AT,
        latest=latest,
        initial_reading=reading,
    )

    assert summary.id == "doc-1"
    assert len(db.batches) == 1
    point_op, reading_op = db.batches[0]
    assert point_op[0] == "set"
    assert point_op[1] == "points/doc-1"
    assert point_op[2]["is_active"] is True
    assert point_op[2]["is_demo"] is False
    assert point_op[2]["is_stub"] is False
    assert point_op[2]["latest"]["status"] == "warning"
    assert reading_op[0] == "set"
    assert reading_op[1] == "points/doc-1/readings/doc-2"
    assert reading_op[2]["source"] == READING_SOURCE_ADD_POINT
    assert reading_op[2]["t"] == OBSERVED_AT
