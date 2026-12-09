#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE=(docker compose --env-file .env.prod -f docker-compose.prod.yml)
"${COMPOSE[@]}" config --quiet
"${COMPOSE[@]}" build backend frontend
"${COMPOSE[@]}" run --rm --no-deps backend python -m compileall -q app
echo "User-management patch verification passed. No migration or service restart was performed."
