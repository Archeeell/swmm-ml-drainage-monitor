"""Tests for the Open-Meteo client, using recorded fixtures plus synthetic errors."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import httpx
import pytest

from backend.worker.open_meteo import (
    OpenMeteoClient,
    OpenMeteoRequestError,
    OpenMeteoResponseError,
)

FIXTURES = Path(__file__).parent / "fixtures"


def _fixture(name: str) -> dict[str, Any]:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


def _client(
    handler: Callable[[httpx.Request], httpx.Response],
    *,
    sleep: list[float] | None = None,
    **kwargs: Any,
) -> OpenMeteoClient:
    transport = httpx.MockTransport(handler)
    return OpenMeteoClient(
        client=httpx.Client(transport=transport),
        sleep=(sleep.append if sleep is not None else (lambda _delay: None)),
        **kwargs,
    )


def test_parses_the_recorded_fixture_as_hourly_intensity() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_fixture("open_meteo_current.json"))

    reading = _client(handler).fetch_current_rainfall(-8.65, 115.216)

    # 0.13 mm over a 900 s interval = 0.52 mm/h.
    assert reading.rainfall_intensity_mm_h == pytest.approx(0.52)
    assert reading.observed_at == datetime(2026, 12, 13, 6, 30, tzinfo=UTC)
    assert reading.latitude == pytest.approx(-8.681898)
    assert reading.longitude == pytest.approx(115.193794)
    assert reading.source == "open-meteo"

    assert len(requests) == 1
    params = requests[0].url.params
    assert params["current"] == "precipitation"
    assert params["timezone"] == "UTC"
    assert params["precipitation_unit"] == "mm"
    assert float(params["latitude"]) == pytest.approx(-8.65)
    assert float(params["longitude"]) == pytest.approx(115.216)


def test_uses_the_reported_interval_for_the_conversion() -> None:
    payload = _fixture("open_meteo_current.json")
    payload["current"]["interval"] = 3600
    payload["current"]["precipitation"] = 3.2

    reading = _client(
        lambda request: httpx.Response(200, json=payload)
    ).fetch_current_rainfall(-8.65, 115.216)

    assert reading.rainfall_intensity_mm_h == pytest.approx(3.2)


def test_retries_a_server_error_then_succeeds() -> None:
    fixture = _fixture("open_meteo_current.json")
    responses = [
        httpx.Response(503, json={"error": {"message": "temporarily unavailable"}}),
        httpx.Response(200, json=fixture),
    ]
    calls: list[httpx.Request] = []
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return responses[len(calls) - 1]

    reading = _client(handler, sleep=sleeps).fetch_current_rainfall(-8.65, 115.216)

    assert reading.rainfall_intensity_mm_h == pytest.approx(0.52)
    assert len(calls) == 2
    assert sleeps == [0.5]


def test_retries_a_network_error_then_succeeds() -> None:
    fixture = _fixture("open_meteo_current.json")
    attempts: list[int] = []
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts.append(1)
        if len(attempts) < 3:
            raise httpx.ConnectError("connection refused", request=request)
        return httpx.Response(200, json=fixture)

    reading = _client(handler, sleep=sleeps).fetch_current_rainfall(-8.65, 115.216)

    assert reading.rainfall_intensity_mm_h == pytest.approx(0.52)
    assert len(attempts) == 3
    assert sleeps == [0.5, 1.0]


def test_gives_up_after_max_attempts_with_exponential_backoff() -> None:
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"message": "rate limited"}})

    client = _client(handler, sleep=sleeps, max_attempts=3)

    with pytest.raises(OpenMeteoRequestError, match="after 3 attempt"):
        client.fetch_current_rainfall(-8.65, 115.216)

    assert sleeps == [0.5, 1.0]


def test_caps_the_backoff_delay() -> None:
    sleeps: list[float] = []

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, json={"error": {"message": "boom"}})

    client = _client(
        handler,
        sleep=sleeps,
        max_attempts=3,
        backoff_seconds=10.0,
        max_backoff_seconds=12.0,
    )

    with pytest.raises(OpenMeteoRequestError):
        client.fetch_current_rainfall(-8.65, 115.216)

    assert sleeps == [10.0, 12.0]


def test_does_not_retry_a_client_error_and_reports_the_reason() -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(400, json=_fixture("open_meteo_error.json"))

    with pytest.raises(OpenMeteoResponseError, match="not_a_variable"):
        _client(handler).fetch_current_rainfall(-8.65, 115.216)

    assert len(calls) == 1


def test_rejects_a_non_json_response() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>gateway</html>")

    with pytest.raises(OpenMeteoResponseError, match="non-JSON"):
        _client(handler).fetch_current_rainfall(-8.65, 115.216)


def test_rejects_a_payload_without_current_values() -> None:
    payload = _fixture("open_meteo_current.json")
    del payload["current"]

    with pytest.raises(OpenMeteoResponseError, match="current"):
        _client(lambda request: httpx.Response(200, json=payload)).fetch_current_rainfall(
            -8.65, 115.216
        )


def test_rejects_negative_precipitation() -> None:
    payload = _fixture("open_meteo_current.json")
    payload["current"]["precipitation"] = -0.1

    with pytest.raises(OpenMeteoResponseError, match="precipitation"):
        _client(lambda request: httpx.Response(200, json=payload)).fetch_current_rainfall(
            -8.65, 115.216
        )


def test_rejects_a_non_mm_precipitation_unit() -> None:
    payload = _fixture("open_meteo_current.json")
    payload["current_units"]["precipitation"] = "inch"

    with pytest.raises(OpenMeteoResponseError, match="'inch'"):
        _client(lambda request: httpx.Response(200, json=payload)).fetch_current_rainfall(
            -8.65, 115.216
        )


def test_rejects_an_unparsable_timestamp() -> None:
    payload = _fixture("open_meteo_current.json")
    payload["current"]["time"] = "not-a-time"

    with pytest.raises(OpenMeteoResponseError, match="timestamp"):
        _client(lambda request: httpx.Response(200, json=payload)).fetch_current_rainfall(
            -8.65, 115.216
        )


@pytest.mark.parametrize(
    ("lat", "lng"),
    [(91.0, 115.0), (-91.0, 115.0), (-8.65, 181.0), (-8.65, -181.0), (float("nan"), 115.0)],
)
def test_validates_coordinates_before_calling_the_api(lat: float, lng: float) -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={})

    with pytest.raises(ValueError):
        _client(handler).fetch_current_rainfall(lat, lng)

    assert calls == []


def test_requires_at_least_one_attempt() -> None:
    with pytest.raises(ValueError, match="max_attempts"):
        OpenMeteoClient(max_attempts=0)


def _hourly_payload(
    *,
    count: int = 48,
    start: datetime = datetime(2026, 12, 13, tzinfo=UTC),
) -> dict[str, Any]:
    return {
        "latitude": -8.681898,
        "longitude": 115.193794,
        "utc_offset_seconds": 0,
        "hourly_units": {"time": "iso8601", "precipitation": "mm"},
        "hourly": {
            "time": [
                (start + timedelta(hours=index)).strftime("%Y-%m-%dT%H:%M")
                for index in range(count)
            ],
            "precipitation": [float(index) for index in range(count)],
        },
    }


def test_hourly_fetch_slices_24h_from_the_current_utc_hour() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_hourly_payload())

    client = _client(
        handler,
        now=lambda: datetime(2026, 12, 13, 6, 20, tzinfo=UTC),
    )
    series = client.fetch_hourly_rainfall(-8.65, 115.216)

    assert len(series.hourly_mm_h) == 24
    assert series.hourly_mm_h[0] == pytest.approx(6.0)
    assert series.hourly_mm_h[-1] == pytest.approx(29.0)
    assert series.observed_at == datetime(2026, 12, 13, 6, 0, tzinfo=UTC)
    assert series.latitude == pytest.approx(-8.681898)
    assert series.longitude == pytest.approx(115.193794)
    assert series.source == "open-meteo"

    assert len(requests) == 1
    params = requests[0].url.params
    assert params["hourly"] == "precipitation"
    assert params["timezone"] == "UTC"
    assert params["precipitation_unit"] == "mm"
    assert params["forecast_days"] == "2"


def test_hourly_fetch_rejects_a_window_shorter_than_requested() -> None:
    client = _client(
        lambda request: httpx.Response(200, json=_hourly_payload(count=24)),
        now=lambda: datetime(2026, 12, 13, 23, 5, tzinfo=UTC),
    )

    with pytest.raises(OpenMeteoResponseError, match="need 24"):
        client.fetch_hourly_rainfall(-8.65, 115.216)


def test_hourly_fetch_rejects_a_series_that_ends_before_the_current_hour() -> None:
    client = _client(
        lambda request: httpx.Response(200, json=_hourly_payload(count=6)),
        now=lambda: datetime(2026, 12, 13, 12, 0, tzinfo=UTC),
    )

    with pytest.raises(OpenMeteoResponseError, match="no hour at or after"):
        client.fetch_hourly_rainfall(-8.65, 115.216)


@pytest.mark.parametrize("bad_value", [-0.1, None])
def test_hourly_fetch_rejects_invalid_precipitation_values(
    bad_value: float | None,
) -> None:
    payload = _hourly_payload()
    payload["hourly"]["precipitation"][8] = bad_value
    client = _client(
        lambda request: httpx.Response(200, json=payload),
        now=lambda: datetime(2026, 12, 13, 6, 0, tzinfo=UTC),
    )

    with pytest.raises(OpenMeteoResponseError, match="invalid hourly precipitation"):
        client.fetch_hourly_rainfall(-8.65, 115.216)


def test_hourly_fetch_rejects_a_non_mm_precipitation_unit() -> None:
    payload = _hourly_payload()
    payload["hourly_units"]["precipitation"] = "inch"
    client = _client(
        lambda request: httpx.Response(200, json=payload),
        now=lambda: datetime(2026, 12, 13, 6, 0, tzinfo=UTC),
    )

    with pytest.raises(OpenMeteoResponseError, match="'inch'"):
        client.fetch_hourly_rainfall(-8.65, 115.216)
