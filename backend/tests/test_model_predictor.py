"""Contract tests for the real multi-site v5.2 XGBoost ModelPredictor (M3-03)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.api.main import create_app
from backend.core.model_predictor import (
    DEFAULT_MODEL_PATH,
    ModelPredictor,
    clear_model_cache,
)
from backend.core.points_repository import (
    PointSummary,
    _MockPointsRepository,
    get_points_repository,
)
from backend.core.predictor import get_predictor
from backend.core.site_profile import (
    derive_site_profile_from_static,
    scalar_rainfall_to_hourly,
    validate_site_profile,
)

# Synthetic in-domain 4-junction site profile (NOT real Civil field data).
IN_DOMAIN_SITE_PROFILE: dict[str, object] = {
    "jenis_material": 1,
    "geometry_by_conduit": {
        "C1": {
            "shape": "RECT_OPEN",
            "tinggi": 1.0,
            "lebar": 1.2,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
        "C2": {
            "shape": "RECT_OPEN",
            "tinggi": 1.1,
            "lebar": 1.3,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
        "C3": {
            "shape": "RECT_OPEN",
            "tinggi": 1.2,
            "lebar": 1.4,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
        "C4": {
            "shape": "RECT_OPEN",
            "tinggi": 1.3,
            "lebar": 1.5,
            "talud_kiri": 0.0,
            "talud_kanan": 0.0,
        },
    },
    "manning_by_conduit": {"C1": 0.025, "C2": 0.025, "C3": 0.025, "C4": 0.025},
    "conduits": {
        "C1": {"s0": 0.004, "length_m": 120.0},
        "C2": {"s0": 0.003, "length_m": 140.0},
        "C3": {"s0": 0.0025, "length_m": 150.0},
        "C4": {"s0": 0.002, "length_m": 160.0},
    },
    "subcatchments": {
        "S1": {
            "area_ha": 5.5,
            "impervious_percent": 65.0,
            "slope_percent": 1.5,
            "flow_length_m": 120.0,
        },
        "S2": {
            "area_ha": 6.0,
            "impervious_percent": 70.0,
            "slope_percent": 1.2,
            "flow_length_m": 130.0,
        },
        "S3": {
            "area_ha": 6.5,
            "impervious_percent": 72.0,
            "slope_percent": 1.0,
            "flow_length_m": 140.0,
        },
        "S4": {
            "area_ha": 7.0,
            "impervious_percent": 75.0,
            "slope_percent": 0.8,
            "flow_length_m": 150.0,
        },
    },
}

IN_DOMAIN_STATIC_PARAMS: dict[str, float] = {
    "land_slope": 1.5,
    "catchment_area": 5.5,
    "channel_width": 1.2,
    "channel_roughness": 0.025,
    "channel_depth": 1.0,
    "imperviousness": 65.0,
}

SAMPLE_HOURLY_6H = [0.0, 4.0, 12.0, 45.0, 30.0, 16.0, 8.0] + [0.0] * 17
SAMPLE_HOURLY_SHORT_3H = [0.0, 5.0, 15.0, 10.0] + [0.0] * 20

HAS_BUNDLE = DEFAULT_MODEL_PATH.is_file()


def test_scalar_rainfall_to_hourly_contract() -> None:
    dry = scalar_rainfall_to_hourly(0.0)
    assert len(dry) == 24
    assert all(v == 0.0 for v in dry)

    storm = scalar_rainfall_to_hourly(50.0)
    assert len(storm) == 24
    assert max(storm) == 50.0
    assert sum(1 for v in storm if v > 0.1) == 6

    with pytest.raises(ValueError, match="non-negative"):
        scalar_rainfall_to_hourly(-1.0)


def test_validate_and_derive_site_profile() -> None:
    validated = validate_site_profile(IN_DOMAIN_SITE_PROFILE)
    assert set(validated["geometry_by_conduit"]) == {"C1", "C2", "C3", "C4"}
    assert set(validated["subcatchments"]) == {"S1", "S2", "S3", "S4"}

    derived = derive_site_profile_from_static(IN_DOMAIN_STATIC_PARAMS)
    assert validate_site_profile(derived)["manning_by_conduit"]["C1"] == 0.025

    broken = dict(IN_DOMAIN_SITE_PROFILE)
    broken["manning_by_conduit"] = {"C1": 0.025}
    with pytest.raises(ValueError):
        validate_site_profile(broken)


def test_get_predictor_rejects_unknown_kind(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MODEL_KIND", "does_not_exist")
    with pytest.raises(ValueError, match="Unsupported MODEL_KIND"):
        get_predictor()


@pytest.mark.skipif(not HAS_BUNDLE, reason="Local v5.2 model bundle not present")
def test_model_predictor_loads_once_via_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_model_cache()
    monkeypatch.setenv("MODEL_KIND", "model")
    monkeypatch.setenv("MODEL_PATH", str(DEFAULT_MODEL_PATH))
    monkeypatch.setenv("MODEL_ARCHITECTURE", "B_shared")

    first = get_predictor()
    second = get_predictor()
    assert first is second
    assert isinstance(first, ModelPredictor)
    assert first.model_info.kind == "model"
    assert first.model_info.is_stub is False
    assert first.model_info.architecture == "B_shared"
    assert first.model_info.version == "v5_2_multisite_shared_junction_dynwave"
    assert first.model_info.threshold == pytest.approx(0.719269, abs=1e-5)
    clear_model_cache()


@pytest.mark.skipif(not HAS_BUNDLE, reason="Local v5.2 model bundle not present")
def test_model_predictor_predicts_four_junctions_and_guards() -> None:
    predictor = ModelPredictor(Path(DEFAULT_MODEL_PATH), architecture="B_shared")

    # 1. Valid 6-hour storm
    pred = predictor.predict_site(
        IN_DOMAIN_STATIC_PARAMS,
        45.0,
        site_profile=IN_DOMAIN_SITE_PROFILE,
        hourly_rainfall_mm=SAMPLE_HOURLY_6H,
        site_id="TEST_SITE",
        lat=-8.7,
        lng=115.2,
    )
    assert pred.prediction_state == "ok"
    assert len(pred.junctions) == 4
    assert [j.junction_id for j in pred.junctions] == ["J1", "J2", "J3", "J4"]
    assert set(pred.priority_order) == {"J1", "J2", "J3", "J4"}
    assert pred.overflow_rate_m3s == max(j.peak_flooding_rate_m3s for j in pred.junctions)
    assert pred.rain_summary is not None
    assert pred.rain_summary.source == "hourly_series"
    assert pred.rain_summary.durasi_hujan_jam == 6.0

    # 2. Dry event must never be labeled safe
    dry = predictor.predict_site(
        IN_DOMAIN_STATIC_PARAMS,
        0.0,
        site_profile=IN_DOMAIN_SITE_PROFILE,
        hourly_rainfall_mm=[0.0] * 24,
    )
    assert dry.prediction_state == "no_rain"
    assert dry.status == "unknown"
    assert dry.junctions == ()

    # 3. < 6h rain event must be rejected as out_of_range (never extrapolated)
    short = predictor.predict_site(
        IN_DOMAIN_STATIC_PARAMS,
        15.0,
        site_profile=IN_DOMAIN_SITE_PROFILE,
        hourly_rainfall_mm=SAMPLE_HOURLY_SHORT_3H,
    )
    assert short.prediction_state == "out_of_range"
    assert short.status == "unknown"
    assert any(f.feature == "durasi_hujan_jam" for f in short.out_of_range_features)

    # 4. Out-of-domain static profile (manning != 0.025) must be flagged OOD
    ood_profile = {
        **IN_DOMAIN_SITE_PROFILE,
        "manning_by_conduit": {"C1": 0.015, "C2": 0.015, "C3": 0.015, "C4": 0.015},
    }
    ood = predictor.predict_site(
        IN_DOMAIN_STATIC_PARAMS,
        45.0,
        site_profile=ood_profile,
        hourly_rainfall_mm=SAMPLE_HOURLY_6H,
    )
    assert ood.prediction_state == "out_of_range"
    assert any(f.feature == "manning_n" for f in ood.out_of_range_features)


@pytest.mark.skipif(not HAS_BUNDLE, reason="Local v5.2 model bundle not present")
def test_api_meta_and_predict_with_real_model(monkeypatch: pytest.MonkeyPatch) -> None:
    clear_model_cache()
    monkeypatch.setenv("MODEL_KIND", "model")
    monkeypatch.setenv("MODEL_PATH", str(DEFAULT_MODEL_PATH))
    monkeypatch.setenv("MODEL_ARCHITECTURE", "B_shared")

    mock_repo = _MockPointsRepository(
        [
            PointSummary(
                id="p-v52",
                name="Sample In-Domain Site",
                lat=-8.7,
                lng=115.2,
                params=IN_DOMAIN_STATIC_PARAMS,
                site_profile=IN_DOMAIN_SITE_PROFILE,
                is_demo=True,
                is_stub=False,
                created_at=datetime(2026, 12, 21, 0, 0, tzinfo=UTC),
                latest=None,
            )
        ]
    )
    app = create_app()
    app.dependency_overrides[get_points_repository] = lambda: mock_repo

    try:
        with TestClient(app) as client:
            meta = client.get("/api/v1/meta")
            assert meta.status_code == 200
            meta_body = meta.json()
            assert meta_body["model"]["kind"] == "model"
            assert meta_body["model"]["is_stub"] is False
            assert meta_body["model"]["architecture"] == "B_shared"

            # Scalar what-if expands to a 6h centered design storm
            resp = client.post("/api/v1/predict", json={"rainfall_intensity": 60})
            assert resp.status_code == 200
            body = resp.json()
            assert body["out_of_range"] is False
            assert body["model"]["kind"] == "model"
            assert len(body["predictions"]) == 1
            item = body["predictions"][0]
            assert item["prediction_state"] == "ok"
            assert len(item["junctions"]) == 4
            assert item["rain_summary"]["source"] == "synthetic_6h_design_storm"
            assert item["rain_summary"]["durasi_hujan_jam"] == 6.0

            # Explicit hourly series
            resp_h = client.post(
                "/api/v1/predict",
                json={"hourly_rainfall_mm": SAMPLE_HOURLY_6H},
            )
            assert resp_h.status_code == 200
            h_item = resp_h.json()["predictions"][0]
            assert h_item["rain_summary"]["source"] == "hourly_series"
            assert len(h_item["junctions"]) == 4
    finally:
        app.dependency_overrides.clear()
        clear_model_cache()
