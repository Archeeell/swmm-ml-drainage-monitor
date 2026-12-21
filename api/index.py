"""Vercel Python Function entrypoint shim.

Vercel expects functions in api/ or root; this imports the FastAPI app
from backend.api.main to satisfy the serverless function structure.
"""

from backend.api.main import app

__all__ = ["app"]
