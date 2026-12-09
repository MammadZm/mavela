#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="${1:-/opt/mavela}"
PATCH_ROOT="$(cd "$(dirname "$0")" && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$PROJECT_ROOT/backups/before-auth-foundation-$STAMP"

if [[ ! -f "$PROJECT_ROOT/docker-compose.prod.yml" || ! -f "$PROJECT_ROOT/.env.prod" ]]; then
  echo "ERROR: project root not found or .env.prod/docker-compose.prod.yml missing: $PROJECT_ROOT" >&2
  exit 1
fi

mkdir -p "$BACKUP"
while IFS= read -r -d '' source_file; do
  rel="${source_file#"$PATCH_ROOT"/}"
  target="$PROJECT_ROOT/$rel"
  if [[ -f "$target" ]]; then
    mkdir -p "$BACKUP/$(dirname "$rel")"
    cp -a "$target" "$BACKUP/$rel"
  fi
done < <(find "$PATCH_ROOT/backend" "$PATCH_ROOT/frontend" -type f -print0)

cp -a "$PATCH_ROOT/backend/." "$PROJECT_ROOT/backend/"
cp -a "$PATCH_ROOT/frontend/." "$PROJECT_ROOT/frontend/"

echo "Patch files copied. Backup: $BACKUP"
echo "No migration, build, or service restart was performed."
