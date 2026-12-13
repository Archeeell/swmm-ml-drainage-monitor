"""Seed the Firestore `points` collection.

Reads real point data from `data/points.json` (Civil teammate) when the file
exists. Otherwise falls back to six demo points around Denpasar, flagged
`is_demo: true` and `is_stub: true` so the UI shows the demo-data badge.

Every point is validated against `shared/params.schema.json` and the Bali
bounds before anything is written. Nothing is written with `--dry-run`.

PowerShell (from the repo root, with the backend venv active):

    $env:GOOGLE_APPLICATION_CREDENTIALS = "C:/path/to/service-account.json"
    python -m backend.scripts.seed_points --dry-run
    python -m backend.scripts.seed_points --replace

`--replace` deletes existing points (and their readings) first, which is the
only way to reseed safely because point IDs are Firestore auto-IDs.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING

from pydantic import ValidationError

if __package__ in (None, ""):  # allow `python backend/scripts/seed_points.py`
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from backend.core.geo import BALI_BOUNDS, Bounds, is_within_bounds  # noqa: E402
from backend.core.schema import (  # noqa: E402
    ParamsSchemaFile,
    get_params_schema,
    validate_static_params,
)

if TYPE_CHECKING:
    from google.cloud.firestore import Client, DocumentReference

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_POINTS_PATH = REPO_ROOT / "data" / "points.json"
DEMO_POINTS_PATH = Path(__file__).resolve().parent / "demo_points.json"
POINTS_COLLECTION = "points"
READINGS_COLLECTION = "readings"
BATCH_LIMIT = 400

DEFAULT_MAX_POINTS = 20


class SeedError(ValueError):
    """Invalid seed input; printed to the user without a stack trace."""


@dataclass(frozen=True)
class SeedPoint:
    """A validated point ready to be written to Firestore."""

    name: str
    lat: float
    lng: float
    params: dict[str, float]
    is_demo: bool
    is_stub: bool


@dataclass(frozen=True)
class SeedPlan:
    """The resolved seed source and its validated points."""

    points: tuple[SeedPoint, ...]
    source_path: Path
    is_demo: bool


def _read_json_list(path: Path) -> list[object]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise SeedError(f"file not found: {path}") from exc
    except json.JSONDecodeError as exc:
        raise SeedError(f"file is not valid JSON: {path}") from exc
    if not isinstance(raw, list):
        raise SeedError(f"{path}: expected a JSON array of points")
    if not raw:
        raise SeedError(f"{path}: the point list is empty")
    return raw


def _number(value: object, where: str) -> float:
    if isinstance(value, bool) or not isinstance(value, int | float):
        raise SeedError(f"{where}: expected a number")
    number = float(value)
    if not math.isfinite(number):
        raise SeedError(f"{where}: expected a finite number")
    return number


def _parse_entry(
    index: int,
    raw: object,
    *,
    is_demo: bool,
    is_stub: bool,
    schema: ParamsSchemaFile,
    bounds: Bounds,
) -> SeedPoint:
    where = f"entry #{index + 1}"
    if not isinstance(raw, dict):
        raise SeedError(f"{where}: expected an object")

    name = raw.get("name")
    if not isinstance(name, str) or not name.strip():
        raise SeedError(f"{where}.name: expected a non-empty string")
    lat = _number(raw.get("lat"), f"{where}.lat")
    lng = _number(raw.get("lng"), f"{where}.lng")
    if not is_within_bounds(lat, lng, bounds):
        raise SeedError(
            f"{where}: coordinates ({lat}, {lng}) are outside the Bali bounds "
            f"({bounds.south}..{bounds.north}, {bounds.west}..{bounds.east})"
        )

    params_raw = raw.get("params")
    if not isinstance(params_raw, dict):
        raise SeedError(f"{where}.params: expected an object")
    try:
        validated = validate_static_params(params_raw, schema)
    except ValidationError as exc:
        details = "; ".join(
            f"{'.'.join(str(part) for part in issue['loc'])}: {issue['msg']}"
            for issue in exc.errors()
        )
        raise SeedError(f"{where}.params: {details}") from exc

    return SeedPoint(
        name=name.strip(),
        lat=lat,
        lng=lng,
        params={key: float(value) for key, value in validated.model_dump().items()},
        is_demo=is_demo,
        is_stub=is_stub,
    )


def load_seed_points(
    data_path: str | Path = DATA_POINTS_PATH,
    *,
    schema: ParamsSchemaFile | None = None,
    bounds: Bounds = BALI_BOUNDS,
) -> SeedPlan:
    """Load `data/points.json`, or the demo points when it does not exist."""
    resolved_schema = schema if schema is not None else get_params_schema()
    data_path = Path(data_path)

    if data_path.exists():
        source_path = data_path
        is_demo = False
        raw_points = _read_json_list(data_path)
    else:
        source_path = DEMO_POINTS_PATH
        is_demo = True
        raw_points = _read_json_list(DEMO_POINTS_PATH)

    points = tuple(
        _parse_entry(
            index,
            raw,
            is_demo=is_demo,
            is_stub=is_demo,
            schema=resolved_schema,
            bounds=bounds,
        )
        for index, raw in enumerate(raw_points)
    )
    return SeedPlan(points=points, source_path=source_path, is_demo=is_demo)


def ensure_point_cap(points: Sequence[SeedPoint], max_points: int) -> None:
    """Reject seeds that would exceed the configured point limit."""
    if max_points < 1:
        raise SeedError(f"MAX_POINTS must be at least 1, got {max_points}")
    if len(points) > max_points:
        raise SeedError(f"{len(points)} points exceed MAX_POINTS={max_points}")


def build_point_document(
    point: SeedPoint,
    created_at: datetime,
) -> dict[str, object]:
    """Build the Firestore document for `points/{pointId}`.

    `latest` is intentionally absent: the worker writes it after the first
    prediction, and the UI shows `unknown` until then.
    """
    return {
        "name": point.name,
        "lat": point.lat,
        "lng": point.lng,
        "params": dict(point.params),
        "is_active": True,
        "is_demo": point.is_demo,
        "is_stub": point.is_stub,
        "created_at": created_at,
    }


def _get_client(service_account: str | None, project: str | None) -> Client:
    import firebase_admin
    from firebase_admin import credentials, firestore

    try:
        app = firebase_admin.get_app()
    except ValueError:
        credential = None
        raw_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
        if raw_json:
            credential = credentials.Certificate(json.loads(raw_json))
        elif service_account:
            credential = credentials.Certificate(service_account)
        options = {"projectId": project} if project else None
        app = firebase_admin.initialize_app(credential, options)
    return firestore.client(app)


def _has_points(db: Client) -> bool:
    return next(iter(db.collection(POINTS_COLLECTION).limit(1).stream()), None) is not None


def _delete_readings(db: Client, point_ref: DocumentReference) -> None:
    while True:
        documents = list(point_ref.collection(READINGS_COLLECTION).limit(BATCH_LIMIT).stream())
        if not documents:
            return
        batch = db.batch()
        for document in documents:
            batch.delete(document.reference)
        batch.commit()


def _delete_all_points(db: Client) -> int:
    deleted = 0
    while True:
        documents = list(db.collection(POINTS_COLLECTION).limit(BATCH_LIMIT).stream())
        if not documents:
            return deleted
        for document in documents:
            _delete_readings(db, document.reference)
            document.reference.delete()
            deleted += 1


def write_points(
    db: Client,
    points: Sequence[SeedPoint],
    *,
    created_at: datetime | None = None,
) -> int:
    """Write every point with a Firestore auto-ID; returns the number written."""
    timestamp = created_at if created_at is not None else datetime.now(UTC)
    batch = db.batch()
    pending = 0
    written = 0

    for point in points:
        reference = db.collection(POINTS_COLLECTION).document()
        batch.set(reference, build_point_document(point, timestamp))
        pending += 1
        written += 1
        if pending >= BATCH_LIMIT:
            batch.commit()
            batch = db.batch()
            pending = 0

    if pending:
        batch.commit()
    return written


def _max_points() -> int:
    raw = os.getenv("MAX_POINTS", str(DEFAULT_MAX_POINTS))
    try:
        value = int(raw)
    except ValueError as exc:
        raise SeedError(f"MAX_POINTS is not an integer: {raw!r}") from exc
    if value < 1:
        raise SeedError(f"MAX_POINTS must be at least 1, got {value}")
    return value


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Seed the Firestore points collection from Civil data or demo points.",
    )
    parser.add_argument(
        "--data-file",
        type=Path,
        default=DATA_POINTS_PATH,
        help=f"Civil point data (default: {DATA_POINTS_PATH})",
    )
    parser.add_argument(
        "--service-account",
        help="Service account JSON path. Falls back to FIREBASE_SERVICE_ACCOUNT_JSON, "
        "then GOOGLE_APPLICATION_CREDENTIALS.",
    )
    parser.add_argument("--project", help="Google Cloud project ID (optional)")
    parser.add_argument(
        "--replace",
        action="store_true",
        help="Delete existing points and readings before seeding",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate and print the seed without writing",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entry point. Returns a process exit code."""
    args = _build_parser().parse_args(argv)

    try:
        plan = load_seed_points(args.data_file)
        ensure_point_cap(plan.points, _max_points())
    except SeedError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2

    if plan.is_demo:
        label = "DEMO POINTS (is_demo=true, is_stub=true)"
    else:
        label = "Civil data (is_demo=false, is_stub=false)"
    print(f"source: {plan.source_path}")
    print(f"mode:   {label}")
    print(f"points: {len(plan.points)}")

    if args.dry_run:
        for point in plan.points:
            print(f"  - {point.name} ({point.lat:.5f}, {point.lng:.5f})")
        print("dry run: nothing written")
        return 0

    try:
        db = _get_client(args.service_account, args.project)
        if _has_points(db):
            if not args.replace:
                print(
                    "error: the points collection is not empty. "
                    "Rerun with --replace to delete and reseed.",
                    file=sys.stderr,
                )
                return 3
            print(f"deleted {_delete_all_points(db)} existing point(s)")
        written = write_points(db, plan.points)
    except SeedError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:  # noqa: BLE001 - CLI boundary, print instead of traceback
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print(f"wrote {written} point(s) to Firestore '{POINTS_COLLECTION}'")
    print("next: run the hourly worker to fill latest/readings")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
