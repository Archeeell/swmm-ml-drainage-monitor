"""Hourly prediction worker.

For every active point the worker:

1. fetches the current rainfall from Open-Meteo (per point, with retry),
2. validates the point's static parameters against `shared/params.schema.json`,
3. predicts the overflow rate with the configured `core` predictor,
4. derives the status from `core/config/thresholds.json`,
5. atomically writes `points/{id}.latest` and a new reading,
6. finally writes `meta/system`.

Rainfall above the model's training range is not extrapolated. When the v5.2
model reports `prediction_state` `out_of_range` or `no_rain` for live weather,
that is recorded as a valid outcome (`status: unknown`, overflow 0, with the
rain summary / out-of-range features) instead of a failed point. Only real
failures (Open-Meteo errors, invalid parameters, invalid predictor output)
leave a point untouched and count as failed. A failed point is never filled
with a made-up value.

Local run (PowerShell, repo root, backend venv active). `backend/.env` is
loaded automatically, including `GOOGLE_APPLICATION_CREDENTIALS`:

    python -m backend.worker.run --dry-run   # read + predict, write nothing
    python -m backend.worker.run             # live run

Exit code is 1 only when every point failed, so a partial Open-Meteo outage
does not mark the hourly job as broken.
"""

from __future__ import annotations

import argparse
import logging
import math
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Protocol

from backend.core.predictor import ModelInfo, Predictor, get_predictor
from backend.core.schema import (
    ParamsSchemaFile,
    get_params_schema,
    is_within_training_range,
    validate_static_params,
)
from backend.core.site_profile import (
    JunctionPrediction,
    OutOfRangeFeature,
    PredictionState,
    RainSummary,
)
from backend.core.status import (
    StatusCode,
    Thresholds,
    get_thresholds,
)
from backend.worker.open_meteo import HourlyRainfallSeries, OpenMeteoClient, RainfallReading
from backend.worker.store import (
    FirestoreWorkerStore,
    PointRecord,
    WorkerStatus,
    WorkerStore,
)

BACKEND_DIR = Path(__file__).resolve().parents[1]
ENV_FILE = BACKEND_DIR / ".env"

logger = logging.getLogger("backend.worker")


class RainfallSource(Protocol):
    """Anything that can provide current rainfall for a coordinate."""

    def fetch_current_rainfall(self, lat: float, lng: float) -> RainfallReading:
        """Return the current rainfall intensity (mm/h)."""
        ...


class RainfallOutOfRangeError(ValueError):
    """Rainfall outside the model training range; never extrapolate."""


@dataclass(frozen=True)
class Prediction:
    """A validated prediction for one point."""

    status: StatusCode
    rainfall_intensity: float
    overflow_rate_m3s: float
    observed_at: datetime
    prediction_state: PredictionState = "ok"
    priority_order: tuple[str, ...] = ()
    junctions: tuple[JunctionPrediction, ...] = ()
    rain_summary: RainSummary | None = None
    out_of_range_features: tuple[OutOfRangeFeature, ...] = ()


@dataclass(frozen=True)
class PointOutcome:
    """Result of one point in one worker run."""

    point_id: str
    name: str
    status: StatusCode | None = None
    rainfall_intensity: float | None = None
    overflow_rate_m3s: float | None = None
    observed_at: datetime | None = None
    prediction_state: PredictionState | None = None
    error: str | None = None

    @property
    def ok(self) -> bool:
        return self.error is None


@dataclass(frozen=True)
class RunReport:
    """Summary of one worker run."""

    run_at: datetime
    outcomes: tuple[PointOutcome, ...]
    worker_status: WorkerStatus
    model: ModelInfo
    params_schema_version: str
    dry_run: bool = False

    @property
    def succeeded(self) -> tuple[PointOutcome, ...]:
        return tuple(outcome for outcome in self.outcomes if outcome.ok)

    @property
    def failed(self) -> tuple[PointOutcome, ...]:
        return tuple(outcome for outcome in self.outcomes if not outcome.ok)


def _utcnow() -> datetime:
    return datetime.now(UTC)


def _as_utc(value: datetime) -> datetime:
    return value.astimezone(UTC) if value.tzinfo is not None else value.replace(tzinfo=UTC)


def _error_message(exc: Exception, limit: int = 300) -> str:
    message = f"{type(exc).__name__}: {exc}"
    return message if len(message) <= limit else f"{message[: limit - 3]}..."


def _validated_params(
    point: PointRecord,
    schema: ParamsSchemaFile,
) -> dict[str, float]:
    validated = validate_static_params(point.params, schema)
    return {key: float(value) for key, value in validated.model_dump().items()}


def _worker_status(outcomes: Sequence[PointOutcome]) -> WorkerStatus:
    if not outcomes:
        return "ok"
    failures = sum(1 for outcome in outcomes if not outcome.ok)
    if failures == 0:
        return "ok"
    if failures == len(outcomes):
        return "error"
    return "partial"


def _predict_point(
    point: PointRecord,
    *,
    source: RainfallSource,
    predictor: Predictor,
    schema: ParamsSchemaFile,
    thresholds: Thresholds,
) -> Prediction:
    params = _validated_params(point, schema)
    hourly_series: Sequence[float] | None = None
    if predictor.model_info.kind == "model" and hasattr(source, "fetch_hourly_rainfall"):
        hourly: HourlyRainfallSeries = source.fetch_hourly_rainfall(point.lat, point.lng)
        hourly_series = hourly.hourly_mm_h
        rainfall = max(hourly_series)
        observed_at = hourly.observed_at
    else:
        reading = source.fetch_current_rainfall(point.lat, point.lng)
        rainfall = reading.rainfall_intensity_mm_h
        observed_at = reading.observed_at

    if hourly_series is None and not is_within_training_range(rainfall, schema):
        raise RainfallOutOfRangeError(
            f"rainfall {rainfall} mm/h is outside the training range "
            f"({schema.dynamic.min}..{schema.dynamic.max} mm/h); not extrapolated"
        )

    if hasattr(predictor, "predict_site"):
        site_pred = predictor.predict_site(
            params,
            rainfall,
            site_profile=point.site_profile,
            hourly_rainfall_mm=hourly_series,
            site_id=point.id,
            lat=point.lat,
            lng=point.lng,
            thresholds=thresholds,
        )
    else:
        rate_raw = float(predictor.predict(params, rainfall))
        if not math.isfinite(rate_raw) or rate_raw < 0:
            raise ValueError(f"predictor returned an invalid overflow rate: {rate_raw!r}")
        from backend.core.site_profile import SitePrediction
        from backend.core.status import status_from_rate

        site_pred = SitePrediction(
            overflow_rate_m3s=rate_raw,
            status=status_from_rate(rate_raw, thresholds),
        )
    rate = float(site_pred.overflow_rate_m3s)
    if not math.isfinite(rate) or rate < 0:
        raise ValueError(f"predictor returned an invalid overflow rate: {rate!r}")

    # `out_of_range`/`no_rain` are explicit model states (status "unknown",
    # overflow 0, never labelled safe); they are recorded, not extrapolated.
    return Prediction(
        status=site_pred.status,
        rainfall_intensity=rainfall,
        overflow_rate_m3s=rate,
        observed_at=observed_at,
        prediction_state=site_pred.prediction_state,
        priority_order=site_pred.priority_order,
        junctions=site_pred.junctions,
        rain_summary=site_pred.rain_summary,
        out_of_range_features=site_pred.out_of_range_features,
    )


def run_worker(
    store: WorkerStore,
    source: RainfallSource,
    predictor: Predictor,
    *,
    dry_run: bool = False,
    now: Callable[[], datetime] = _utcnow,
    schema: ParamsSchemaFile | None = None,
    thresholds: Thresholds | None = None,
) -> RunReport:
    """Run one prediction pass over every active point."""
    resolved_schema = schema if schema is not None else get_params_schema()
    resolved_thresholds = thresholds if thresholds is not None else get_thresholds()
    run_at = _as_utc(now())
    model = predictor.model_info

    points = tuple(store.load_active_points())
    logger.info("loaded %d active point(s)", len(points))

    outcomes: list[PointOutcome] = []
    for point in points:
        try:
            prediction = _predict_point(
                point,
                source=source,
                predictor=predictor,
                schema=resolved_schema,
                thresholds=resolved_thresholds,
            )
            if not dry_run:
                extra_kwargs: dict[str, object] = {}
                if model.kind == "model":
                    extra_kwargs = {
                        "prediction_state": prediction.prediction_state,
                        "priority_order": prediction.priority_order or None,
                        "junctions": prediction.junctions or None,
                        "rain_summary": prediction.rain_summary,
                        "out_of_range_features": prediction.out_of_range_features or None,
                    }
                store.write_prediction(
                    point.id,
                    rainfall_intensity=prediction.rainfall_intensity,
                    overflow_rate_m3s=prediction.overflow_rate_m3s,
                    status=prediction.status,
                    model_version=model.version,
                    is_stub=model.is_stub,
                    observed_at=prediction.observed_at,
                    updated_at=run_at,
                    **extra_kwargs,
                )
        except Exception as exc:  # noqa: BLE001 - one bad point must not stop the run
            logger.warning(
                "point %s (%s) failed: %s",
                point.id,
                point.name,
                _error_message(exc),
            )
            outcomes.append(
                PointOutcome(
                    point_id=point.id,
                    name=point.name,
                    error=_error_message(exc),
                )
            )
        else:
            logger.info(
                "point %s (%s): rain=%.3f mm/h overflow=%.6f m3/s status=%s state=%s",
                point.id,
                point.name,
                prediction.rainfall_intensity,
                prediction.overflow_rate_m3s,
                prediction.status,
                prediction.prediction_state,
            )
            outcomes.append(
                PointOutcome(
                    point_id=point.id,
                    name=point.name,
                    status=prediction.status,
                    rainfall_intensity=prediction.rainfall_intensity,
                    overflow_rate_m3s=prediction.overflow_rate_m3s,
                    observed_at=prediction.observed_at,
                    prediction_state=prediction.prediction_state,
                )
            )

    worker_status = _worker_status(outcomes)
    if not dry_run:
        store.write_system_meta(
            last_worker_run=run_at,
            worker_status=worker_status,
            model=model,
            params_schema_version=resolved_schema.version,
        )

    return RunReport(
        run_at=run_at,
        outcomes=tuple(outcomes),
        worker_status=worker_status,
        model=model,
        params_schema_version=resolved_schema.version,
        dry_run=dry_run,
    )


def _load_env() -> None:
    from dotenv import load_dotenv

    if ENV_FILE.is_file():
        load_dotenv(ENV_FILE, override=False)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Predict every active drainage point once and write Firestore.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Read points and predict, but write nothing to Firestore",
    )
    parser.add_argument(
        "--service-account",
        help="Service account JSON path. Falls back to FIREBASE_SERVICE_ACCOUNT_JSON, "
        "then GOOGLE_APPLICATION_CREDENTIALS from backend/.env.",
    )
    parser.add_argument("--project", help="Google Cloud project ID (optional)")
    parser.add_argument(
        "--verbose",
        action="store_true",
        help="Enable debug logging",
    )
    return parser


def _print_report(report: RunReport) -> None:
    total = len(report.outcomes)
    print(
        f"worker status: {report.worker_status} "
        f"({len(report.succeeded)}/{total} point(s) ok)"
    )
    print(
        f"model: {report.model.kind} {report.model.version} "
        f"(is_stub={str(report.model.is_stub).lower()})"
    )
    for outcome in report.outcomes:
        if outcome.ok:
            state = (
                f", state={outcome.prediction_state}"
                if outcome.prediction_state not in (None, "ok")
                else ""
            )
            print(
                f"  ok   {outcome.point_id} {outcome.name}: "
                f"rain={outcome.rainfall_intensity} mm/h, "
                f"overflow={outcome.overflow_rate_m3s} m3/s, "
                f"status={outcome.status}{state}"
            )
        else:
            print(f"  fail {outcome.point_id} {outcome.name}: {outcome.error}")
    if report.dry_run:
        print("dry run: nothing written")


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point. Returns a process exit code."""
    args = _build_parser().parse_args(argv)
    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    # One line per Open-Meteo request is noise; worker logs carry the outcome.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    _load_env()

    try:
        predictor = get_predictor()
        schema = get_params_schema()
    except (NotImplementedError, FileNotFoundError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    try:
        from backend.core.firebase import FirebaseConfigError, get_firestore_client

        db = get_firestore_client(args.service_account, args.project)
    except (FirebaseConfigError, FileNotFoundError, ValueError) as exc:
        print(f"error: Firebase is not configured: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:  # noqa: BLE001 - CLI boundary, print instead of traceback
        print(f"error: could not connect to Firestore: {exc}", file=sys.stderr)
        return 1

    store = FirestoreWorkerStore(db)
    try:
        with OpenMeteoClient() as source:
            report = run_worker(
                store,
                source,
                predictor,
                dry_run=args.dry_run,
                schema=schema,
            )
    except Exception as exc:  # noqa: BLE001 - CLI boundary, print instead of traceback
        logger.exception("worker run failed")
        print(f"error: worker run failed: {exc}", file=sys.stderr)
        return 1

    _print_report(report)
    return 1 if report.worker_status == "error" else 0


if __name__ == "__main__":
    raise SystemExit(main())
