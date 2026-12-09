#!/usr/bin/env python3
"""ویرایش تکرارپذیر (idempotent) فایل‌های موجود پروژه.
استفاده: patch_files.py <ریشهٔ پروژه>
اجرای چندباره امن است؛ مواردی که انجام شده باشند رد می‌شوند."""
import re
import sys
from pathlib import Path

ROOT = Path(sys.argv[1]).resolve()
errors, warnings = [], []


def load(rel):
    p = ROOT / rel
    return p, (p.read_text(encoding="utf-8") if p.is_file() else None)


def save(p, text, msg):
    p.write_text(text, encoding="utf-8")  # روی همان inode می‌نویسد (برای bind mount مهم است)
    print(f"  ✔ {msg}")


def skip(msg):
    print(f"  – {msg}: از قبل انجام شده")


def last_match(pattern, text, flags=0):
    m = None
    for m in re.finditer(pattern, text, flags):
        pass
    return m


def patch_types():
    rel = "frontend/src/lib/types.ts"
    p, s = load(rel)
    if s is None:
        return errors.append(f"{rel} پیدا نشد")
    if "SiteContact" in s:
        return skip(rel)
    s = s.rstrip() + (
        "\n\nexport interface SiteContact {\n"
        "  contact_email: string | null;\n"
        "  instagram: string | null;\n"
        "  telegram: string | null;\n"
        "}\n"
    )
    save(p, s, f"{rel}: SiteContact اضافه شد")


def patch_main():
    rel = "backend/app/main.py"
    p, s = load(rel)
    if s is None:
        return errors.append(f"{rel} پیدا نشد")
    changed = False
    head = s.split("app = FastAPI(")[0]
    if "site_settings" not in head:
        m = last_match(r"^from app\.routers import (?:\([^)]*\)[^\n]*|[^\n]*)\n", s, re.M)
        if not m:
            return errors.append(f"{rel}: import مربوط به app.routers پیدا نشد")
        s = s[:m.end()] + "from app.routers import site_settings\n" + s[m.end():]
        changed = True
    if "site_settings.router" not in s:
        m = last_match(r"^app\.include_router\([^\n]*\)[ \t]*$", s, re.M)
        if not m:
            return errors.append(f"{rel}: app.include_router پیدا نشد")
        s = s[:m.end()] + "\napp.include_router(site_settings.router)" + s[m.end():]
        changed = True
    save(p, s, f"{rel}: router ثبت شد") if changed else skip(rel)


def patch_models():
    rel = "backend/app/models/__init__.py"
    p, s = load(rel)
    if s is None:
        return errors.append(f"{rel} پیدا نشد")
    if "SiteSetting" in s:
        return skip(rel)
    line = "from app.models.site_setting import SiteSetting  # noqa: F401\n"
    m = last_match(r"^from app\.models\.[^\n(]*(?:\([^)]*\))?[^\n]*\n", s, re.M)
    s = (s[:m.end()] + line + s[m.end():]) if m else (line + s)
    m = re.search(r"__all__\s*=\s*\[(.*?)\]", s, re.S)
    if m:
        body = m.group(1).rstrip()
        if body and not body.endswith(","):
            body += ","
        s = s[:m.start()] + "__all__ = [" + body + '\n    "SiteSetting",\n]' + s[m.end():]
    save(p, s, f"{rel}: SiteSetting اضافه شد")


def patch_config():
    rel = "frontend/src/lib/config.ts"
    p, s = load(rel)
    if s is None:
        return errors.append(f"{rel} پیدا نشد")
    if "/admin/site-settings" in s:
        return skip(rel)
    m = re.search(r"export const ADMIN_NAV\b[^=]*=\s*\[", s)
    if not m:
        return errors.append(f"{rel}: ADMIN_NAV پیدا نشد")
    end = s.find("\n];", m.end())
    if end == -1:
        return errors.append(f"{rel}: پایان ADMIN_NAV پیدا نشد")
    before = s[:end].rstrip()
    if not before.endswith(",") and not before.endswith("["):
        before += ","
    item = '  { label: "تماس با ما", href: "/admin/site-settings" },'
    save(p, before + "\n" + item + s[end:], f"{rel}: منوی «تماس با ما» اضافه شد")


def patch_layout():
    rel = "frontend/src/app/layout.tsx"
    p, s = load(rel)
    if s is None:
        return errors.append(f"{rel} پیدا نشد")
    changed = False
    if "components/Footer" not in s:
        m = last_match(r"^import [^\n]*\n", s, re.M)
        if not m:
            return errors.append(f"{rel}: importها پیدا نشد")
        s = s[:m.end()] + 'import Footer from "@/components/Footer";\n' + s[m.end():]
        changed = True
    if "<Footer" not in s:
        if "{children}" not in s:
            return errors.append(f"{rel}: {{children}} پیدا نشد")
        s = s.replace("{children}", "{children}\n        <Footer />", 1)
        changed = True
    save(p, s, f"{rel}: Footer اضافه شد") if changed else skip(rel)


def patch_old_footers():
    for rel in ["frontend/src/app/page.tsx", "frontend/src/app/products/[id]/page.tsx"]:
        p, s = load(rel)
        if s is None:
            warnings.append(f"{rel} پیدا نشد؛ دستی بررسی کنید")
            continue
        target = None
        for m in re.finditer(r"[ \t]*<footer\b.*?</footer>[ \t]*\n?", s, re.S):
            if "فراتر از زیبایی" in m.group(0):
                target = m
                break
        if not target:
            skip(f"{rel} (فوتر قدیمی پیدا نشد)")
            continue
        save(p, s[:target.start()] + s[target.end():], f"{rel}: فوتر قدیمی حذف شد")


def patch_nginx():
    rel = "nginx/nginx.prod.conf"
    p, s = load(rel)
    if s is None:
        return errors.append(f"{rel} پیدا نشد")
    if "trustseal.enamad.ir" in s:
        return skip(rel)
    new, n = re.subn(r"(img-src)([^;\"']*)", r"\g<1>\g<2> https://trustseal.enamad.ir", s)
    if n:
        save(p, new, f"{rel}: اینماد به {n} مورد img-src اضافه شد")
    elif "Content-Security-Policy" in s:
        warnings.append(f"{rel}: CSP هست ولی img-src ندارد؛ اگر default-src محدود است اینماد را دستی اضافه کنید")
    else:
        print("  – nginx: CSP ندارد، تغییری لازم نیست")


for step in (patch_types, patch_main, patch_models, patch_config,
             patch_layout, patch_old_footers, patch_nginx):
    step()

for w in warnings:
    print(f"  ! هشدار: {w}")
if errors:
    for e in errors:
        print(f"  ✖ خطا: {e}")
    sys.exit(1)
print("ویرایش فایل‌ها تمام شد.")
