"""Multi-site v5.2 prediction models and `site_profile` validation/helpers."""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.core.status import StatusCode

JUNCTION_IDS = ("J1", "J2", "J3", "J4")
CONDUIT_IDS = ("C1", "C2", "C3", "C4")
SUBCATCHMENT_IDS = ("S1", "S2", "S3", "S4")
TOPOLOGY_SIGNATURE = "S1>J1;J1>C1>J2;S2>J2;J2>C2>J3;S3>J3;J3>C3>J4;S4>J4;J4>C4>OUT1"

# Normalized 6-hour centered design storm used ONLY when a caller supplies a
# scalar rainfall_intensity (mm/h) without an explicit hourly series.
# Peak weight is 1.0 at hour index 2 -> posisi_puncak_hujan_norm == 0.4,
# durasi_hujan_jam == 6.0, sum == 2.0 (keeps total_hujan_mm inside the v5.2
# training bound [5.04, 283.42] up to ~141 mm/h peak), cv == 0.9314 (inside
# [0.000023, 1.0425]).
SCALAR_TO_6H_WEIGHTS: tuple[float, ...] = (0.10, 0.25, 1.00, 0.35, 0.20, 0.10)

PredictionState = Literal["ok", "no_rain", "out_of_range"]
RainSummarySource = Literal["hourly_series", "synthetic_6h_design_storm", "scalar"]


class ConduitGeometry(BaseModel):
    """Cross-section geometry for one conduit (C1-C4)."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    shape: Literal["RECT_OPEN", "TRAPEZOIDAL"]
    tinggi: float = Field(gt=0)
    lebar: float = Field(gt=0)
    talud_kiri: float = Field(default=0.0, ge=0)
    talud_kanan: float = Field(default=0.0, ge=0)


class ConduitSpec(BaseModel):
    """Slope and length for one conduit (C1-C4)."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    s0: float = Field(gt=0)
    length_m: float = Field(gt=0)


class SubcatchmentSpec(BaseModel):
    """Static parameters for one subcatchment (S1-S4)."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    area_ha: float = Field(gt=0)
    impervious_percent: float = Field(ge=0, le=100)
    slope_percent: float = Field(gt=0)
    flow_length_m: float = Field(gt=0)


class SiteProfileInput(BaseModel):
    """Validated 4-junction profile matching `fitur_multisite_v1_1.profile_from_parameters`."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    jenis_material: int = 1
    geometry_by_conduit: dict[str, ConduitGeometry]
    manning_by_conduit: dict[str, float]
    conduits: dict[str, ConduitSpec]
    subcatchments: dict[str, SubcatchmentSpec]

    @field_validator("geometry_by_conduit", "manning_by_conduit", "conduits")
    @classmethod
    def _check_conduit_keys(cls, value: dict[str, object]) -> dict[str, object]:
        if set(value.keys()) != set(CONDUIT_IDS):
            raise ValueError("must contain exact keys C1, C2, C3, C4")
        return value

    @field_validator("manning_by_conduit")
    @classmethod
    def _check_manning_positive(cls, value: dict[str, float]) -> dict[str, float]:
        for cid, n in value.items():
            if not math.isfinite(n) or n <= 0:
                raise ValueError(f"{cid} manning_n must be finite and > 0")
        return value

    @field_validator("subcatchments")
    @classmethod
    def _check_subcatchment_keys(
        cls, value: dict[str, SubcatchmentSpec]
    ) -> dict[str, SubcatchmentSpec]:
        if set(value.keys()) != set(SUBCATCHMENT_IDS):
            raise ValueError("must contain exact keys S1, S2, S3, S4")
        return value


class JunctionPrediction(BaseModel):
    """Prediction output for one junction (J1-J4) in the multi-site v5.2 model."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    junction_id: Literal["J1", "J2", "J3", "J4"]
    flood_probability: float = Field(ge=0, le=1)
    flood_predicted: bool
    full_ratio: float = Field(ge=0)
    peak_flooding_rate_m3s: float = Field(ge=0)
    volume_m3: float = Field(ge=0)
    duration_min: float = Field(ge=0)
    status: StatusCode
    interval_peak_q90: tuple[float, float] | None = None
    interval_volume_q90: tuple[float, float] | None = None
    interval_duration_q90: tuple[float, float] | None = None


class RainSummary(BaseModel):
    """Summary of the rainfall event features passed into the v5.2 model."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    durasi_hujan_jam: float = Field(ge=0)
    hujan_puncak_60m_mm_jam: float = Field(ge=0)
    total_hujan_mm: float = Field(ge=0)
    posisi_puncak_hujan_norm: float = Field(ge=0, le=1)
    koef_var_intensitas_hujan: float = Field(ge=0)
    source: RainSummarySource = "hourly_series"


class OutOfRangeFeature(BaseModel):
    """One feature that fell outside the model's training domain."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    junction_id: Literal["J1", "J2", "J3", "J4"] | None = None
    feature: str
    value: float
    training_range: tuple[float, float]


class SitePrediction(BaseModel):
    """Full structured prediction returned by a `Predictor` for one monitoring site."""

    model_config = ConfigDict(frozen=True, allow_inf_nan=False)

    overflow_rate_m3s: float = Field(ge=0)
    status: StatusCode
    prediction_state: PredictionState = "ok"
    priority_order: tuple[str, ...] = ()
    junctions: tuple[JunctionPrediction, ...] = ()
    rain_summary: RainSummary | None = None
    out_of_range_features: tuple[OutOfRangeFeature, ...] = ()


def scalar_rainfall_to_hourly(peak_mm_h: float) -> list[float]:
    """Expand a scalar peak intensity (mm/h) into a 24 h series containing one 6 h storm.

    Returns all zeros when `peak_mm_h <= 0` so downstream `rainfall_features_from_hourly`
    cleanly classifies the input as `NO_RAIN` without fabricating rain.
    """
    if not math.isfinite(peak_mm_h):
        raise ValueError("rainfall intensity must be finite")
    if peak_mm_h < 0:
        raise ValueError("rainfall intensity must be non-negative")
    if peak_mm_h == 0.0:
        return [0.0] * 24
    return [0.0] + [round(peak_mm_h * w, 6) for w in SCALAR_TO_6H_WEIGHTS] + [0.0] * 17


def validate_site_profile(raw: Mapping[str, object]) -> dict[str, object]:
    """Validate a raw `site_profile` dict and return a normalized plain dict."""
    return SiteProfileInput.model_validate(dict(raw)).model_dump()


def derive_site_profile_from_static(static_params: Mapping[str, float]) -> dict[str, object]:
    """Build a uniform 4-junction fallback profile from the 6 flat summary parameters.

    Used ONLY when a caller omits an explicit `site_profile` (e.g., legacy demo points).
    The resulting profile keeps `conduit_length_m=120`, `s0=0.003`, `flow_length_m=120`,
    and `RECT_OPEN` geometry, and passes real values straight through so the model's
    own OOD check still rejects anything outside the training range.
    """
    area = float(static_params.get("catchment_area", 5.5))
    imp = float(static_params.get("imperviousness", 65.0))
    slope_pct = float(static_params.get("land_slope", 1.2))
    width = float(static_params.get("channel_width", 1.2))
    depth = float(static_params.get("channel_depth", 1.0))
    manning = float(static_params.get("channel_roughness", 0.025))
    s0 = max(slope_pct / 1000.0, 0.0001)

    return {
        "jenis_material": 1,
        "geometry_by_conduit": {
            cid: {
                "shape": "RECT_OPEN",
                "tinggi": depth,
                "lebar": width,
                "talud_kiri": 0.0,
                "talud_kanan": 0.0,
            }
            for cid in CONDUIT_IDS
        },
        "manning_by_conduit": {cid: manning for cid in CONDUIT_IDS},
        "conduits": {cid: {"s0": s0, "length_m": 120.0} for cid in CONDUIT_IDS},
        "subcatchments": {
            sid: {
                "area_ha": area,
                "impervious_percent": imp,
                "slope_percent": slope_pct,
                "flow_length_m": 120.0,
            }
            for sid in SUBCATCHMENT_IDS
        },
    }


__all__ = [
    "CONDUIT_IDS",
    "JUNCTION_IDS",
    "SCALAR_TO_6H_WEIGHTS",
    "SUBCATCHMENT_IDS",
    "TOPOLOGY_SIGNATURE",
    "ConduitGeometry",
    "ConduitSpec",
    "JunctionPrediction",
    "OutOfRangeFeature",
    "PredictionState",
    "RainSummary",
    "RainSummarySource",
    "SitePrediction",
    "SiteProfileInput",
    "SubcatchmentSpec",
    "derive_site_profile_from_static",
    "scalar_rainfall_to_hourly",
    "validate_site_profile",
]
