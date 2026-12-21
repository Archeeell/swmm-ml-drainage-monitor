"""Vercel Python Functions entrypoint: wraps backend.api.main:app."""

from backend.api.main import app

__all__ = ["app"]
