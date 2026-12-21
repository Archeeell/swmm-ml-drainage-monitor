# syntax=docker/dockerfile:1

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    OMP_NUM_THREADS=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    PORT=8000

# XGBoost requires OpenMP runtime (libgomp1) on Debian slim.
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY backend/requirements.txt ./backend/requirements.txt
RUN pip install --no-cache-dir -r backend/requirements.txt

COPY shared/ ./shared/
COPY backend/ ./backend/
COPY ml/fitur_multisite_v1_1.py ml/model_manifest_v5_2.json ./ml/

# Normalize CRLF line endings in case the image is built from a Windows checkout.
RUN sed -i 's/\r$//' /app/backend/docker-entrypoint.sh \
    && chmod 755 /app/backend/docker-entrypoint.sh \
    && useradd --create-home --uid 10001 app \
    && chown -R app:app /app/ml

USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.getenv(\"PORT\", \"8000\")}/health', timeout=4)"

ENTRYPOINT ["/app/backend/docker-entrypoint.sh"]
