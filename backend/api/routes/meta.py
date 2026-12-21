"""GET /meta endpoint."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from backend.core import get_predictor
from backend.core.geo import BALI_BOUNDS
from backend.core.schema import get_params_schema
from backend.core.status import get_thresholds

router = APIRouter(tags=["meta"])


class ModelInfoResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    kind: str
    version: str
    is_stub: bool
    architecture: str | None = None
    threshold: float | None = None


class RainfallRangeResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    min: float
    max: float
    unit: str


class BoundsResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    south: float
    north: float
    west: float
    east: float


class ThresholdsResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    metric: str
    unit: str
    warning_from: float
    flood_from: float
    provisional: bool


class MetaResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    model: ModelInfoResponse
    params_schema_version: str
    rainfall_range: RainfallRangeResponse
    thresholds: ThresholdsResponse
    bounds: BoundsResponse
    max_points: int


@router.get("/meta", response_model=MetaResponse)
def get_meta() -> MetaResponse:
    """Return model info, parameter schema version, thresholds, and bounds."""
    predictor = get_predictor()
    model_info = predictor.model_info
    schema = get_params_schema()
    thresholds = get_thresholds()

    import os

    max_points = int(os.getenv("MAX_POINTS", "20"))

    return MetaResponse(
        model=ModelInfoResponse(
            kind=model_info.kind,
            version=model_info.version,
            is_stub=model_info.is_stub,
            architecture=model_info.architecture,
            threshold=model_info.threshold,
        ),
        params_schema_version=schema.version,
        rainfall_range=RainfallRangeResponse(
            min=schema.dynamic.min,
            max=schema.dynamic.max,
            unit=schema.dynamic.unit,
        ),
        thresholds=ThresholdsResponse(
            metric=thresholds.metric,
            unit=thresholds.unit,
            warning_from=thresholds.warning_from,
            flood_from=thresholds.flood_from,
            provisional=thresholds.provisional if thresholds.provisional is not None else False,
        ),
        bounds=BoundsResponse(
            south=BALI_BOUNDS.south,
            north=BALI_BOUNDS.north,
            west=BALI_BOUNDS.west,
            east=BALI_BOUNDS.east,
        ),
        max_points=max_points,
    )