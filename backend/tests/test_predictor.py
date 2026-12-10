"""Tests for Predictor interface and StubPredictor."""

import pytest

from backend.core.predictor import StubPredictor, get_predictor

SAMPLE_PARAMS = {
    "land_slope": 1.5,
    "catchment_area": 2.0,
    "channel_width": 0.7,
    "channel_roughness": 0.016,
    "channel_depth": 0.8,
    "imperviousness": 65.0,
}


def test_stub_predictor_metadata() -> None:
    predictor = StubPredictor()
    assert predictor.model_info.kind == "stub"
    assert predictor.model_info.version == "stub-0"
    assert predictor.model_info.is_stub is True


def test_stub_predictor_deterministic_and_monotonic() -> None:
    predictor = StubPredictor()
    zero_rain = predictor.predict(SAMPLE_PARAMS, 0.0)
    low_rain = predictor.predict(SAMPLE_PARAMS, 10.0)
    heavy_rain = predictor.predict(SAMPLE_PARAMS, 100.0)

    assert zero_rain == 0.0
    assert low_rain >= 0.0
    assert heavy_rain > low_rain
    assert predictor.predict(SAMPLE_PARAMS, 100.0) == heavy_rain


def test_get_predictor_defaults_to_stub(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("MODEL_KIND", raising=False)
    predictor = get_predictor()
    assert predictor.model_info.is_stub is True
    assert predictor.model_info.kind == "stub"


def test_get_predictor_unimplemented_model_kind() -> None:
    with pytest.raises(NotImplementedError):
        get_predictor("model")
