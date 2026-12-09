#!/usr/bin/env bash
# پچ فوتر + تماس با ما + حذف درگاه آزمایشی
# پشتیبان می‌گیرد، فایل‌ها را کپی و ویرایش می‌کند، build و تست import می‌زند،
# در خطا خودکار rollback می‌کند و در پایان nginx را restart می‌کند.
set -Eeuo pipefail

PATCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="${PROJECT_DIR:-$(dirname "$PATCH_DIR")}"
STAMP="$(date +%Y%m%d-%H%M%S)"
BK="${BACKUP_ROOT:-$(dirname "$ROOT")/mavela-patch-backups}/$STAMP"
SKIP_DB_BACKUP="${SKIP_DB_BACKUP:-0}"
STAGE=0   # 1=فایل‌ها تغییر کرد  2=build شد  3=migration اجرا شد  4=سرویس‌ها بالا آمدند

log()  { printf '\n\033[1;34m== %s ==\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31mخطا: %s\033[0m\n' "$*" >&2; exit 1; }   # قبل از شروع تغییرات
fail() { printf '\033[1;31mخطا: %s\033[0m\n' "$*" >&2; return 1; } # بعد از شروع تغییرات (rollback را فعال می‌کند)

# ───────────── بررسی اولیه ─────────────
log "بررسی اولیه"
for c in docker python3 tar grep; do
  command -v "$c" >/dev/null 2>&1 || die "$c روی سرور نصب نیست"
done
cd "$ROOT" || die "پوشهٔ پروژه پیدا نشد: $ROOT"

for f in docker-compose.prod.yml .env.prod \
         backend/app/main.py backend/app/models/__init__.py \
         frontend/src/lib/types.ts frontend/src/lib/config.ts \
         frontend/src/app/layout.tsx nginx/nginx.prod.conf; do
  [ -f "$f" ] || die "فایل پیدا نشد: $ROOT/$f (پوشهٔ پچ باید داخل ریشهٔ پروژه باشد)"
done
[ -d "$PATCH_DIR/backend" ] && [ -d "$PATCH_DIR/frontend" ] || die "پوشه‌های backend و frontend کنار اسکریپت نیستند"

COMPOSE=(docker compose --env-file .env.prod -f docker-compose.prod.yml)
"${COMPOSE[@]}" config -q || die "فایل compose معتبر نیست"

# زنجیرهٔ migration: فقط یک head باید بماند
if ! grep -rqE "^revision[^=]*=\s*['\"]0011_account_security['\"]" backend/alembic/versions; then
  die "migration با revision برابر 0011_account_security پیدا نشد؛ مقدار down_revision در 0012_site_settings.py را با آخرین revision خودتان یکی کنید"
fi
others="$(grep -rlE "down_revision[^=]*=\s*['\"]0011_account_security['\"]" backend/alembic/versions | grep -v '0012_site_settings' || true)"
[ -z "$others" ] || die "migration دیگری هم بعد از 0011 است و دو head ساخته می‌شود: $others"

# سرویس دیتابیس در حال اجرا
running="$("${COMPOSE[@]}" ps --status running --services 2>/dev/null || true)"
DB_SERVICE=""
for s in db postgres postgresql database pg; do
  if grep -qx "$s" <<<"$running"; then DB_SERVICE="$s"; break; fi
done
echo "سرویس‌های در حال اجرا:"; echo "$running" | sed 's/^/  - /'
if [ -z "$DB_SERVICE" ] && [ "$SKIP_DB_BACKUP" != "1" ]; then
  die "هیچ سرویس دیتابیسی در حال اجرا نیست. ابتدا 'docker compose --env-file .env.prod -f docker-compose.prod.yml ps' را بررسی کنید. اگر دیتابیس بیرون از Docker است و خودتان بکاپ گرفته‌اید: SKIP_DB_BACKUP=1 bash $0"
fi

# فهرست فایل‌ها
mapfile -t PATCH_FILES < <(cd "$PATCH_DIR" && find backend frontend -type f ! -name '*.pyc' | sort)
EDIT_FILES=(
  backend/app/main.py
  backend/app/models/__init__.py
  frontend/src/lib/types.ts
  frontend/src/lib/config.ts
  frontend/src/app/layout.tsx
  frontend/src/app/page.tsx
  "frontend/src/app/products/[id]/page.tsx"
  nginx/nginx.prod.conf
)

# ───────────── پشتیبان‌گیری ─────────────
log "پشتیبان‌گیری در $BK"
mkdir -p "$BK/files"
tar --exclude=node_modules --exclude=.next --exclude=.git --exclude="$(basename "$PATCH_DIR")" \
    -czf "$BK/code.tar.gz" -C "$(dirname "$ROOT")" "$(basename "$ROOT")"
echo "کد: $BK/code.tar.gz"

: > "$BK/new-files.txt"
for rel in "${PATCH_FILES[@]}" "${EDIT_FILES[@]}"; do
  if [ -e "$ROOT/$rel" ]; then
    mkdir -p "$BK/files/$(dirname "$rel")"
    cp -a "$ROOT/$rel" "$BK/files/$rel"
  else
    echo "$rel" >> "$BK/new-files.txt"
  fi
done
echo "نسخهٔ تکی فایل‌های درگیر ذخیره شد."

if [ -n "$DB_SERVICE" ]; then
  "${COMPOSE[@]}" exec -T "$DB_SERVICE" sh -c \
    'pg_dump -U "${POSTGRES_USER:-postgres}" "${POSTGRES_DB:-${POSTGRES_USER:-postgres}}"' \
    > "$BK/db.sql" || die "pg_dump ناموفق بود (سرویس: $DB_SERVICE)"
  grep -q "PostgreSQL database dump" "$BK/db.sql" || die "فایل بکاپ دیتابیس معتبر نیست"
  echo "دیتابیس: $BK/db.sql ($(du -h "$BK/db.sql" | cut -f1))"
else
  warn "بکاپ دیتابیس رد شد (SKIP_DB_BACKUP=1)"
fi

# ───────────── rollback ─────────────
rollback() {
  trap - ERR INT TERM
  set +e
  warn "خطا رخ داد؛ برگرداندن تغییرات..."
  while IFS= read -r rel; do
    [ -n "$rel" ] && rm -f "$ROOT/$rel"
  done < "$BK/new-files.txt"
  ( cd "$BK/files" && find . -type f -print0 | while IFS= read -r -d '' f; do cp -a "$f" "$ROOT/$f"; done )
  echo "فایل‌ها به حالت قبل از اجرای این اسکریپت برگشتند."

  if [ "$STAGE" -ge 3 ]; then
    "${COMPOSE[@]}" run --rm --no-deps migrate alembic downgrade 0011_account_security \
      || warn "downgrade خودکار انجام نشد؛ جدول site_settings می‌ماند و بی‌ضرر است"
  fi
  if [ "$STAGE" -ge 2 ]; then
    "${COMPOSE[@]}" build backend frontend || warn "build مجدد ناموفق بود"
  fi
  if [ "$STAGE" -ge 4 ]; then
    "${COMPOSE[@]}" up -d --no-deps backend frontend || warn "بالا آوردن مجدد ناموفق بود"
    "${COMPOSE[@]}" restart nginx || warn "restart انجین‌ایکس ناموفق بود"
  fi
  warn "پشتیبان‌ها: $BK"
  exit 1
}
trap rollback ERR INT TERM

# ───────────── کپی و ویرایش ─────────────
log "کپی فایل‌های پچ"
STAGE=1
for rel in "${PATCH_FILES[@]}"; do
  mkdir -p "$ROOT/$(dirname "$rel")"
  cp -f "$PATCH_DIR/$rel" "$ROOT/$rel"
  echo "  $rel"
done

log "ویرایش فایل‌های موجود"
python3 "$PATCH_DIR/patch_files.py" "$ROOT"

log "بررسی سینتکس پایتون"
PY_FILES=(backend/app/main.py backend/app/models/__init__.py)
for rel in "${PATCH_FILES[@]}"; do
  case "$rel" in *.py) PY_FILES+=("$rel");; esac
done
python3 - "${PY_FILES[@]}" <<'PY'
import sys
for f in sys.argv[1:]:
    compile(open(f, encoding="utf-8").read(), f, "exec")
print("syntax OK:", len(sys.argv) - 1, "فایل")
PY

# ───────────── build و تست import ─────────────
log "build (شامل type-check فرانت‌اند)"
"${COMPOSE[@]}" build backend frontend
STAGE=2

log "تست import بک‌اند"
"${COMPOSE[@]}" run --rm --no-deps -T backend python -c "
from app.main import app
paths = {getattr(r, 'path', '') for r in app.routes}
assert '/site-settings' in paths and '/admin/site-settings' in paths, 'مسیرهای site-settings ثبت نشده‌اند'
print('import OK؛ تعداد مسیرها:', len(paths))
"

# ───────────── migration و استقرار ─────────────
log "migration"
"${COMPOSE[@]}" run --rm --no-deps migrate
STAGE=3

log "راه‌اندازی backend و frontend"
"${COMPOSE[@]}" up -d --no-deps backend frontend
STAGE=4
sleep 10
running="$("${COMPOSE[@]}" ps --status running --services)"
for s in backend frontend; do
  if ! grep -qx "$s" <<<"$running"; then
    "${COMPOSE[@]}" logs --tail=40 "$s" || true
    fail "سرویس $s بالا نیامد"
  fi
done

# ───────────── nginx ─────────────
log "nginx"
"${COMPOSE[@]}" exec -T nginx nginx -t
"${COMPOSE[@]}" restart nginx

trap - ERR INT TERM
log "تمام شد"
echo "پشتیبان‌ها: $BK"
echo "حالا /admin/site-settings را باز کنید و ایمیل، اینستاگرام و تلگرام را ذخیره کنید."
