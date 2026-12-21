"""Download the trained model joblib artifact during deployment builds or startup.

The `.joblib` bundle is git-ignored (see `.gitignore`) so it is fetched from
`MODEL_URL` and verified against `MODEL_SHA256` when set.

For private GitHub Release assets, set `MODEL_AUTH_TOKEN` to a read-only token
and point `MODEL_URL` at the REST API asset endpoint:
`https://api.github.com/repos/<owner>/<repo>/releases/assets/<asset_id>`

Usage:
    MODEL_URL=https://... MODEL_SHA256=<hex> python -m backend.scripts.download_model
"""

from __future__ import annotations

import hashlib
import os
import sys
from pathlib import Path
from urllib.parse import urlparse, urlunparse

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


def _safe_url_for_log(url: str) -> str:
    parsed = urlparse(url)
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path, "", "", ""))


def _build_headers(url: str, token: str) -> dict[str, str]:
    headers: dict[str, str] = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    parsed = urlparse(url)
    if parsed.hostname == "api.github.com" and "/releases/assets/" in parsed.path:
        headers["Accept"] = "application/octet-stream"
    return headers


def download_model(
    *,
    url: str,
    target: Path,
    expected_sha: str = "",
    auth_token: str = "",
    client: httpx.Client | None = None,
) -> int:
    """Ensure `target` exists (and matches `expected_sha` when provided)."""
    expected_sha = expected_sha.strip().lower()
    url = url.strip()
    auth_token = auth_token.strip()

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
    headers = _build_headers(url, auth_token)
    print(f"downloading model from {_safe_url_for_log(url)} -> {target}")

    try:
        if client is not None:
            with client.stream(
                "GET", url, headers=headers, follow_redirects=True, timeout=180.0
            ) as response:
                response.raise_for_status()
                with tmp_path.open("wb") as fh:
                    for chunk in response.iter_bytes():
                        fh.write(chunk)
        else:
            with httpx.stream(
                "GET", url, headers=headers, follow_redirects=True, timeout=180.0
            ) as response:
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


def main() -> int:
    model_kind = os.getenv("MODEL_KIND", "stub").strip().lower()
    if model_kind != "model" and os.getenv("VERCEL") == "1":
        print(f"skipping model download (MODEL_KIND={model_kind!r})")
        return 0
    return download_model(
        url=os.getenv("MODEL_URL", ""),
        target=_resolve_target(),
        expected_sha=os.getenv("MODEL_SHA256", ""),
        auth_token=os.getenv("MODEL_AUTH_TOKEN", ""),
    )


if __name__ == "__main__":
    raise SystemExit(main())
