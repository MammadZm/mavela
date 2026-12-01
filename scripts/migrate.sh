#!/usr/bin/env bash
# اجرای migrationها داخل کانتینر backend.
# dev:   ./scripts/migrate.sh
# prod:  COMPOSE_FILE=docker-compose.prod.yml ./scripts/migrate.sh
set -euo pipefail

cd "$(dirname "$0")/.."

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.yml}"
SERVICE="${SERVICE:-backend}"

echo ">> اجرای alembic upgrade head با ${COMPOSE_FILE} (سرویس ${SERVICE})"
docker compose -f "$COMPOSE_FILE" run --rm "$SERVICE" alembic upgrade head
echo ">> migration تمام شد."
