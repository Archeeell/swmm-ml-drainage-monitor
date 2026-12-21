#!/bin/sh
set -eu

if [ "${MODEL_KIND:-stub}" = "model" ]; then
    python -m backend.scripts.download_model
fi

exec uvicorn backend.api.main:app \
    --host 0.0.0.0 \
    --port "${PORT:-8000}" \
    --workers 1 \
    --proxy-headers \
    --forwarded-allow-ips='*'
