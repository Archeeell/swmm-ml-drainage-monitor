"""Vercel serverless function entrypoint for FastAPI backend.

Vercel auto-detects FastAPI via api/index.py convention. This file imports
the actual app from backend/api/main.py to avoid restructuring the codebase.
"""

from backend.api.main import app

__all__ = ["app"]
