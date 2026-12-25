"""Open-Meteo client for per-point rainfall.

For the stub/summary schema the worker needs one value per point: the current
rainfall intensity in mm/h. Open-Meteo's `current.precipitation` is the
precipitation sum over the reported interval (typically 900 s = 15 min), not an
hourly rate, so it is converted with

    mm/h = precipitation_mm * 3600 / interval_seconds

For the multi-site v5.2 model the worker needs a rolling hourly series: the
`hourly.precipitation` values starting at the current UTC hour (24 values).
`observed_at` is the start of that window, so each worker run records a new
reading timestamp.

Malformed responses raise `OpenMeteoResponseError`; they never turn into a
made-up rainfall value. Transient failures (network errors, HTTP 429, HTTP 5xx)
are retried with exponential backoff.

Docs: https://open-meteo.com/en/docs (Weather Forecast API)
"""

from __future__ import annotations

import logging
import math
import os
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from types import TracebackType
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict, Field, ValidationError

DEFAULT_BASE_URL = "https://api.open-meteo.com/v1/forecast"
DEFAULT_TIMEOUT_SECONDS = 10.0
DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_BACKOFF_SECONDS = 0.5
MAX_BACKOFF_SECONDS = 8.0

# Rain + showers + snow are all precipitation; snow is irrelevant in Bali but
# the API variable is the total, so it is requested alone to avoid double
# counting `rain` or `showers`.
CURRENT_VARIABLES = ("precipitation",)

_RETRYABLE_STATUS_CODES = frozenset({408, 425, 429, 500, 502, 503, 504})

logger = logging.getLogger(__name__)


class OpenMeteoError(RuntimeError):
    """Base class for Open-Meteo failures."""


class OpenMeteoRequestError(OpenMeteoError):
    """The request failed after every retry attempt (network error or 5xx)."""


class OpenMeteoResponseError(OpenMeteoError):
    """The API answered but the payload cannot be trusted."""


@dataclass(frozen=True)
class RainfallReading:
    """Current rainfall for one location, normalized to mm/h."""

    rainfall_intensity_mm_h: float
    observed_at: datetime
    latitude: float
    longitude: float
    source: str = "open-meteo"

    def __post_init__(self) -> None:
        if not math.isfinite(self.rainfall_intensity_mm_h):
            raise ValueError("rainfall intensity must be finite")
        if self.rainfall_intensity_mm_h < 0:
            raise ValueError("rainfall intensity must be non-negative")
        if self.observed_at.tzinfo is None:
            raise ValueError("observed_at must be timezone-aware")


class _HourlyUnits(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    time: str | None = None
    precipitation: str | None = None


class _Hourly(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True, allow_inf_nan=False)

    time: list[str] = Field(min_length=1)
    precipitation: list[float | None] = Field(min_length=1)


class _OpenMeteoHourlyResponse(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True, allow_inf_nan=False)

    latitude: float
    longitude: float
    utc_offset_seconds: int = 0
    hourly_units: _HourlyUnits | None = None
    hourly: _Hourly


@dataclass(frozen=True)
class HourlyRainfallSeries:
    """Hourly precipitation series (mm/h) starting at `observed_at` (current UTC hour)."""

    hourly_mm_h: tuple[float, ...]
    observed_at: datetime
    latitude: float
    longitude: float
    source: str = "open-meteo"

    def __post_init__(self) -> None:
        if not self.hourly_mm_h:
            raise ValueError("hourly_mm_h must be non-empty")
        if any((not math.isfinite(v) or v < 0.0) for v in self.hourly_mm_h):
            raise ValueError("hourly_mm_h values must be finite and non-negative")
        if self.observed_at.tzinfo is None:
            raise ValueError("observed_at must be timezone-aware")


class _CurrentUnits(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)

    time: str | None = None
    interval: str | None = None
    precipitation: str | None = None


class _Current(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True, allow_inf_nan=False)

    time: str = Field(min_length=1)
    interval: int = Field(gt=0, le=86_400)
    precipitation: float = Field(ge=0)


class _OpenMeteoResponse(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True, allow_inf_nan=False)

    latitude: float
    longitude: float
    utc_offset_seconds: int = 0
    current_units: _CurrentUnits | None = None
    current: _Current


def _format_validation_error(error: ValidationError) -> str:
    return "; ".join(
        f"{'.'.join(str(part) for part in issue['loc']) or '(root)'}: {issue['msg']}"
        for issue in error.errors()
    )


class OpenMeteoClient:
    """Thin Open-Meteo client with timeout, retry, and strict parsing."""

    def __init__(
        self,
        base_url: str | None = None,
        *,
        timeout: float = DEFAULT_TIMEOUT_SECONDS,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
        backoff_seconds: float = DEFAULT_BACKOFF_SECONDS,
        max_backoff_seconds: float = MAX_BACKOFF_SECONDS,
        client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
        now: Callable[[], datetime] | None = None,
    ) -> None:
        if max_attempts < 1:
            raise ValueError("max_attempts must be at least 1")
        if backoff_seconds < 0 or max_backoff_seconds < 0:
            raise ValueError("backoff values must be non-negative")

        self._base_url = (
            base_url or os.getenv("OPEN_METEO_BASE_URL") or DEFAULT_BASE_URL
        ).rstrip("/")
        self._timeout = timeout
        self._max_attempts = max_attempts
        self._backoff_seconds = backoff_seconds
        self._max_backoff_seconds = max_backoff_seconds
        self._sleep = sleep
        self._now = now if now is not None else lambda: datetime.now(UTC)
        self._owns_client = client is None
        self._client = client if client is not None else httpx.Client(timeout=timeout)

    @property
    def base_url(self) -> str:
        return self._base_url

    def fetch_current_rainfall(self, lat: float, lng: float) -> RainfallReading:
        """Fetch the current rainfall intensity (mm/h) at one coordinate."""
        self._validate_coordinates(lat, lng)
        params = {
            "latitude": lat,
            "longitude": lng,
            "current": ",".join(CURRENT_VARIABLES),
            "timezone": "UTC",
            "precipitation_unit": "mm",
        }

        last_error: OpenMeteoError | None = None
        for attempt in range(1, self._max_attempts + 1):
            try:
                response = self._client.get(
                    self._base_url,
                    params=params,
                    timeout=self._timeout,
                )
            except httpx.TransportError as exc:
                last_error = OpenMeteoRequestError(f"network error: {exc}")
            else:
                if response.status_code == 200:
                    return self._parse_payload(response, lat, lng)
                reason = self._error_reason(response)
                if response.status_code not in _RETRYABLE_STATUS_CODES:
                    raise OpenMeteoResponseError(
                        f"Open-Meteo rejected the request for ({lat}, {lng}) "
                        f"with HTTP {response.status_code}: {reason}"
                    )
                last_error = OpenMeteoRequestError(
                    f"HTTP {response.status_code} for ({lat}, {lng}): {reason}"
                )

            if attempt < self._max_attempts:
                delay = self._delay_for(attempt)
                logger.info(
                    "Open-Meteo attempt %d/%d failed (%s); retrying in %.2fs",
                    attempt,
                    self._max_attempts,
                    last_error,
                    delay,
                )
                self._sleep(delay)

        raise OpenMeteoRequestError(
            f"Open-Meteo request for ({lat}, {lng}) failed after "
            f"{self._max_attempts} attempt(s): {last_error}"
        ) from last_error

    def fetch_hourly_rainfall(
        self,
        lat: float,
        lng: float,
        *,
        hours: int = 24,
    ) -> HourlyRainfallSeries:
        """Fetch the hourly precipitation window starting at the current UTC hour."""
        if hours < 1:
            raise ValueError("hours must be at least 1")
        self._validate_coordinates(lat, lng)
        params = {
            "latitude": lat,
            "longitude": lng,
            "hourly": "precipitation",
            "timezone": "UTC",
            "precipitation_unit": "mm",
            "forecast_days": 2,
        }

        last_error: OpenMeteoError | None = None
        for attempt in range(1, self._max_attempts + 1):
            try:
                response = self._client.get(
                    self._base_url,
                    params=params,
                    timeout=self._timeout,
                )
            except httpx.TransportError as exc:
                last_error = OpenMeteoRequestError(f"network error: {exc}")
            else:
                if response.status_code == 200:
                    return self._parse_hourly_payload(
                        response,
                        lat,
                        lng,
                        hours=hours,
                        now=self._now(),
                    )
                reason = self._error_reason(response)
                if response.status_code not in _RETRYABLE_STATUS_CODES:
                    raise OpenMeteoResponseError(
                        f"Open-Meteo rejected the hourly request for ({lat}, {lng}) "
                        f"with HTTP {response.status_code}: {reason}"
                    )
                last_error = OpenMeteoRequestError(
                    f"HTTP {response.status_code} for ({lat}, {lng}): {reason}"
                )

            if attempt < self._max_attempts:
                self._sleep(self._delay_for(attempt))

        raise OpenMeteoRequestError(
            f"Open-Meteo hourly request for ({lat}, {lng}) failed after "
            f"{self._max_attempts} attempt(s): {last_error}"
        ) from last_error

    def close(self) -> None:
        """Close the underlying HTTP client when this instance owns it."""
        if self._owns_client:
            self._client.close()

    def __enter__(self) -> OpenMeteoClient:
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()

    def _delay_for(self, attempt: int) -> float:
        return min(
            self._backoff_seconds * (2 ** (attempt - 1)),
            self._max_backoff_seconds,
        )

    @staticmethod
    def _validate_coordinates(lat: float, lng: float) -> None:
        if isinstance(lat, bool) or isinstance(lng, bool):
            raise ValueError("coordinates must be numbers")
        if not (math.isfinite(lat) and math.isfinite(lng)):
            raise ValueError("coordinates must be finite")
        if not -90.0 <= lat <= 90.0:
            raise ValueError(f"latitude out of range: {lat}")
        if not -180.0 <= lng <= 180.0:
            raise ValueError(f"longitude out of range: {lng}")

    def _parse_payload(
        self,
        response: httpx.Response,
        lat: float,
        lng: float,
    ) -> RainfallReading:
        try:
            payload: Any = response.json()
        except ValueError as exc:
            raise OpenMeteoResponseError(
                f"Open-Meteo returned non-JSON content for ({lat}, {lng})"
            ) from exc

        try:
            data = _OpenMeteoResponse.model_validate(payload)
        except ValidationError as exc:
            raise OpenMeteoResponseError(
                f"invalid Open-Meteo response for ({lat}, {lng}): "
                f"{_format_validation_error(exc)}"
            ) from exc

        units = data.current_units
        if units is not None and units.precipitation not in (None, "mm"):
            raise OpenMeteoResponseError(
                f"unexpected precipitation unit for ({lat}, {lng}): "
                f"{units.precipitation!r} (expected 'mm')"
            )

        intensity = round(
            data.current.precipitation * 3600.0 / data.current.interval,
            6,
        )
        return RainfallReading(
            rainfall_intensity_mm_h=intensity,
            observed_at=self._parse_observed_at(data),
            latitude=data.latitude,
            longitude=data.longitude,
        )

    def _parse_hourly_payload(
        self,
        response: httpx.Response,
        lat: float,
        lng: float,
        *,
        hours: int = 24,
        now: datetime | None = None,
    ) -> HourlyRainfallSeries:
        try:
            payload: Any = response.json()
        except ValueError as exc:
            raise OpenMeteoResponseError(
                f"Open-Meteo returned non-JSON content for ({lat}, {lng})"
            ) from exc

        try:
            data = _OpenMeteoHourlyResponse.model_validate(payload)
        except ValidationError as exc:
            raise OpenMeteoResponseError(
                f"invalid Open-Meteo hourly response for ({lat}, {lng}): "
                f"{_format_validation_error(exc)}"
            ) from exc

        units = data.hourly_units
        if units is not None and units.precipitation not in (None, "mm"):
            raise OpenMeteoResponseError(
                f"unexpected precipitation unit for ({lat}, {lng}): "
                f"{units.precipitation!r} (expected 'mm')"
            )

        if len(data.hourly.time) != len(data.hourly.precipitation):
            raise OpenMeteoResponseError(
                f"mismatched Open-Meteo hourly lengths for ({lat}, {lng})"
            )

        times = [
            self._parse_hourly_time(raw_time, data.utc_offset_seconds, lat, lng)
            for raw_time in data.hourly.time
        ]
        reference = now if now is not None else self._now()
        if reference.tzinfo is None:
            current_hour = reference.replace(tzinfo=UTC)
        else:
            current_hour = reference.astimezone(UTC)
        current_hour = current_hour.replace(minute=0, second=0, microsecond=0)

        start_idx = next(
            (index for index, moment in enumerate(times) if moment >= current_hour),
            None,
        )
        if start_idx is None:
            raise OpenMeteoResponseError(
                f"Open-Meteo hourly response for ({lat}, {lng}) has no hour at or "
                f"after {current_hour.isoformat()}"
            )
        end_idx = start_idx + hours
        if end_idx > len(data.hourly.precipitation):
            available = len(data.hourly.precipitation) - start_idx
            raise OpenMeteoResponseError(
                f"Open-Meteo hourly response for ({lat}, {lng}) has only {available} "
                f"hour(s) from {times[start_idx].isoformat()}; need {hours}"
            )

        cleaned: list[float] = []
        for val in data.hourly.precipitation[start_idx:end_idx]:
            if val is None or not math.isfinite(val) or val < 0.0:
                raise OpenMeteoResponseError(
                    f"invalid hourly precipitation value for ({lat}, {lng}): {val!r}"
                )
            cleaned.append(round(float(val), 6))

        return HourlyRainfallSeries(
            hourly_mm_h=tuple(cleaned),
            observed_at=times[start_idx],
            latitude=data.latitude,
            longitude=data.longitude,
        )

    @staticmethod
    def _parse_hourly_time(
        raw_time: str,
        utc_offset_seconds: int,
        lat: float,
        lng: float,
    ) -> datetime:
        try:
            parsed = datetime.fromisoformat(raw_time)
        except ValueError as exc:
            raise OpenMeteoResponseError(
                f"invalid Open-Meteo hourly timestamp for ({lat}, {lng}): {raw_time!r}"
            ) from exc
        if parsed.tzinfo is None:
            return (parsed - timedelta(seconds=utc_offset_seconds)).replace(tzinfo=UTC)
        return parsed.astimezone(UTC)

    @staticmethod
    def _parse_observed_at(data: _OpenMeteoResponse) -> datetime:
        try:
            raw_time = datetime.fromisoformat(data.current.time)
        except ValueError as exc:
            raise OpenMeteoResponseError(
                f"invalid Open-Meteo timestamp: {data.current.time!r}"
            ) from exc

        if raw_time.tzinfo is None:
            # Open-Meteo local timestamps are naive; subtract the offset it
            # reports for the requested timezone to obtain UTC.
            return (raw_time - timedelta(seconds=data.utc_offset_seconds)).replace(
                tzinfo=UTC
            )
        return raw_time.astimezone(UTC)

    @staticmethod
    def _error_reason(response: httpx.Response) -> str:
        try:
            payload: Any = response.json()
        except ValueError:
            return response.text.strip()[:200] or f"HTTP {response.status_code}"

        if isinstance(payload, dict):
            error = payload.get("error")
            if isinstance(error, dict) and isinstance(error.get("message"), str):
                return error["message"]
            if isinstance(error, str) and error:
                return error
            reason = payload.get("reason")
            if isinstance(reason, str) and reason:
                return reason
        return f"HTTP {response.status_code}"


__all__ = [
    "DEFAULT_BASE_URL",
    "HourlyRainfallSeries",
    "OpenMeteoClient",
    "OpenMeteoError",
    "OpenMeteoRequestError",
    "OpenMeteoResponseError",
    "RainfallReading",
]
