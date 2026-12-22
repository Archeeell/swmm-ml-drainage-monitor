"""Tests for the worker orchestration. Firestore is replaced by an in-memory store."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import pytest

from backend.core.predictor import ModelInfo, StubPredictor
from backend.core.schema import get_params_schema
from backend.worker.open_meteo import OpenMeteoRequestError, RainfallReading
from backend.worker.run import run_worker
from backend.worker.store import PointRecord

NOW = datetime(2026, 12, 13, 7, 0, tzinfo=UTC)
OBSERVED_AT = datetime(2026, 12, 13, 6, 45, tzinfo=UTC)


def _params(**overrides: float) -> dict[str, float]:
    schema = get_params_schema()
    params = {spec.key: (spec.min + spec.max) / 2 for spec in schema.static}
    params.update(overrides)
    return params


def _point(
    point_id: str = "p1",
    name: str = "Point 1",
    lat: float = -8.65,
    lng: float = 115.21,
    params: dict[str, float] | None = None,
    *,
    is_demo: bool = False,
    is_stub: bool = False,
) -> PointRecord:
    return PointRecord(
        id=point_id,
        name=name,
        lat=lat,
        lng=lng,
        params=_params() if params is None else params,
        is_demo=is_demo,
        is_stub=is_stub,
    )


@dataclass
class FakeStore:
    points: list[PointRecord]
    predictions: list[dict[str, Any]] = field(default_factory=list)
    meta: dict[str, Any] | None = None

    def load_active_points(self) -> tuple[PointRecord, ...]:
        return tuple(self.points)

    def write_prediction(self, point_id: str, **kwargs: Any) -> None:
        self.predictions.append({"point_id": point_id, **kwargs})

    def write_system_meta(self, **kwargs: Any) -> None:
        self.meta = kwargs


class FakeRainfallSource:
    def __init__(
        self,
        intensity: float | dict[float, float] = 10.0,
        *,
        observed_at: datetime = OBSERVED_AT,
        failing_latitudes: set[float] | None = None,
    ) -> None:
        self._intensity = intensity
        self._observed_at = observed_at
        self._failing = failing_latitudes or set()
        self.calls: list[tuple[float, float]] = []

    def fetch_current_rainfall(self, lat: float, lng: float) -> RainfallReading:
        self.calls.append((lat, lng))
        if lat in self._failing:
            raise OpenMeteoRequestError("network down")
        value = self._intensity[lat] if isinstance(self._intensity, dict) else self._intensity
        return RainfallReading(value, self._observed_at, lat, lng)


class _BadPredictor:
    @property
    def model_info(self) -> ModelInfo:
        return ModelInfo(kind="stub", version="bad-0", is_stub=True)

    def predict(self, static_params: dict[str, float], rainfall_intensity: float) -> float:
        return -1.0


def test_writes_latest_reading_and_meta_for_each_active_point() -> None:
    store = FakeStore([_point("p1", lat=-8.65), _point("p2", lat=-8.66)])
    source = FakeRainfallSource(12.0)
    predictor = StubPredictor()

    report = run_worker(store, source, predictor, now=lambda: NOW)

    assert report.worker_status == "ok"
    assert [outcome.point_id for outcome in report.succeeded] == ["p1", "p2"]
    assert len(store.predictions) == 2
    assert source.calls == [(-8.65, 115.21), (-8.66, 115.21)]

    for entry, point in zip(store.predictions, store.points, strict=True):
        expected = predictor.predict_site(dict(point.params), 12.0)
        assert entry["point_id"] == point.id
        assert entry["rainfall_intensity"] == pytest.approx(12.0)
        assert entry["overflow_rate_m3s"] == pytest.approx(expected.overflow_rate_m3s)
        assert entry["status"] == expected.status
        assert isinstance(entry["status"], str) and entry["status"] in (
            "safe",
            "warning",
            "flood",
            "unknown",
        )
        assert entry["model_version"] == "stub-0"
        assert entry["is_stub"] is True
        assert entry["observed_at"] == OBSERVED_AT
        assert entry["updated_at"] == NOW

    assert store.meta is not None
    assert store.meta["worker_status"] == "ok"
    assert store.meta["last_worker_run"] == NOW
    assert store.meta["params_schema_version"] == get_params_schema().version
    assert store.meta["model"].kind == "stub"
    assert store.meta["model"].version == "stub-0"
    assert store.meta["model"].is_stub is True


def test_one_failing_point_does_not_block_the_others() -> None:
    store = FakeStore([_point("p1", lat=-8.65), _point("p2", lat=-8.66)])
    source = FakeRainfallSource(failing_latitudes={-8.65})

    report = run_worker(store, source, StubPredictor(), now=lambda: NOW)

    assert report.worker_status == "partial"
    assert [outcome.point_id for outcome in report.succeeded] == ["p2"]
    assert len(report.failed) == 1
    assert "network down" in (report.failed[0].error or "")
    assert [entry["point_id"] for entry in store.predictions] == ["p2"]
    assert store.meta is not None
    assert store.meta["worker_status"] == "partial"


def test_all_failures_mark_the_run_as_error_and_still_write_meta() -> None:
    store = FakeStore([_point("p1", lat=-8.65), _point("p2", lat=-8.66)])
    source = FakeRainfallSource(failing_latitudes={-8.65, -8.66})

    report = run_worker(store, source, StubPredictor(), now=lambda: NOW)

    assert report.worker_status == "error"
    assert report.succeeded == ()
    assert store.predictions == []
    assert store.meta is not None
    assert store.meta["worker_status"] == "error"


def test_invalid_static_params_are_reported_and_not_sent_to_the_model() -> None:
    params = _params()
    del params["land_slope"]
    store = FakeStore([_point("broken", params=params)])
    source = FakeRainfallSource()

    report = run_worker(store, source, StubPredictor(), now=lambda: NOW)

    assert report.worker_status == "error"
    assert "land_slope" in (report.failed[0].error or "")
    assert source.calls == []
    assert store.predictions == []


def test_rainfall_above_the_training_range_is_not_extrapolated() -> None:
    schema = get_params_schema()
    store = FakeStore([_point("p1")])
    source = FakeRainfallSource(schema.dynamic.max + 1.0)

    report = run_worker(store, source, StubPredictor(), now=lambda: NOW)

    assert report.worker_status == "error"
    assert "training range" in (report.failed[0].error or "")
    assert store.predictions == []
    assert store.meta is not None


def test_an_invalid_predictor_output_is_rejected() -> None:
    store = FakeStore([_point("p1")])

    report = run_worker(store, FakeRainfallSource(), _BadPredictor(), now=lambda: NOW)

    assert report.worker_status == "error"
    assert "invalid overflow rate" in (report.failed[0].error or "")
    assert store.predictions == []


def test_dry_run_predicts_but_writes_nothing() -> None:
    store = FakeStore([_point("p1")])

    report = run_worker(
        store,
        FakeRainfallSource(),
        StubPredictor(),
        dry_run=True,
        now=lambda: NOW,
    )

    assert report.dry_run is True
    assert report.worker_status == "ok"
    assert len(report.succeeded) == 1
    assert store.predictions == []
    assert store.meta is None


def test_no_active_points_is_a_successful_empty_run() -> None:
    store = FakeStore([])

    report = run_worker(store, FakeRainfallSource(), StubPredictor(), now=lambda: NOW)

    assert report.worker_status == "ok"
    assert report.outcomes == ()
    assert store.predictions == []
    assert store.meta is not None
    assert store.meta["worker_status"] == "ok"


def test_model_info_is_propagated_from_the_predictor() -> None:
    store = FakeStore([_point("p1")])

    report = run_worker(store, FakeRainfallSource(), StubPredictor(), now=lambda: NOW)

    assert report.model.kind == "stub"
    assert report.model.version == "stub-0"
    assert report.model.is_stub is True
    assert store.predictions[0]["model_version"] == "stub-0"
    assert store.predictions[0]["is_stub"] is True
