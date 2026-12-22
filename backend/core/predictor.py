"""Predictor interface, placeholder StubPredictor, and factory."""

from __future__ import annotations

import math
import os
from collections.abc import Mapping, Sequence
from typing import Literal, Protocol

from pydantic import BaseModel

from backend.core.site_profile import RainSummary, SitePrediction
from backend.core.status import (
    Thresholds,
    get_thresholds,
    status_from_full_ratio,
    status_from_rate,
)


class ModelInfo(BaseModel):
    """Metadata describing the active predictor implementation."""

    kind: Literal["stub", "model"]
    version: str
    is_stub: bool
    architecture: str | None = None
    threshold: float | None = None


class Predictor(Protocol):
    """Interface implemented by stub and ML model predictors."""

    @property
    def model_info(self) -> ModelInfo:
        """Return metadata for the loaded predictor."""
        ...

    def predict(self, static_params: Mapping[str, float], rainfall_intensity: float) -> float:
        """Predict overflow rate in m3/s from static parameters and rainfall (mm/h)."""
        ...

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
        ...


class StubPredictor:
    """Deterministic placeholder predictor used until the trained ML model is available."""

    def __init__(self) -> None:
        self._info = ModelInfo(kind="stub", version="stub-0", is_stub=True)

    @property
    def model_info(self) -> ModelInfo:
        return self._info

    def predict(self, static_params: Mapping[str, float], rainfall_intensity: float) -> float:
        """Compute a placeholder overflow rate (m3/s). Not a hydraulic/ML prediction."""
        if rainfall_intensity <= 0.0:
            return 0.0

        catchment_area = float(static_params.get("catchment_area", 2.0))
        imperviousness = float(static_params.get("imperviousness", 65.0))
        channel_width = float(static_params.get("channel_width", 0.8))
        channel_depth = float(static_params.get("channel_depth", 0.8))
        land_slope = float(static_params.get("land_slope", 1.0))
        channel_roughness = float(static_params.get("channel_roughness", 0.025))

        # 1 mm/h over 1 ha (10,000 m2) = 10 m3/h = 0.002778 m3/s
        runoff = (
            (rainfall_intensity / 3600.0)
            * (catchment_area * 10.0)
            * max(0.05, imperviousness / 100.0)
        )
        capacity_proxy = (
            0.05
            * (channel_width * channel_depth)
            * math.sqrt(max(land_slope, 0.05) / 100.0)
            / max(channel_roughness, 0.01)
        )
        overflow = max(0.0, runoff - capacity_proxy)
        return round(overflow, 6)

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
        del site_profile, site_id, lat, lng
        effective_rain = (
            max((float(v) for v in hourly_rainfall_mm), default=0.0)
            if hourly_rainfall_mm is not None
            else float(rainfall_intensity)
        )
        rate = self.predict(static_params, effective_rain)
        limits = thresholds if thresholds is not None else get_thresholds()
        if limits.metric == "full_ratio":
            catchment_area = float(static_params.get("catchment_area", 2.0))
            imperviousness = float(static_params.get("imperviousness", 65.0))
            channel_width = float(static_params.get("channel_width", 0.8))
            channel_depth = float(static_params.get("channel_depth", 0.8))
            land_slope = float(static_params.get("land_slope", 1.0))
            channel_roughness = float(static_params.get("channel_roughness", 0.025))
            runoff = (
                (effective_rain / 3600.0)
                * (catchment_area * 10.0)
                * max(0.05, imperviousness / 100.0)
            )
            capacity_proxy = (
                0.05
                * (channel_width * channel_depth)
                * math.sqrt(max(land_slope, 0.05) / 100.0)
                / max(channel_roughness, 0.01)
            )
            ratio_proxy = runoff / capacity_proxy if capacity_proxy > 0 else 0.0
            status = status_from_full_ratio(max(0.0, ratio_proxy), limits)
        else:
            status = status_from_rate(rate, limits)
        return SitePrediction(
            overflow_rate_m3s=rate,
            status=status,
            prediction_state="ok",
            rain_summary=RainSummary(
                durasi_hujan_jam=0.0,
                hujan_puncak_60m_mm_jam=round(effective_rain, 6),
                total_hujan_mm=round(
                    sum(float(v) for v in hourly_rainfall_mm)
                    if hourly_rainfall_mm is not None
                    else effective_rain,
                    6,
                ),
                posisi_puncak_hujan_norm=0.0,
                koef_var_intensitas_hujan=0.0,
                source="hourly_series" if hourly_rainfall_mm is not None else "scalar",
            ),
        )


def get_predictor(kind: str | None = None) -> Predictor:
    """Return the configured predictor (`stub` by default, `model` for v5.2 joblib)."""
    resolved_kind = (kind or os.getenv("MODEL_KIND", "stub")).strip().lower()
    if resolved_kind == "stub":
        return StubPredictor()
    if resolved_kind == "model":
        from backend.core.model_predictor import get_cached_model_predictor

        return get_cached_model_predictor()
    raise ValueError(f"Unsupported MODEL_KIND={resolved_kind!r}; expected 'stub' or 'model'.")
