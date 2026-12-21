"""Security helpers: constant-time passcode verification and rate limiting."""

from __future__ import annotations

import hmac
import logging
import os
import threading
import time
from collections import deque
from collections.abc import Callable

from fastapi import Request

from backend.api.errors import ApiError

logger = logging.getLogger(__name__)

DEFAULT_RATE_LIMIT_POINTS_PER_HOUR = 10
RATE_LIMIT_WINDOW_SECONDS = 3600.0


def parse_positive_int_env(name: str, default: int) -> int:
    """Parse a positive integer environment variable, falling back to `default`."""
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        logger.warning("invalid integer for %s=%r; using default %d", name, raw, default)
        return default
    if value <= 0:
        logger.warning("non-positive integer for %s=%d; using default %d", name, value, default)
        return default
    return value


def verify_admin_passcode(provided: str | None) -> None:
    """Verify `X-Admin-Passcode` against `ADMIN_PASSCODE` in constant time.

    Fails closed (401 `unauthorized`) if `ADMIN_PASSCODE` is unset or empty.
    """
    expected = os.getenv("ADMIN_PASSCODE", "")
    if not expected:
        logger.warning("ADMIN_PASSCODE is not configured; rejecting POST /points request")
        raise ApiError(401, "unauthorized", "Admin passcode is not configured")

    if not provided:
        raise ApiError(401, "unauthorized", "Missing admin passcode")

    if not hmac.compare_digest(provided.encode("utf-8"), expected.encode("utf-8")):
        raise ApiError(401, "unauthorized", "Invalid admin passcode")


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by client identifier."""

    def __init__(
        self,
        max_requests: int = DEFAULT_RATE_LIMIT_POINTS_PER_HOUR,
        window_seconds: float = RATE_LIMIT_WINDOW_SECONDS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_requests <= 0:
            raise ValueError("max_requests must be positive")
        if window_seconds <= 0:
            raise ValueError("window_seconds must be positive")
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    @property
    def max_requests(self) -> int:
        return self._max_requests

    def check(self, key: str) -> None:
        """Record one attempt for `key` or raise 429 `rate_limited` when over quota."""
        now = self._clock()
        cutoff = now - self._window_seconds
        with self._lock:
            bucket = self._buckets.get(key)
            if bucket is None:
                bucket = deque()
                self._buckets[key] = bucket
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self._max_requests:
                raise ApiError(
                    429,
                    "rate_limited",
                    "Too many point creation requests; please try again later",
                )
            bucket.append(now)

    def reset(self) -> None:
        """Clear all recorded request timestamps."""
        with self._lock:
            self._buckets.clear()


_limiter_lock = threading.Lock()
_default_limiter: SlidingWindowRateLimiter | None = None
_default_limiter_max: int | None = None


def get_points_rate_limiter() -> SlidingWindowRateLimiter:
    """Return the process-wide rate limiter for `POST /points` (overridden in tests)."""
    global _default_limiter, _default_limiter_max
    max_requests = parse_positive_int_env(
        "RATE_LIMIT_POINTS_PER_HOUR",
        DEFAULT_RATE_LIMIT_POINTS_PER_HOUR,
    )
    with _limiter_lock:
        if _default_limiter is None or _default_limiter_max != max_requests:
            _default_limiter = SlidingWindowRateLimiter(
                max_requests=max_requests,
                window_seconds=RATE_LIMIT_WINDOW_SECONDS,
            )
            _default_limiter_max = max_requests
        return _default_limiter


def get_client_key(request: Request) -> str:
    """Return the rate-limit bucket key for an incoming request."""
    return request.client.host if request.client is not None else "unknown"


__all__ = [
    "DEFAULT_RATE_LIMIT_POINTS_PER_HOUR",
    "RATE_LIMIT_WINDOW_SECONDS",
    "SlidingWindowRateLimiter",
    "get_client_key",
    "get_points_rate_limiter",
    "parse_positive_int_env",
    "verify_admin_passcode",
]
