"""Vercel Python Function entrypoint — imports FastAPI app from backend.api.main."""
from backend.api.main import app

__all__ = ["app"]
