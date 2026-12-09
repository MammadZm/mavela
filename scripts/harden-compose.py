#!/usr/bin/env python3
"""سخت‌سازی docker-compose.prod.yml (idempotent، با پشتیبان و بازگشت خودکار):
  - همه‌ی سرویس‌ها: no-new-privileges + محدودیت حجم لاگ (جلوگیری از پر شدن دیسک)
  - migrate/backend/worker/frontend: cap_drop ALL (این سرویس‌ها به هیچ capability ای نیاز ندارند)
استفاده:  python3 scripts/harden-compose.py
"""
import os
import re
import shutil
import subprocess
import sys

COMPOSE = "docker-compose.prod.yml"
BACKUP = COMPOSE + ".bak-hardening"
DROP_ALL = {"migrate", "backend", "worker", "frontend"}

LOGGING = (
    "    logging:\n"
    "      driver: json-file\n"
    "      options:\n"
    '        max-size: "10m"\n'
    '        max-file: "3"\n'
)
NO_NEW_PRIV = "    security_opt:\n      - no-new-privileges:true\n"
CAP_DROP = "    cap_drop:\n      - ALL\n"

SERVICE_RE = re.compile(r"^  ([A-Za-z0-9_-]+):\s*$")


def harden(text: str) -> str:
    lines = text.splitlines(keepends=True)
    out, i = [], 0
    in_services = False
    while i < len(lines):
        line = lines[i]
        if re.match(r"^services:\s*$", line):
            in_services = True
            out.append(line)
            i += 1
            continue
        if in_services and re.match(r"^\S", line):  # کلید سطح بالای بعدی (networks:, volumes:)
            in_services = False
        m = SERVICE_RE.match(line) if in_services else None
        if not m:
            out.append(line)
            i += 1
            continue

        name = m.group(1)
        j = i + 1
        while j < len(lines) and not SERVICE_RE.match(lines[j]) and not re.match(r"^\S", lines[j]):
            j += 1
        block = lines[i:j]
        # فاصله‌ی خالی انتهای بلوک را نگه می‌داریم و موارد را قبل از آن اضافه می‌کنیم
        k = len(block)
        while k > 1 and block[k - 1].strip() == "":
            k -= 1
        body, tail = block[:k], block[k:]
        joined = "".join(body)
        additions = ""
        if "no-new-privileges" not in joined:
            additions += NO_NEW_PRIV
        if name in DROP_ALL and "cap_drop" not in joined:
            additions += CAP_DROP
        if "logging:" not in joined:
            additions += LOGGING
        out.extend(body)
        if additions:
            out.append(additions)
        out.extend(tail)
        i = j
    return "".join(out)


def main() -> int:
    if not os.path.exists(COMPOSE):
        print(f"{COMPOSE} پیدا نشد؛ در پوشه‌ی پروژه (/opt/mavela) اجرا کنید.", file=sys.stderr)
        return 1
    original = open(COMPOSE, encoding="utf-8").read()
    updated = harden(original)
    if updated == original:
        print("بدون تغییر (قبلاً اعمال شده است).")
        return 0

    if not os.path.exists(BACKUP):
        shutil.copy(COMPOSE, BACKUP)
    open(COMPOSE, "w", encoding="utf-8").write(updated)

    if os.environ.get("SKIP_VALIDATE") != "1":
        check = subprocess.run(
            ["docker", "compose", "-f", COMPOSE, "--env-file", ".env.prod", "config", "-q"],
            capture_output=True, text=True,
        )
        if check.returncode != 0:
            shutil.copy(BACKUP, COMPOSE)
            print("اعتبارسنجی compose ناموفق بود؛ فایل به حالت قبل برگشت:\n" + check.stderr, file=sys.stderr)
            return 1
    print("اعمال شد. پشتیبان:", BACKUP)
    return 0


if __name__ == "__main__":
    sys.exit(main())
