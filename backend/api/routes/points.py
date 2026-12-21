"""GET /points and POST /points endpoints."""

from __future__ import annotations

import logging
import math
from collections.abc import Iterator, Sequence
from datetime import UTC, datetime
from typing import Any, Protocol

from fastapi import APIRouter, Depends, Header, Request, status
from pydantic import BaseModel, ConfigDict, ValidationError

from backend.api.errors import ApiError, fields_from_validation_error
from backend.api.security import (
    SlidingWindowRateLimiter,
    get_client_key,
    get_points_rate_limiter,
    parse_positive_int_env,
    verify_admin_passcode,
)
from backend.core import (
    get_params_schema,
    get_predictor,
    get_thresholds,
    is_within_training_range,
    validate_site_profile,
    validate_static_params,
)
from backend.core.geo import BALI_BOUNDS, is_within_bounds
from backend.core.points_repository import (
    READING_SOURCE_ADD_POINT,
    InitialReading,
    PointLatest,
    PointsRepository,
    PointSummary,
    get_points_repository,
)
from backend.worker.open_meteo import HourlyRainfallSeries, OpenMeteoClient, RainfallReading

logger = logging.getLogger(__name__)

router = APIRouter(tags=["points"])

DEFAULT_MAX_POINTS = 20


class RainfallSource(Protocol):
    """Anything that can provide current rainfall for a new point."""

    def fetch_current_rainfall(self, lat: float, lng: float) -> RainfallReading:
        """Return the current rainfall intensity (mm/h)."""
        ...


def get_rainfall_source() -> Iterator[RainfallSource]:
    """Provide an Open-Meteo client scoped to the request (overridden in tests)."""
    with OpenMeteoClient() as client:
        yield client


# Module-level dependencies to satisfy B008 (avoid Depends() calls in defaults)
_get_points_repo = Depends(get_points_repository)
_get_rate_limiter = Depends(get_points_rate_limiter)
_get_rainfall_source = Depends(get_rainfall_source)
_admin_passcode_header = Header(default=None, alias="X-Admin-Passcode")


class PointResponse(BaseModel):
    """Point with latest prediction (same shape as points/{id} in DATA-MODEL.md plus id)."""

    model_config = ConfigDict(frozen=True)

    id: str
    name: str
    lat: float
    lng: float
    params: dict[str, float]
    is_active: bool = True
    is_demo: bool
    is_stub: bool
    created_at: str  # ISO 8601 UTC
    latest: PointLatest | None = None


class PointsResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    points: list[PointResponse]


class CreatePointRequest(BaseModel):
    """Request payload for `POST /points`.

    `params` and optional `site_profile` are validated explicitly inside the
    handler so error codes and `fields` match `docs/API-CONTRACT.md` exactly.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)

    name: str
    lat: float
    lng: float
    params: dict[str, Any]
    site_profile: dict[str, Any] | None = None


class CreatePointResponse(BaseModel):
    model_config = ConfigDict(frozen=True)

    id: str
    point: PointResponse


def _format_utc(dt: datetime) -> str:
    value = dt.astimezone(UTC) if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    return value.isoformat().replace("+00:00", "Z")


def _to_point_response(point: PointSummary) -> PointResponse:
    return PointResponse(
        id=point.id,
        name=point.name,
        lat=point.lat,
        lng=point.lng,
        params=point.params,
        is_active=point.is_active,
        is_demo=point.is_demo,
        is_stub=point.is_stub,
        created_at=_format_utc(point.created_at),
        latest=point.latest,
    )


def _validate_coordinates(lat: float, lng: float) -> None:
    if not (math.isfinite(lat) and math.isfinite(lng)):
        fields: dict[str, str] = {}
        if not math.isfinite(lat):
            fields["lat"] = "validation_error"
        if not math.isfinite(lng):
            fields["lng"] = "validation_error"
        raise ApiError(422, "validation_error", "Coordinates must be finite numbers", fields)

    if not is_within_bounds(lat, lng, BALI_BOUNDS):
        fields = {}
        if not (BALI_BOUNDS.south <= lat <= BALI_BOUNDS.north):
            fields["lat"] = "out_of_bounds"
        if not (BALI_BOUNDS.west <= lng <= BALI_BOUNDS.east):
            fields["lng"] = "out_of_bounds"
        raise ApiError(422, "out_of_bounds", "Coordinates must lie inside Bali bounds", fields)


def _compute_initial_prediction(
    *,
    name: str,
    lat: float,
    lng: float,
    params: dict[str, float],
    site_profile: dict[str, object] | None,
    created_at: datetime,
    rainfall_source: RainfallSource,
) -> tuple[PointLatest | None, InitialReading | None]:
    """Compute the immediate first prediction for a newly created point.

    Never extrapolates: out-of-range rainfall or transient Open-Meteo failures
    leave `latest` absent so the worker fills it on its next run.
    """
    predictor = get_predictor()
    model_info = predictor.model_info
    schema = get_params_schema()
    thresholds = get_thresholds()

    try:
        hourly_series: Sequence[float] | None = None
        if model_info.kind == "model" and hasattr(rainfall_source, "fetch_hourly_rainfall"):
            hourly: HourlyRainfallSeries = rainfall_source.fetch_hourly_rainfall(lat, lng)
            hourly_series = hourly.hourly_mm_h
            rainfall = max(hourly_series)
            observed_at = hourly.observed_at
        else:
            reading = rainfall_source.fetch_current_rainfall(lat, lng)
            rainfall = reading.rainfall_intensity_mm_h
            observed_at = reading.observed_at
    except Exception as exc:  # noqa: BLE001 - external weather failure should not block creation
        logger.warning("Open-Meteo lookup failed for new point %r: %s", name, exc)
        return None, None

    if hourly_series is None and not is_within_training_range(rainfall, schema):
        logger.warning(
            "initial rainfall %.3f mm/h for %r is outside training range; skipping prediction",
            rainfall,
            name,
        )
        return None, None

    site_pred = predictor.predict_site(
        params,
        rainfall,
        site_profile=site_profile,
        hourly_rainfall_mm=hourly_series,
        lat=lat,
        lng=lng,
        thresholds=thresholds,
    )
    if site_pred.prediction_state == "out_of_range":
        logger.warning(
            "initial prediction for %r is outside model training domain; skipping",
            name,
        )
        return None, None

    rate = float(site_pred.overflow_rate_m3s)
    if not math.isfinite(rate) or rate < 0.0:
        logger.warning("predictor returned invalid initial overflow rate %r for %r", rate, name)
        return None, None

    latest_kwargs: dict[str, Any] = {}
    reading_prediction_state = None
    if model_info.kind == "model":
        latest_kwargs = {
            "prediction_state": site_pred.prediction_state,
            "priority_order": list(site_pred.priority_order) if site_pred.priority_order else None,
            "junctions": list(site_pred.junctions) if site_pred.junctions else None,
            "rain_summary": site_pred.rain_summary,
            "out_of_range_features": (
                list(site_pred.out_of_range_features)
                if site_pred.out_of_range_features
                else None
            ),
        }
        reading_prediction_state = site_pred.prediction_state

    latest = PointLatest(
        rainfall_intensity=rainfall,
        overflow_rate_m3s=rate,
        status=site_pred.status,
        updated_at=created_at,
        model_version=model_info.version,
        is_stub=model_info.is_stub,
        **latest_kwargs,
    )
    initial_reading = InitialReading(
        t=observed_at,
        rainfall_intensity=rainfall,
        overflow_rate_m3s=rate,
        status=site_pred.status,
        model_version=model_info.version,
        is_stub=model_info.is_stub,
        source=READING_SOURCE_ADD_POINT,
        prediction_state=reading_prediction_state,
    )
    return latest, initial_reading


@router.get("/points", response_model=PointsResponse)
def get_points(repo: PointsRepository = _get_points_repo) -> PointsResponse:
    """Return all active points with their latest prediction."""
    summaries = repo.get_active_points()
    return PointsResponse(points=[_to_point_response(p) for p in summaries])


@router.post(
    "/points",
    response_model=CreatePointResponse,
    response_model_exclude_none=True,
    status_code=status.HTTP_201_CREATED,
)
def create_point(
    request: Request,
    payload: CreatePointRequest,
    x_admin_passcode: str | None = _admin_passcode_header,
    repo: PointsRepository = _get_points_repo,
    rate_limiter: SlidingWindowRateLimiter = _get_rate_limiter,
    rainfall_source: RainfallSource = _get_rainfall_source,
) -> CreatePointResponse:
    """Create a new monitoring point and compute its immediate first reading."""
    rate_limiter.check(get_client_key(request))
    verify_admin_passcode(x_admin_passcode)

    name = payload.name.strip()
    if not name:
        raise ApiError(
            422,
            "validation_error",
            "Point name is required",
            {"name": "required"},
        )

    _validate_coordinates(payload.lat, payload.lng)

    schema = get_params_schema()
    try:
        validated_params_model = validate_static_params(payload.params, schema)
    except ValidationError as exc:
        raise ApiError(
            422,
            "validation_error",
            "Point parameters failed schema validation",
            fields_from_validation_error(exc, prefix="params"),
        ) from exc
    validated_params = {
        key: float(value) for key, value in validated_params_model.model_dump().items()
    }

    validated_site_profile: dict[str, object] | None = None
    if payload.site_profile is not None:
        try:
            validated_site_profile = validate_site_profile(payload.site_profile)
        except ValidationError as exc:
            raise ApiError(
                422,
                "validation_error",
                "Site profile failed validation",
                fields_from_validation_error(exc, prefix="site_profile"),
            ) from exc
        except ValueError as exc:
            raise ApiError(
                422,
                "validation_error",
                f"Site profile failed validation: {exc}",
                {"site_profile": "validation_error"},
            ) from exc

    max_points = parse_positive_int_env("MAX_POINTS", DEFAULT_MAX_POINTS)
    if len(repo.get_active_points()) >= max_points:
        raise ApiError(
            409,
            "point_limit_reached",
            f"Point limit of {max_points} has been reached",
        )

    created_at = datetime.now(UTC)
    latest, initial_reading = _compute_initial_prediction(
        name=name,
        lat=payload.lat,
        lng=payload.lng,
        params=validated_params,
        site_profile=validated_site_profile,
        created_at=created_at,
        rainfall_source=rainfall_source,
    )

    created = repo.create_point(
        name=name,
        lat=payload.lat,
        lng=payload.lng,
        params=validated_params,
        created_at=created_at,
        is_demo=False,
        is_stub=False,
        site_profile=validated_site_profile,
        latest=latest,
        initial_reading=initial_reading,
    )

    return CreatePointResponse(id=created.id, point=_to_point_response(created))
