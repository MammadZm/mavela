#!/usr/bin/env bash
# فهرست IPهای CDN پارس‌پک را برای nginx (real_ip) به‌روز می‌کند.
# استفاده:  scripts/update-parspack-realip.sh [--no-reload]
set -euo pipefail
cd "$(dirname "$0")/.."

IPS_URL="${IPS_URL:-https://my.pars.cloud/ips?format=nginx}"
OUT="nginx/parspack-realip.conf"
COMPOSE=(docker compose -f docker-compose.prod.yml --env-file .env.prod)
RELOAD=1
[[ "${1:-}" == "--no-reload" ]] && RELOAD=0

tmp="$(mktemp)"
trap 'rm -f "$tmp" "$tmp.new"' EXIT

curl -fsS -m 30 "$IPS_URL" -o "$tmp"

# این فایل به‌عنوان تنظیم nginx بارگذاری می‌شود؛ پس فقط دو نوع خط مجاز است
# (set_real_ip_from با IP/CIDR و real_ip_header X-Forwarded-For). هر چیز دیگر = پاسخ مشکوک.
bad="$(grep -vE '^[[:space:]]*(#.*|set_real_ip_from[[:space:]]+[0-9a-fA-F:.]+(/[0-9]{1,3})?;|real_ip_header[[:space:]]+X-Forwarded-For;)?[[:space:]]*$' "$tmp" || true)"
if [[ -n "$bad" ]]; then
  echo "[realip] پاسخ پارس‌پک خط غیرمنتظره دارد؛ فایل تغییر نکرد:" >&2
  echo "$bad" | head -5 >&2
  exit 1
fi

count="$(grep -cE '^[[:space:]]*set_real_ip_from' "$tmp" || true)"
if (( count < 5 )); then
  echo "[realip] تعداد IP ($count) غیرعادی کم است؛ فایل تغییر نکرد." >&2
  exit 1
fi

{
  echo "# تولید خودکار توسط scripts/update-parspack-realip.sh؛ دستی ویرایش نکنید"
  grep -E '^[[:space:]]*set_real_ip_from' "$tmp" | sed 's/^[[:space:]]*//' | sort -u
  echo "real_ip_header X-Forwarded-For;"
  echo "real_ip_recursive on;"
} > "$tmp.new"

if [[ -f "$OUT" ]] && cmp -s "$tmp.new" "$OUT"; then
  echo "[realip] بدون تغییر ($count آدرس)"
  exit 0
fi

[[ -f "$OUT" ]] && cp "$OUT" "$OUT.prev"
install -m 644 "$tmp.new" "$OUT"
echo "[realip] فهرست به‌روز شد ($count آدرس)"

if (( RELOAD )); then
  if "${COMPOSE[@]}" exec -T nginx nginx -t >/dev/null 2>&1; then
    "${COMPOSE[@]}" exec -T nginx nginx -s reload
    echo "[realip] nginx reload شد"
  else
    echo "[realip] nginx -t ناموفق؛ فایل قبلی برگردانده شد" >&2
    if [[ -f "$OUT.prev" ]]; then cp "$OUT.prev" "$OUT"; fi
    exit 1
  fi
fi
