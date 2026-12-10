"""Predictor interface and placeholder StubPredictor.

IMPORTANT: StubPredictor produces placeholder outputs only (is_stub=True)
and must never be presented as real ML model predictions.
"""

from __future__ import annotations

import math
import os
from collections.abc import Mapping
from typing import Literal, Protocol

from pydantic import BaseModel


class ModelInfo(BaseModel):
    """Metadata describing the active predictor implementation."""

    kind: Literal["stub", "model"]
    version: str
    is_stub: bool


class Predictor(Protocol):
    """Interface implemented by stub and ML model predictors."""

    @property
    def model_info(self) -> ModelInfo:
        """Return metadata for the loaded predictor."""
        ...

    def predict(self, static_params: Mapping[str, float], rainfall_intensity: float) -> float:
        """Predict overflow rate in m3/s from static parameters and rainfall (mm/h)."""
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
        channel_roughness = float(static_params.get("channel_roughness", 0.015))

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


def get_predictor(kind: str | None = None) -> Predictor:
    """Instantiate the configured predictor (stub by default)."""
    resolved_kind = (kind or os.getenv("MODEL_KIND", "stub")).strip().lower()
    if resolved_kind == "stub":
        return StubPredictor()
    raise NotImplementedError(
        f"MODEL_KIND='{resolved_kind}' is not implemented yet (scheduled for M3-03)."
    )
