#!/usr/bin/env bash
set -euo pipefail

COMPOSE="docker compose --env-file .env.prod -f docker-compose.prod.yml"
STAMP="$(date +%Y%m%d-%H%M%S)"

# اگر در docker-compose.prod.yml نام‌ها فرق دارد، اینجا اصلاح کنید
DB_SERVICE="db"
DB_USER="postgres"
DB_NAME="postgres"

PROJECT_DIR="$(pwd)"
PROJECT_NAME="$(basename "$PROJECT_DIR")"
BACKUP_DIR="$(dirname "$PROJECT_DIR")"

echo "== بررسی فایل‌های لازم =="
required=(
  backend/app/models/site_setting.py
  backend/app/routers/site_settings.py
  backend/app/schemas/site_settings.py
  backend/alembic/versions/0012_site_settings.py
  frontend/src/components/Footer.tsx
  frontend/src/app/admin/site-settings/page.tsx
  frontend/src/lib/types.ts
  nginx/nginx.prod.conf
  docker-compose.prod.yml
  .env.prod
)
for f in "${required[@]}"; do
  [ -f "$f" ] || { echo "فایل پیدا نشد: $f"; exit 1; }
done

echo "== بکاپ کد =="
CODE_BACKUP="$BACKUP_DIR/backup-code-$PROJECT_NAME-$STAMP.tar.gz"
tar --exclude='node_modules' --exclude='.next' --exclude='.git' \
    -czf "$CODE_BACKUP" -C "$BACKUP_DIR" "$PROJECT_NAME"
echo "ذخیره شد: $CODE_BACKUP"

echo "== بکاپ دیتابیس =="
DB_BACKUP="$BACKUP_DIR/backup-db-$PROJECT_NAME-$STAMP.sql"
if $COMPOSE exec -T "$DB_SERVICE" pg_dump -U "$DB_USER" "$DB_NAME" > "$DB_BACKUP" \
   && [ -s "$DB_BACKUP" ]; then
  echo "ذخیره شد: $DB_BACKUP"
else
  echo "بکاپ دیتابیس ناموفق بود (نام سرویس/کاربر/دیتابیس را بالای اسکریپت چک کنید)."
  rm -f "$DB_BACKUP"
  exit 1
fi

echo "== ویرایش فایل‌ها (بکاپ تکی: *.bak-$STAMP) =="
python3 - "$STAMP" <<'PY'
import re, shutil, sys

stamp = sys.argv[1]

def backup(path):
    shutil.copy2(path, f"{path}.bak-{stamp}")

# 1) types.ts
p = "frontend/src/lib/types.ts"
s = open(p, encoding="utf-8").read()
if "SiteContact" in s:
    print("types.ts: SiteContact از قبل هست، رد شد")
else:
    backup(p)
    s = s.rstrip() + """

export interface SiteContact {
  contact_email: string | null;
  instagram: string | null;
  telegram: string | null;
}
"""
    open(p, "w", encoding="utf-8").write(s)
    print("types.ts: SiteContact اضافه شد")

# 2) حذف فوتر قدیمی
for p in ["frontend/src/app/page.tsx", "frontend/src/app/products/[id]/page.tsx"]:
    try:
        s = open(p, encoding="utf-8").read()
    except FileNotFoundError:
        print(f"{p}: پیدا نشد، دستی بررسی کنید")
        continue
    m = None
    for cand in re.finditer(r"[ \t]*<footer\b.*?</footer>[ \t]*\n?", s, flags=re.S):
        if "فراتر از زیبایی" in cand.group(0):
            m = cand
            break
    if not m:
        print(f"{p}: فوتر قدیمی پیدا نشد (شاید قبلاً حذف شده)؛ دستی بررسی کنید")
        continue
    backup(p)
    s = s[:m.start()] + s[m.end():]
    open(p, "w", encoding="utf-8").write(s)
    print(f"{p}: فوتر قدیمی حذف شد")

# 3) CSP در nginx
p = "nginx/nginx.prod.conf"
s = open(p, encoding="utf-8").read()
if "trustseal.enamad.ir" in s:
    print("nginx: اینماد از قبل در CSP هست، رد شد")
else:
    new, n = re.subn(r"(img-src)([^;\"']*)", r"\1\2 https://trustseal.enamad.ir", s)
    if n == 0:
        print("nginx: img-src پیدا نشد؛ دستی اضافه کنید")
    else:
        backup(p)
        open(p, "w", encoding="utf-8").write(new)
        print(f"nginx: اینماد به {n} مورد img-src اضافه شد")
PY

echo "== اجرای migration =="
$COMPOSE run --rm --no-deps migrate

echo "== ساخت و راه‌اندازی =="
$COMPOSE build backend frontend
$COMPOSE up -d --no-deps backend frontend

echo "== بررسی و reload انجین‌ایکس =="
$COMPOSE exec nginx nginx -t
$COMPOSE exec nginx nginx -s reload

echo
echo "تمام شد."
echo "بکاپ کد:      $CODE_BACKUP"
echo "بکاپ دیتابیس: $DB_BACKUP"
echo "حالا به /admin/site-settings بروید و ایمیل، اینستاگرام و تلگرام را ذخیره کنید."
