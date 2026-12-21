"""Shared API error envelope matching docs/API-CONTRACT.md."""

from __future__ import annotations

from typing import Literal

from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import ValidationError

ApiErrorCode = Literal[
    "validation_error",
    "unauthorized",
    "rate_limited",
    "point_limit_reached",
    "out_of_bounds",
    "out_of_range",
    "internal_error",
]

_LOC_PREFIXES = frozenset({"body", "query", "path", "header"})


class ApiError(Exception):
    """Structured API exception serialized into the contract error envelope."""

    def __init__(
        self,
        status_code: int,
        code: ApiErrorCode,
        message: str,
        fields: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.fields = fields


def api_error_response(
    status_code: int,
    code: ApiErrorCode,
    message: str,
    fields: dict[str, str] | None = None,
) -> JSONResponse:
    """Build a JSONResponse following the `{ "error": { code, message, fields? } }` contract."""
    payload: dict[str, object] = {
        "code": code,
        "message": message,
    }
    if fields:
        payload["fields"] = fields
    return JSONResponse(status_code=status_code, content={"error": payload})


def map_pydantic_error_type(error_type: str) -> str:
    """Map a pydantic error type string to a compact contract field error code."""
    if error_type in {
        "greater_than_equal",
        "less_than_equal",
        "greater_than",
        "less_than",
    }:
        return "out_of_range"
    if error_type == "missing":
        return "required"
    if error_type == "extra_forbidden":
        return "unknown_field"
    return "validation_error"


def fields_from_validation_error(
    error: ValidationError | RequestValidationError,
    *,
    prefix: str = "",
) -> dict[str, str]:
    """Extract a `field_path -> error_code` dict from a pydantic/FastAPI validation error."""
    fields: dict[str, str] = {}
    for issue in error.errors():
        parts = [str(part) for part in issue.get("loc", ())]
        if parts and parts[0] in _LOC_PREFIXES:
            parts = parts[1:]
        if prefix:
            parts = [prefix, *parts]
        key = ".".join(parts) or prefix or "body"
        fields[key] = map_pydantic_error_type(str(issue.get("type", "")))
    return fields


__all__ = [
    "ApiError",
    "ApiErrorCode",
    "api_error_response",
    "fields_from_validation_error",
    "map_pydantic_error_type",
]
