#!/usr/bin/env bash
# بررسی پیش‌نیاز فاز ۴: محدودیت نرخ بر پایه‌ی IP واقعی کاربر است. اگر real_ip پارس‌پک فعال نباشد،
# همه‌ی کاربران با IP چند لبه‌ی CDN دیده می‌شوند و زود به محدودیت می‌خورند.
set -uo pipefail
cd "$(dirname "$0")/.."
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)

fail() { echo "✗ $*" >&2; exit 1; }

[[ -f nginx/parspack-realip.conf ]] || fail "nginx/parspack-realip.conf وجود ندارد؛ ابتدا مرحله‌ی real-IP (scripts/update-parspack-realip.sh) را انجام دهید."
grep -q "parspack-realip.conf" docker-compose.prod.yml || fail "mount فایل real-IP در docker-compose.prod.yml نیست."

count="$("${COMPOSE[@]}" exec -T nginx nginx -T 2>/dev/null | grep -c '^set_real_ip_from' || true)"
[[ "${count:-0}" -ge 5 ]] || fail "داخل nginx در حال اجرا، real_ip بارگذاری نشده ($count آدرس). nginx را با up -d recreate کنید."

echo "✓ real_ip فعال است ($count آدرس CDN)."
echo "  آخرین درخواست‌های واقعی (باید IP کاربر باشد، نه آدرس‌های ۱۸۵.x/۹۱.۱۰۷.x پارس‌پک):"
"${COMPOSE[@]}" logs --tail=200 nginx 2>/dev/null | grep -v "Troubleshoot" | grep -E '"(GET|POST|HEAD) ' | tail -5 | cut -c1-140
