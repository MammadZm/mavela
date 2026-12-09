#!/usr/bin/env python3
"""Smoke test فاز ۲b (فقط stdlib).  مثال:
  BASE=https://example.com/api CUST_PHONE=09... CUST_PASS=... ADMIN_EMAIL=... ADMIN_PASS=... python3 scripts/smoke-phase2b.py
سفارش آزمایشی در انتها با «رد رسید» لغو می‌شود تا موجودی آزاد شود."""
import json, os, struct, sys, urllib.request, urllib.error, uuid, zlib

BASE = os.environ["BASE"].rstrip("/")
ok = bad = 0

def call(method, path, body=None, token=None, raw=None, ctype=None):
    h = {}
    if token: h["Authorization"] = "Bearer " + token
    data = raw
    if body is not None: data = json.dumps(body).encode(); h["Content-Type"] = "application/json"
    if ctype: h["Content-Type"] = ctype
    r = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=60) as x: t = x.read(); return x.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read()
        try: return e.code, json.loads(t)
        except Exception: return e.code, t.decode("utf8", "replace")

def check(name, cond, extra=""):
    global ok, bad
    ok += bool(cond); bad += (not cond)
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {extra}"))

def png():
    def ch(t, d): c = struct.pack(">I", len(d)) + t + d; return c + struct.pack(">I", zlib.crc32(t + d))
    raw = b"".join(b"\x00" + b"\xff\x00\x00" * 8 for _ in range(8))
    return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")

s, t = call("POST", "/auth/login", {"phone_number": os.environ["CUST_PHONE"], "password": os.environ["CUST_PASS"]})
check("customer login", s == 200, t); ctok = t["access_token"]
s, t = call("POST", "/auth/login", {"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASS"]})
check("admin login", s == 200, t); atok = t["access_token"]

s, prods = call("GET", "/products/")
prods = prods if isinstance(prods, list) else prods.get("items", [])
prod = next((p for p in prods if p.get("is_active") and not p.get("is_out_of_stock") and not p.get("variant_count")), None)
check("found simple in-stock product", prod is not None);
if not prod: sys.exit(1)
s, cart = call("POST", "/cart/items", {"product_id": prod["id"], "quantity": 1}, ctok)
check("add to cart", s == 200, cart)

s, cities = call("GET", "/shipping/cities?keyword=" + urllib.request.quote("تهران"), token=ctok)
check("city search", s == 200 and cities, cities); city = cities[0]
s, q = call("POST", "/shipping/quote", {"to_city_id": city["city_id"]}, ctok)
check("quote has options", s == 200 and q["options"], q); opts = q["options"]
cheapest = min(opts, key=lambda o: o["price"])
check("options sorted cheapest first", opts[0]["id"] == cheapest["id"])

body = dict(recipient_name="تست ۲b", recipient_phone="۰۹۱۲۰۰۰۰۰۰۰", province=city["province_name"], city=city["city_name"],
            city_id=city["city_id"], address="تهران خیابان آزمایش پلاک ۱", postal_code="۱۲۳۴۵۶۷۸۹۰",
            shipping_option_id="NOPE:NOPE", save_to_profile=False)
s, t = call("POST", "/cart/checkout", body, ctok)
check("bogus shipping option -> 409", s == 409, (s, t))
body["shipping_option_id"] = cheapest["id"]
s, o = call("POST", "/cart/checkout", body, ctok)
check("checkout ok", s == 200, (s, o))
if s != 200: sys.exit(1)
check("payable = goods + shipping", abs(o["payable_amount"] - (o["total_amount"] + cheapest["price"])) < 1, o)
check("shipping_cost = quoted", int(o["shipping_cost"]) == cheapest["price"], o)

s, d = call("GET", "/orders/" + o["id"], token=ctok)
check("order detail", s == 200 and d["status"] == "awaiting_payment", d)
check("deadline ~ window", 3500 <= (__import__("datetime").datetime.fromisoformat(d["receipt_deadline_at"]) - __import__("datetime").datetime.fromisoformat(d["server_time"])).total_seconds() <= 3600, d["receipt_deadline_at"])
check("destination card present", bool(d["destination"]), d["destination"])
s, t = call("GET", "/orders/" + o["id"], token=atok)
check("other user cannot read order (admin is not owner)", s == 404, s)

s, t = call("POST", "/payments/card/submit", {"order_id": o["id"], "receipt_image_url": "https://evil.example/x.png"}, ctok)
check("foreign receipt URL rejected", s == 400, (s, t))
bd = uuid.uuid4().hex; b = ("--" + bd).encode()
mp = b + b'\r\nContent-Disposition: form-data; name="file"; filename="r.png"\r\nContent-Type: image/png\r\n\r\n' + png() + b"\r\n" + b + b"--\r\n"
s, up = call("POST", "/payments/card/receipt-upload", token=ctok, raw=mp, ctype="multipart/form-data; boundary=" + bd)
check("receipt upload", s == 201 and up["receipt_image_url"].startswith("/media/receipts/"), (s, up))
s, p = call("POST", "/payments/card/submit", {"order_id": o["id"], "receipt_image_url": up["receipt_image_url"], "source_card_last4": "۱۲۳۴"}, ctok)
check("submit receipt", s == 201, (s, p))
check("payment amount = payable", abs(p["amount"] - o["payable_amount"]) < 1, p)
s, t = call("POST", "/payments/card/submit", {"order_id": o["id"], "receipt_image_url": up["receipt_image_url"]}, ctok)
check("double submit -> 409", s == 409, (s, t))

s, t = call("POST", f"/payments/card/{p['id']}/review", {"approve": False}, atok)
check("cleanup: reject receipt (releases stock)", s == 200, (s, t))
print(f"\n{ok} passed, {bad} failed"); sys.exit(1 if bad else 0)
