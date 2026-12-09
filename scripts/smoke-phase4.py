#!/usr/bin/env python3
"""Smoke test فاز ۴ (stdlib).  BASE=https://mavela.ir/api
یک حساب مشتری آزمایشی (شماره‌ی تصادفی) می‌سازد؛ بعد از تست می‌توانید در /admin/users غیرفعالش کنید.
تست محدودیت نرخ در انتها اجرا می‌شود؛ تا حدود یک دقیقه بعد از آن ممکن است ورود از همین IP کند شود."""
import json, os, random, sys, time, urllib.request, urllib.error

BASE = os.environ["BASE"].rstrip("/")
ROOT = BASE.rsplit("/api", 1)[0]
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) smoke-phase4", "Accept": "application/json"}
ok = bad = 0

def call(method, url, body=None, token=None):
    h = dict(UA)
    if token: h["Authorization"] = "Bearer " + token
    data = None
    if body is not None: data = json.dumps(body).encode(); h["Content-Type"] = "application/json"
    r = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=60) as x:
            t = x.read()
            try: return x.status, json.loads(t), x.headers
            except Exception: return x.status, t.decode("utf8", "replace"), x.headers
    except urllib.error.HTTPError as e:
        t = e.read()
        try: return e.code, json.loads(t), e.headers
        except Exception: return e.code, t.decode("utf8", "replace"), e.headers

def api(method, path, body=None, token=None): return call(method, BASE + path, body, token)

def check(name, cond, extra=""):
    global ok, bad
    ok += bool(cond); bad += (not cond)
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {extra}"))

# ---------- هدرهای امنیتی ----------
s, _, h = call("GET", ROOT + "/")
check("site reachable", s == 200, s)
check("HSTS", "max-age" in (h.get("Strict-Transport-Security") or ""), dict(h))
check("nosniff", (h.get("X-Content-Type-Options") or "").lower() == "nosniff")
check("X-Frame-Options DENY", (h.get("X-Frame-Options") or "").upper() == "DENY")
check("Referrer-Policy", bool(h.get("Referrer-Policy")))
check("CSP (report-only or enforced)", bool(h.get("Content-Security-Policy") or h.get("Content-Security-Policy-Report-Only")))
check("no X-Powered-By", not h.get("X-Powered-By"), h.get("X-Powered-By"))
s, _, h = api("GET", "/products/")
check("API responses are no-store", "no-store" in (h.get("Cache-Control") or ""), h.get("Cache-Control"))
check("API docs closed", call("GET", BASE + "/docs")[0] in (404, 401, 403) and call("GET", BASE + "/openapi.json")[0] in (404, 401, 403))
s, _, _ = call("GET", ROOT + "/media/receipts/x.webp")
check("/media/receipts blocked", s == 404, s)

# ---------- حساب آزمایشی ----------
phone = "0912" + "".join(str(random.randint(0, 9)) for _ in range(7))
pw1, pw2 = "Test@12345", "Test@67890"
s, u, _ = api("POST", "/auth/register", dict(full_name="تست امنیت", phone_number=phone, password=pw1,
              address="زنجان خیابان آزمایش پلاک ۱", province="زنجان", city="زنجان", postal_code="4514495171"))
check("register throwaway user", s == 201, (s, u))
s, t, _ = api("POST", "/auth/login", {"phone_number": phone, "password": pw1})
check("login", s == 200, (s, t)); tok1 = t["access_token"]

# ---------- تغییر رمز و ابطال توکن ----------
s, t, _ = api("POST", "/auth/change-password", {"current_password": "wrong", "new_password": pw2}, tok1)
check("change-password wrong current -> 400", s == 400, (s, t))
s, t, _ = api("POST", "/auth/change-password", {"current_password": pw1, "new_password": pw1}, tok1)
check("change-password same password -> 400", s == 400, (s, t))
s, t, _ = api("POST", "/auth/change-password", {"current_password": pw1, "new_password": "weakpassword"}, tok1)
check("change-password weak (no digit/symbol) -> 422", s == 422, (s, t))
time.sleep(1.2)  # تا iat توکن جدید با ثانیه‌ی تغییر رمز فرق کند و آزمون پایدار باشد
s, t, _ = api("POST", "/auth/change-password", {"current_password": pw1, "new_password": pw2}, tok1)
check("change-password ok returns new token", s == 200 and "access_token" in t, (s, t)); tok2 = t.get("access_token")
s, _, _ = api("GET", "/auth/me", token=tok1)
check("old token rejected after password change (401)", s == 401, s)
s, _, _ = api("GET", "/auth/me", token=tok2)
check("new token works", s == 200, s)
s, _, _ = api("POST", "/auth/login", {"phone_number": phone, "password": pw1})
check("old password rejected", s == 401, s)
s, t, _ = api("POST", "/auth/login", {"phone_number": phone, "password": pw2})
check("new password login", s == 200, (s, t))

# ---------- قفل حساب ----------
msgs = set()
for i in range(8):
    s, t, _ = api("POST", "/auth/login", {"phone_number": phone, "password": "Wrong#" + str(i)})
    msgs.add(t.get("detail") if isinstance(t, dict) else str(t))
s, t, _ = api("POST", "/auth/login", {"phone_number": phone, "password": pw2})
check("account locked: correct password refused (401)", s == 401, (s, t))
s, t2, _ = api("POST", "/auth/login", {"phone_number": "09" + "1" + "".join(str(random.randint(0, 9)) for _ in range(8)), "password": "Nope#1234"})
msgs.add(t2.get("detail") if isinstance(t2, dict) else str(t2))
check("same message for wrong pw / locked / unknown user (no enumeration)", len(msgs) == 1, msgs)

# ---------- محدودیت نرخ nginx (آخر، چون IP را موقتاً محدود می‌کند) ----------
codes = []
for _ in range(60):
    s, _, _ = api("POST", "/auth/login", {"phone_number": "09120000001", "password": "Nope#1234"})
    codes.append(s)
check("nginx rate limit returns 429 under burst", 429 in codes, sorted(set(codes)))

print(f"\n{ok} passed, {bad} failed"); sys.exit(1 if bad else 0)
