#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(cd .. && pwd)"
cd "$ROOT"
COMPOSE=(docker compose --env-file .env.prod -f docker-compose.prod.yml)
"${COMPOSE[@]}" config --quiet
"${COMPOSE[@]}" build backend migrate frontend
"${COMPOSE[@]}" run --rm --no-deps backend python -m compileall -q app
"${COMPOSE[@]}" run --rm --no-deps backend python -c "from app.main import app; print('FastAPI import OK:', app.title)"
echo "Build and smoke checks passed. No migration or service restart was performed."
