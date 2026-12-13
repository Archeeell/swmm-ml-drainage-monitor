"""Firebase Admin SDK bootstrap shared by the worker, scripts, and API.

Credential resolution order:

1. `FIREBASE_SERVICE_ACCOUNT_JSON` (service-account JSON content, for CI secrets)
2. the explicit path passed by the caller (`--service-account`)
3. `GOOGLE_APPLICATION_CREDENTIALS` (path, normally set in `backend/.env`)
4. Application Default Credentials

Relative paths are resolved against the repository root first, then the current
working directory, so either form works in `backend/.env`.

Firebase Admin credentials bypass Firestore security rules. They must never be
committed or shipped to the browser.
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import TYPE_CHECKING, Any

REPO_ROOT = Path(__file__).resolve().parents[2]

if TYPE_CHECKING:
    import firebase_admin
    from firebase_admin.credentials import Base
    from google.cloud.firestore import Client


class FirebaseConfigError(ValueError):
    """The Firebase credentials are missing or unusable."""


def _resolve_credential_path(path: str | Path) -> Path:
    candidate = Path(path).expanduser()
    if candidate.is_absolute():
        return candidate
    for base in (REPO_ROOT, Path.cwd()):
        resolved = (base / candidate).resolve()
        if resolved.exists():
            return resolved
    return (REPO_ROOT / candidate).resolve()


def resolve_credential(
    service_account: str | Path | None = None,
) -> Base | None:
    """Build an Admin SDK credential, or `None` to fall back to ADC."""
    from firebase_admin import credentials

    raw_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if raw_json:
        try:
            payload: Any = json.loads(raw_json)
        except json.JSONDecodeError as exc:
            raise FirebaseConfigError(
                "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON"
            ) from exc
        if not isinstance(payload, dict):
            raise FirebaseConfigError(
                "FIREBASE_SERVICE_ACCOUNT_JSON must contain a JSON object"
            )
        return credentials.Certificate(payload)

    configured = service_account or os.getenv(
        "GOOGLE_APPLICATION_CREDENTIALS", ""
    ).strip()
    if configured:
        resolved = _resolve_credential_path(configured)
        if not resolved.is_file():
            raise FirebaseConfigError(
                f"service account file not found: {resolved}"
            )
        return credentials.Certificate(str(resolved))

    return None


def initialize_firebase(
    service_account: str | Path | None = None,
    project: str | None = None,
) -> firebase_admin.App:
    """Initialize (or reuse) the default Firebase Admin app."""
    import firebase_admin

    try:
        return firebase_admin.get_app()
    except ValueError:
        pass

    credential = resolve_credential(service_account)
    options = {"projectId": project} if project else None
    return firebase_admin.initialize_app(credential, options)


def get_firestore_client(
    service_account: str | Path | None = None,
    project: str | None = None,
) -> Client:
    """Return a Firestore client backed by the Admin SDK."""
    from firebase_admin import firestore

    app = initialize_firebase(service_account, project)
    return firestore.client(app)


__all__ = [
    "REPO_ROOT",
    "FirebaseConfigError",
    "get_firestore_client",
    "initialize_firebase",
    "resolve_credential",
]
