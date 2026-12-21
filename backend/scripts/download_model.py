"""Download the trained model joblib artifact during deployment builds.

The `.joblib` bundle is git-ignored (see `.gitignore`) so it is fetched at
deploy/build time from `MODEL_URL` and verified against `MODEL_SHA256` when set.

Usage:
    MODEL_URL=https://... MODEL_SHA256=<hex> python -m backend.scripts.download_model
"""

from __future__ import annotations

import hashlib
import os
import sys
from pathlib import Path

import httpx

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_MODEL_PATH = REPO_ROOT / "ml" / "model_shared_pemogan_production_v5_2.joblib"


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _resolve_target() -> Path:
    raw = os.getenv("MODEL_PATH")
    if not raw:
        return DEFAULT_MODEL_PATH
    path = Path(raw)
    return path if path.is_absolute() else (REPO_ROOT / path).resolve()


def main() -> int:
    url = os.getenv("MODEL_URL", "").strip()
    expected_sha = os.getenv("MODEL_SHA256", "").strip().lower()
    target = _resolve_target()

    if target.is_file():
        actual = _sha256_file(target)
        if not expected_sha or actual == expected_sha:
            print(f"model already present: {target} (sha256={actual[:12]}...)")
            return 0
        print(
            f"existing model sha256 mismatch ({actual} != {expected_sha}); re-downloading",
            file=sys.stderr,
        )

    if not url:
        print(
            f"error: {target} not found and MODEL_URL is not set.",
            file=sys.stderr,
        )
        return 2

    target.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target.with_suffix(target.suffix + ".part")
    print(f"downloading model from {url} -> {target}")
    try:
        with httpx.stream("GET", url, follow_redirects=True, timeout=180.0) as response:
            response.raise_for_status()
            with tmp_path.open("wb") as fh:
                for chunk in response.iter_bytes():
                    fh.write(chunk)
    except Exception as exc:  # noqa: BLE001
        tmp_path.unlink(missing_ok=True)
        print(f"error: failed to download model: {exc}", file=sys.stderr)
        return 1

    actual = _sha256_file(tmp_path)
    if expected_sha and actual != expected_sha:
        tmp_path.unlink(missing_ok=True)
        print(
            f"error: downloaded model sha256 mismatch ({actual} != {expected_sha})",
            file=sys.stderr,
        )
        return 1

    tmp_path.replace(target)
    print(f"saved model: {target} (sha256={actual})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
