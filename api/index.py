"""Vercel serverless function entrypoint for FastAPI backend.

Vercel auto-detects FastAPI via api/index.py convention. This file imports
the actual app from backend/api/main.py to avoid restructuring the codebase.

When deployed from Git (where the git-ignored `.joblib` artifact is absent),
ensure the model file is downloaded into a writable location before importing
the app, which warms up the predictor in its lifespan handler.
"""

from __future__ import annotations

import os
from pathlib import Path

from backend.scripts.download_model import download_model


def _ensure_model_present() -> None:
    model_kind = os.getenv("MODEL_KIND", "stub").strip().lower()
    if model_kind != "model":
        return

    repo_root = Path(__file__).resolve().parents[1]
    raw_model_path = os.getenv("MODEL_PATH", "ml/model_shared_pemogan_production_v5_2.joblib")
    model_path = Path(raw_model_path)
    if not model_path.is_absolute():
        model_path = (repo_root / model_path).resolve()

    if model_path.is_file():
        return

    # Vercel's deployment filesystem (/var/task) is read-only at runtime, so
    # fall back to /tmp when the bundled artifact is missing (e.g. Git deploys).
    tmp_model_path = Path("/tmp") / model_path.name
    code = download_model(
        url=os.getenv("MODEL_URL", ""),
        target=tmp_model_path,
        expected_sha=os.getenv("MODEL_SHA256", ""),
        auth_token=os.getenv("MODEL_AUTH_TOKEN", ""),
    )
    if code != 0:
        raise RuntimeError(f"Failed to download model artifact (exit code {code})")

    # Point ML_DIR to the bundled ml/ directory so fitur_multisite_v1_1.py stays importable.
    if not os.getenv("ML_DIR"):
        os.environ["ML_DIR"] = str(repo_root / "ml")
    elif not Path(os.environ["ML_DIR"]).is_absolute():
        os.environ["ML_DIR"] = str((repo_root / os.environ["ML_DIR"]).resolve())
    os.environ["MODEL_PATH"] = str(tmp_model_path)


_ensure_model_present()

from backend.api.main import app

__all__ = ["app"]
