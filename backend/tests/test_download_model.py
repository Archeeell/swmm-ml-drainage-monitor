"""Tests for backend/scripts/download_model.py."""

from __future__ import annotations

import hashlib
from pathlib import Path

import httpx
import pytest

from backend.scripts.download_model import _build_headers, _safe_url_for_log, download_model


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def test_build_headers_adds_bearer_and_github_accept() -> None:
    headers = _build_headers(
        "https://api.github.com/repos/org/repo/releases/assets/123",
        "ghp_secret",
    )
    assert headers["Authorization"] == "Bearer ghp_secret"
    assert headers["Accept"] == "application/octet-stream"


def test_build_headers_omits_github_accept_for_other_hosts() -> None:
    headers = _build_headers("https://example.com/model.joblib", "tok")
    assert headers == {"Authorization": "Bearer tok"}
    assert _build_headers("https://example.com/model.joblib", "") == {}


def test_safe_url_for_log_strips_query_and_fragment() -> None:
    url = "https://example.com/model.joblib?token=secret#frag"
    assert _safe_url_for_log(url) == "https://example.com/model.joblib"


def test_download_model_succeeds_with_matching_sha_and_auth(tmp_path: Path) -> None:
    payload = b"fake-joblib-bytes"
    seen_headers: list[httpx.Headers] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_headers.append(request.headers)
        return httpx.Response(200, content=payload)

    target = tmp_path / "ml" / "model.joblib"
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        code = download_model(
            url="https://api.github.com/repos/org/repo/releases/assets/42",
            target=target,
            expected_sha=_sha256(payload),
            auth_token="tok-123",
            client=client,
        )

    assert code == 0
    assert target.read_bytes() == payload
    assert seen_headers[0]["authorization"] == "Bearer tok-123"
    assert seen_headers[0]["accept"] == "application/octet-stream"


def test_download_model_rejects_sha_mismatch_and_cleans_up(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"wrong-bytes")

    target = tmp_path / "model.joblib"
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        code = download_model(
            url="https://example.com/model.joblib",
            target=target,
            expected_sha=_sha256(b"expected-bytes"),
            client=client,
        )

    assert code == 1
    assert not target.exists()
    assert not target.with_suffix(".joblib.part").exists()
    assert "sha256 mismatch" in capsys.readouterr().err


def test_download_model_skips_when_existing_file_matches_sha(tmp_path: Path) -> None:
    payload = b"already-here"
    target = tmp_path / "model.joblib"
    target.write_bytes(payload)

    def handler(_request: httpx.Request) -> httpx.Response:
        raise AssertionError("should not download when sha matches")

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        code = download_model(
            url="https://example.com/model.joblib",
            target=target,
            expected_sha=_sha256(payload),
            client=client,
        )

    assert code == 0


def test_download_model_errors_when_missing_url(tmp_path: Path) -> None:
    target = tmp_path / "missing.joblib"
    code = download_model(url="", target=target)
    assert code == 2


def test_main_skips_download_on_vercel_when_stub(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    from backend.scripts.download_model import main

    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("MODEL_KIND", "stub")
    monkeypatch.delenv("MODEL_URL", raising=False)
    assert main() == 0
    assert "skipping model download" in capsys.readouterr().out
