"""Tests for the worker orchestration. Firestore is replaced by an in-memory store."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import pytest

from backend.core.model_predictor import DEFAULT_MODEL_PATH, ModelPredictor
from backend.core.predictor import ModelInfo, StubPredictor
from backend.core.schema import get_params_schema
from backend.core.site_profile import (
    OutOfRangeFeature,
    PredictionState,
    RainSummary,
    SitePrediction,
)
from backend.core.status import Thresholds
from backend.tests.test_model_predictor import (
    IN_DOMAIN_SITE_PROFILE,
    IN_DOMAIN_STATIC_PARAMS,
    SAMPLE_HOURLY_SHORT_3H,
)
from backend.worker.open_meteo import (
    HourlyRainfallSeries,
    OpenMeteoRequestError,
    RainfallReading,
)
from backend.worker.run import run_worker
from backend.worker.store import PointRecord

HAS_MODEL_BUNDLE = DEFAULT_MODEL_PATH.is_file()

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


class FakeHourlyRainfallSource:
    def __init__(
        self,
        hourly: tuple[float, ...] = (0.0, 2.0, 0.0),
        *,
        observed_at: datetime = OBSERVED_AT,
        failing_latitudes: set[float] | None = None,
    ) -> None:
        self._hourly = hourly
        self._observed_at = observed_at
        self._failing = failing_latitudes or set()
        self.calls: list[tuple[float, float]] = []

    def fetch_hourly_rainfall(self, lat: float, lng: float) -> HourlyRainfallSeries:
        self.calls.append((lat, lng))
        if lat in self._failing:
            raise OpenMeteoRequestError("network down")
        return HourlyRainfallSeries(
            hourly_mm_h=self._hourly,
            observed_at=self._observed_at,
            latitude=lat,
            longitude=lng,
        )


class _ModelStatePredictor:
    """Fake v5.2 predictor returning an explicit non-ok prediction state."""

    def __init__(self, state: PredictionState) -> None:
        self._state = state
        self.calls: list[dict[str, Any]] = []

    @property
    def model_info(self) -> ModelInfo:
        return ModelInfo(kind="model", version="test-model-v1", is_stub=False)

    def predict_site(
        self,
        static_params: Mapping[str, float],
        rainfall_intensity: float,
        *,
        site_profile: Mapping[str, object] | None = None,
        hourly_rainfall_mm: Sequence[float] | None = None,
        site_id: str = "SITE",
        lat: float | None = None,
        lng: float | None = None,
        thresholds: Thresholds | None = None,
    ) -> SitePrediction:
        series = [float(value) for value in (hourly_rainfall_mm or [])]
        self.calls.append(
            {
                "site_id": site_id,
                "rainfall_intensity": rainfall_intensity,
                "hourly_rainfall_mm": series,
                "site_profile": site_profile,
                "lat": lat,
                "lng": lng,
                "thresholds": thresholds,
            }
        )
        features: tuple[OutOfRangeFeature, ...] = ()
        if self._state == "out_of_range":
            features = (
                OutOfRangeFeature(
                    junction_id="J1",
                    feature="durasi_hujan_jam",
                    value=4.0,
                    training_range=(6.0, 6.0),
                ),
            )
        return SitePrediction(
            overflow_rate_m3s=0.0,
            status="unknown",
            prediction_state=self._state,
            rain_summary=RainSummary(
                durasi_hujan_jam=4.0,
                hujan_puncak_60m_mm_jam=max(series, default=0.0),
                total_hujan_mm=sum(series),
                posisi_puncak_hujan_norm=0.0,
                koef_var_intensitas_hujan=0.8,
                source="hourly_series",
            ),
            out_of_range_features=features,
        )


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


def test_out_of_range_model_outcome_is_recorded_as_unknown_not_a_run_failure() -> None:
    store = FakeStore([_point("p1", lat=-8.65), _point("p2", lat=-8.66)])
    source = FakeHourlyRainfallSource(hourly=(0.0, 2.0, 0.0))
    predictor = _ModelStatePredictor("out_of_range")

    report = run_worker(store, source, predictor, now=lambda: NOW)

    assert report.worker_status == "ok"
    assert len(report.succeeded) == 2
    assert report.failed == ()
    assert [outcome.prediction_state for outcome in report.outcomes] == [
        "out_of_range",
        "out_of_range",
    ]
    assert len(store.predictions) == 2
    for entry in store.predictions:
        assert entry["status"] == "unknown"
        assert entry["prediction_state"] == "out_of_range"
        assert entry["overflow_rate_m3s"] == 0.0
        assert entry["rainfall_intensity"] == pytest.approx(2.0)
        assert entry["model_version"] == "test-model-v1"
        assert entry["is_stub"] is False
        assert entry["observed_at"] == OBSERVED_AT
        assert entry["updated_at"] == NOW
        assert entry["rain_summary"].durasi_hujan_jam == 4.0
        assert entry["rain_summary"].source == "hourly_series"
        features = entry["out_of_range_features"]
        assert features is not None and len(features) == 1
        assert features[0].feature == "durasi_hujan_jam"
        assert features[0].training_range == (6.0, 6.0)
        assert entry["junctions"] is None
        assert entry["priority_order"] is None
    assert store.meta is not None
    assert store.meta["worker_status"] == "ok"
    assert [call["hourly_rainfall_mm"] for call in predictor.calls] == [
        [0.0, 2.0, 0.0],
        [0.0, 2.0, 0.0],
    ]


def test_no_rain_model_outcome_is_recorded_as_unknown() -> None:
    store = FakeStore([_point("p1")])
    source = FakeHourlyRainfallSource(hourly=(0.0,) * 24, observed_at=OBSERVED_AT)
    predictor = _ModelStatePredictor("no_rain")

    report = run_worker(store, source, predictor, now=lambda: NOW)

    assert report.worker_status == "ok"
    assert report.outcomes[0].prediction_state == "no_rain"
    assert report.outcomes[0].status == "unknown"
    entry = store.predictions[0]
    assert entry["status"] == "unknown"
    assert entry["prediction_state"] == "no_rain"
    assert entry["overflow_rate_m3s"] == 0.0
    assert entry["rainfall_intensity"] == 0.0
    assert entry["out_of_range_features"] is None
    assert store.meta is not None
    assert store.meta["worker_status"] == "ok"


def test_out_of_range_point_and_network_failure_make_the_run_partial() -> None:
    store = FakeStore([_point("p1", lat=-8.65), _point("p2", lat=-8.66)])
    source = FakeHourlyRainfallSource(failing_latitudes={-8.66})
    predictor = _ModelStatePredictor("out_of_range")

    report = run_worker(store, source, predictor, now=lambda: NOW)

    assert report.worker_status == "partial"
    assert [outcome.point_id for outcome in report.succeeded] == ["p1"]
    assert [outcome.point_id for outcome in report.failed] == ["p2"]
    assert "network down" in (report.failed[0].error or "")
    assert [entry["point_id"] for entry in store.predictions] == ["p1"]
    assert store.meta is not None
    assert store.meta["worker_status"] == "partial"


@pytest.mark.skipif(not HAS_MODEL_BUNDLE, reason="Local v5.2 model bundle not present")
def test_worker_with_real_model_records_short_rain_as_out_of_range() -> None:
    point = PointRecord(
        id="p-real",
        name="In-domain test point",
        lat=-8.7,
        lng=115.2,
        params=dict(IN_DOMAIN_STATIC_PARAMS),
        is_demo=True,
        is_stub=False,
        site_profile=IN_DOMAIN_SITE_PROFILE,
    )
    store = FakeStore([point])
    source = FakeHourlyRainfallSource(
        hourly=tuple(SAMPLE_HOURLY_SHORT_3H),
        observed_at=OBSERVED_AT,
    )
    predictor = ModelPredictor(architecture="B_shared")

    report = run_worker(store, source, predictor, now=lambda: NOW)

    assert report.worker_status == "ok"
    assert report.failed == ()
    assert report.outcomes[0].prediction_state == "out_of_range"
    assert report.outcomes[0].status == "unknown"
    entry = store.predictions[0]
    assert entry["status"] == "unknown"
    assert entry["prediction_state"] == "out_of_range"
    assert entry["overflow_rate_m3s"] == 0.0
    assert entry["is_stub"] is False
    assert entry["rain_summary"].durasi_hujan_jam == 3.0
    assert any(
        feature.feature == "durasi_hujan_jam"
        for feature in entry["out_of_range_features"]
    )
    assert store.meta is not None
    assert store.meta["worker_status"] == "ok"
