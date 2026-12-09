#!/usr/bin/env bash
# نصب درگاه زیبال: پشتیبان، کپی فایل‌ها، ویرایش دو فایل موجود، build، تست import و راه‌اندازی مجدد.
# اگر مرحله‌ای خطا بدهد، فایل‌های قبلی خودکار برمی‌گردند.
set -Eeuo pipefail

PATCH="$(cd "$(dirname "$0")" && pwd)"
ROOT="${1:-$(dirname "$PATCH")}"
cd "$ROOT"

if [[ ! -f docker-compose.prod.yml || ! -f .env.prod ]]; then
  echo "خطا: docker-compose.prod.yml یا .env.prod در $ROOT پیدا نشد." >&2
  exit 1
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP="$ROOT/backups/before-zibal-$STAMP"
FILES=(
  "backend/app/main.py"
  "backend/app/config.py"
  "backend/app/routers/payments.py"
  "frontend/src/app/orders/[id]/page.tsx"
  ".env.prod"
)
mkdir -p "$BACKUP"
for f in "${FILES[@]}"; do
  if [[ -f "$f" ]]; then
    mkdir -p "$BACKUP/$(dirname "$f")"
    cp -a "$f" "$BACKUP/$f"
  fi
done
echo "پشتیبان: $BACKUP"

rollback() {
  echo "خطا رخ داد؛ فایل‌ها به حالت قبل برمی‌گردند..." >&2
  cp -a "$BACKUP/." "$ROOT/"
  echo "بازگردانی انجام شد. سرویس‌های در حال اجرا دست‌نخورده‌اند." >&2
}
trap rollback ERR

# ۱) کپی فایل‌های پچ
cp -a "$PATCH/backend/." "$ROOT/backend/"
cp -a "$PATCH/frontend/." "$ROOT/frontend/"

# ۲) حذف endpointهای غیرفعال قدیمی آنلاین از payments.py
python3 - <<'PY'
import pathlib, sys
p = pathlib.Path("backend/app/routers/payments.py")
s = p.read_text(encoding="utf-8")
idx = s.find('@router.post("/online/initiate"')
if idx == -1:
    print("payments.py: بخش قدیمی آنلاین قبلاً حذف شده است")
    sys.exit(0)
lines = s[:idx].rstrip().split("\n")
if lines and lines[-1].lstrip().startswith("#"):
    lines.pop()
p.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
print("payments.py: endpointهای قدیمی آنلاین حذف شدند")
PY

# ۳) افزودن دکمه‌ی پرداخت آنلاین به صفحه‌ی سفارش
python3 - <<'PY'
import pathlib, sys
p = pathlib.Path("frontend/src/app/orders/[id]/page.tsx")
s = p.read_text(encoding="utf-8")
if "OnlinePayButton" in s:
    print("صفحه سفارش: قبلاً اعمال شده است")
    sys.exit(0)
imp = 'import ReceiptTimer from "@/components/shop/ReceiptTimer";'
if imp not in s:
    sys.exit("خطا: خط import ReceiptTimer در صفحه سفارش پیدا نشد")
s = s.replace(imp, imp + '\nimport OnlinePayButton from "@/components/shop/OnlinePayButton";', 1)
anchor = '<h2 className="text-lg font-bold">پرداخت کارت'
i = s.find(anchor)
if i == -1:
    sys.exit("خطا: بخش پرداخت کارت‌به‌کارت در صفحه سفارش پیدا نشد")
start = s.rfind("<section", 0, i)
if start == -1:
    sys.exit("خطا: تگ section پیدا نشد")
s = s[:start] + "{canPay && <OnlinePayButton orderId={order.id} />}\n      " + s[start:]
p.write_text(s, encoding="utf-8")
print("صفحه سفارش: دکمه پرداخت آنلاین اضافه شد")
PY

# ۴) متغیرهای محیطی (فقط اگر وجود نداشته باشند)
if ! grep -q '^ZIBAL_MERCHANT=' .env.prod; then
  printf '\n# درگاه زیبال: zibal = حالت آزمایشی. برای فروش واقعی مرچنت‌کد واقعی بگذارید.\nZIBAL_MERCHANT=zibal\n' >> .env.prod
  echo ".env.prod: ZIBAL_MERCHANT=zibal (آزمایشی) اضافه شد"
fi
if ! grep -q '^SITE_URL=' .env.prod; then
  printf 'SITE_URL=https://mavela.ir\n' >> .env.prod
  echo ".env.prod: SITE_URL=https://mavela.ir اضافه شد"
fi

# ۵) اعتبارسنجی، build و تست import
COMPOSE=(docker compose --env-file .env.prod -f docker-compose.prod.yml)
"${COMPOSE[@]}" config --quiet
"${COMPOSE[@]}" build backend worker frontend
"${COMPOSE[@]}" run --rm --no-deps backend python -m compileall -q app
"${COMPOSE[@]}" run --rm --no-deps backend python -c "from app.main import app; print('FastAPI import OK:', app.title)"

# ۶) راه‌اندازی مجدد (بدون migration؛ جدول online_payments از قبل وجود دارد)
trap - ERR
"${COMPOSE[@]}" up -d --no-deps backend worker frontend
sleep 8
"${COMPOSE[@]}" ps backend worker frontend

echo
echo "✓ زیبال فعال شد (حالت آزمایشی). برای تست، یک سفارش ثبت کنید و «پرداخت آنلاین» را بزنید."
echo "  برگشت به حالت قبل: cp -a $BACKUP/. $ROOT/  و سپس build/up دوباره."
