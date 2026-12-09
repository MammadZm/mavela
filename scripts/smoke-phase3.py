#!/usr/bin/env python3
"""Smoke test فاز ۳ (stdlib).  متغیرها:
  BASE=https://mavela.ir/api  CUST_PHONE CUST_PASS  ADMIN_EMAIL ADMIN_PASS
  اختیاری: CUST2_PHONE CUST2_PASS (مشتری دوم برای تست دسترسی به رسید)
توجه: یک واحد از یک محصول با تحویل سفارش آزمایشی مصرف می‌شود (در /admin/inventory دستی اضافه کنید)."""
import json, os, struct, sys, urllib.request, urllib.error, uuid, zlib

BASE = os.environ["BASE"].rstrip("/")
ROOT = BASE.rsplit("/api", 1)[0]
ok = bad = 0
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) smoke-phase3", "Accept": "application/json"}

def call(method, path, body=None, token=None, raw=None, ctype=None, base=None):
    h = dict(UA)
    if token: h["Authorization"] = "Bearer " + token
    data = raw
    if body is not None: data = json.dumps(body).encode(); h["Content-Type"] = "application/json"
    if ctype: h["Content-Type"] = ctype
    r = urllib.request.Request((base or BASE) + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=60) as x:
            t = x.read(); ct = x.headers.get("Content-Type", "")
            return x.status, (json.loads(t) if t and "json" in ct else t), x.headers
    except urllib.error.HTTPError as e:
        t = e.read()
        try: return e.code, json.loads(t), e.headers
        except Exception: return e.code, t.decode("utf8", "replace"), e.headers

def check(name, cond, extra=""):
    global ok, bad
    ok += bool(cond); bad += (not cond)
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {extra}"))

def png():
    def ch(t, d): c = struct.pack(">I", len(d)) + t + d; return c + struct.pack(">I", zlib.crc32(t + d))
    raw = b"".join(b"\x00" + b"\xff\x00\x00" * 8 for _ in range(8))
    return b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", 8, 8, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")

def login(body):
    s, t, _ = call("POST", "/auth/login", body); assert s == 200, (s, t); return t["access_token"]

ctok = login({"phone_number": os.environ["CUST_PHONE"], "password": os.environ["CUST_PASS"]})
atok = login({"email": os.environ["ADMIN_EMAIL"], "password": os.environ["ADMIN_PASS"]})
check("logins", True)

s, prods, _ = call("GET", "/products/")
prods = prods if isinstance(prods, list) else prods.get("items", [])

def fill_cart():
    for pr in prods:
        if not pr.get("is_active"): continue
        s, c, _ = call("POST", "/cart/items", {"product_id": pr["id"], "quantity": 1}, ctok)
        if s in (200, 201): return True
        s2, det, _ = call("GET", "/products/" + str(pr["id"]))
        for v in (det.get("variants") or []) if isinstance(det, dict) else []:
            if v.get("is_active", True):
                s, c, _ = call("POST", "/cart/items", {"product_id": pr["id"], "variant_id": v["id"], "quantity": 1}, ctok)
                if s in (200, 201): return True
    return False

s, cities, _ = call("GET", "/shipping/cities?keyword=" + urllib.request.quote("تهران"), token=ctok)
city = cities[0]
s, q, _ = call("POST", "/shipping/quote", {"to_city_id": city["city_id"]}, ctok)
cheapest = min(q["options"], key=lambda o: o["price"])

def place_order():
    assert fill_cart(), "cannot add to cart"
    body = dict(recipient_name="تست ۳", recipient_phone="09120000000", province=city["province_name"], city=city["city_name"],
                city_id=city["city_id"], address="تهران خیابان آزمایش پلاک ۲", postal_code="1234567890",
                shipping_option_id=cheapest["id"], save_to_profile=False)
    s, o, _ = call("POST", "/cart/checkout", body, ctok); assert s == 200, (s, o); return o

def upload_receipt(token):
    bd = uuid.uuid4().hex; b = ("--" + bd).encode()
    mp = b + b'\r\nContent-Disposition: form-data; name="file"; filename="r.png"\r\nContent-Type: image/png\r\n\r\n' + png() + b"\r\n" + b + b"--\r\n"
    s, up, _ = call("POST", "/payments/card/receipt-upload", token=token, raw=mp, ctype="multipart/form-data; boundary=" + bd)
    assert s == 201, (s, up); return up["receipt_image_url"]

# ---------- سفارش ۱: چرخه کامل تا تحویل ----------
o = place_order(); oid = o["id"]
url = upload_receipt(ctok)
s, p, _ = call("POST", "/payments/card/submit", {"order_id": oid, "receipt_image_url": url}, ctok)
check("order1: submit receipt", s == 201, (s, p))

name = url.rsplit("/", 1)[1]
s, t, _ = call("GET", "/payments/card/receipts/" + name)
check("receipt: no token -> 401", s == 401, s)
s, t, h = call("GET", "/payments/card/receipts/" + name, token=ctok)
check("receipt: owner -> 200 image/webp no-store", s == 200 and "image/webp" in h.get("Content-Type", "") and "no-store" in h.get("Cache-Control", ""), (s, dict(h)))
s, t, _ = call("GET", "/payments/card/receipts/" + name, token=atok)
check("receipt: admin -> 200", s == 200, s)
if os.environ.get("CUST2_PHONE"):
    c2 = login({"phone_number": os.environ["CUST2_PHONE"], "password": os.environ["CUST2_PASS"]})
    s, t, _ = call("GET", "/payments/card/receipts/" + name, token=c2)
    check("receipt: other customer -> 404", s == 404, s)
s, t, _ = call("GET", "/media/receipts/" + name, base=ROOT)
check("receipt: public /media path blocked (404)", s == 404, s)
s, t, _ = call("GET", "/payments/card/receipts/..%2f..%2fetc%2fpasswd", token=atok)
check("receipt: path traversal rejected", s in (400, 404), s)
s, t, _ = call("GET", "/payments/card/destinations")
check("destinations list requires auth", s in (401, 403), s)

s, d, _ = call("GET", "/admin/orders/" + oid, token=atok)
check("admin detail awaiting_payment, no transitions while receipt pending", s == 200 and d["status"] == "awaiting_payment" and d["allowed_transitions"] == [], d if s != 200 else d["allowed_transitions"])
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "cancelled", "reason": "تست"}, atok)
check("admin cannot cancel while receipt pending -> 409", s == 409, (s, t))
s, t, _ = call("GET", "/admin/orders/", token=ctok)
check("customer cannot list admin orders -> 403", s == 403, s)

s, t, _ = call("POST", f"/payments/card/{p['id']}/review", {"approve": True}, atok)
check("approve receipt (inventory consumed)", s == 200, (s, t))
s, d, _ = call("GET", "/admin/orders/" + oid, token=atok)
check("status paid", d["status"] == "paid", d["status"])
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "delivered"}, atok)
check("paid -> delivered rejected (409)", s == 409, (s, t))
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "processing"}, atok)
check("paid -> processing", s == 200 and t["status"] == "processing", (s, t))
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "shipped"}, atok)
check("shipped without tracking -> 400", s == 400, (s, t))
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "shipped", "tracking_code": "۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶۷۸۹۰۱۲"}, atok)
check("processing -> shipped (digits normalized)", s == 200 and t["tracking_code"] == "12345678901234567890" + "12", (s, t if s != 200 else t["tracking_code"]))
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "cancelled", "reason": "تست لغو"}, atok)
check("shipped cannot be cancelled -> 409", s == 409, (s, t))
s, t, _ = call("POST", f"/admin/orders/{oid}/status", {"status": "delivered"}, atok)
check("shipped -> delivered", s == 200 and t["status"] == "delivered", (s, t))
s, t, _ = call("PATCH", f"/admin/orders/{oid}/note", {"admin_note": "یادداشت تست"}, atok)
check("admin note saved", s == 200 and t["admin_note"] == "یادداشت تست", (s, t))

s, mine, _ = call("GET", "/orders/" + oid, token=ctok)
check("customer sees tracking + delivered", s == 200 and mine["status"] == "delivered" and mine["tracking_code"], mine)
check("customer detail hides admin note", "admin_note" not in mine)
actions = [e["action"] for e in d["events"]] if s == 200 else []
s, d2, _ = call("GET", "/admin/orders/" + oid, token=atok)
acts = [e["action"] for e in d2["events"]]
check("audit trail has all steps", acts[:3] == ["created", "receipt_submitted", "payment_approved"] and acts.count("status_changed") == 3, acts)
s, notifs, _ = call("GET", "/notifications/", token=ctok)
check("customer got notifications", s == 200, (s, notifs))

s, lst, _ = call("GET", "/admin/orders/?q=" + oid[:8], token=atok)
check("admin search by id prefix", s == 200 and any(r["id"] == oid for r in lst["items"]), (s, lst))
s, lst, _ = call("GET", "/admin/orders/?status=delivered&page_size=5", token=atok)
check("admin filter by status", s == 200 and all(r["status"] == "delivered" for r in lst["items"]) and "delivered" in lst["status_counts"], (s, lst))
s, t, _ = call("GET", "/admin/orders/?q=%25%27%3B--", token=atok)
check("search input with special chars is safe", s == 200, (s, t))

# ---------- سفارش ۲: انصراف مشتری ----------
o2 = place_order(); oid2 = o2["id"]
s, t, _ = call("POST", f"/orders/{oid2}/cancel", token=atok)
check("cancel by non-owner -> 404", s == 404, (s, t))
s, t, _ = call("POST", f"/orders/{oid2}/cancel", token=ctok)
check("customer cancel before receipt", s == 200 and t["status"] == "cancelled" and t["cancel_reason"] == "انصراف مشتری", (s, t))
s, t, _ = call("POST", f"/orders/{oid2}/cancel", token=ctok)
check("second cancel -> 409", s == 409, (s, t))

# ---------- سفارش ۳: ادمین سفارش پرداخت‌شده را لغو می‌کند (بازگشت موجودی) ----------
o3 = place_order(); oid3 = o3["id"]
url3 = upload_receipt(ctok)
s, p3, _ = call("POST", "/payments/card/submit", {"order_id": oid3, "receipt_image_url": url3}, ctok)
s, t, _ = call("POST", f"/payments/card/{p3['id']}/review", {"approve": True}, atok)
s, t, _ = call("POST", f"/admin/orders/{oid3}/status", {"status": "cancelled"}, atok)
check("admin cancel requires reason -> 400", s == 400, (s, t))
s, t, _ = call("POST", f"/admin/orders/{oid3}/status", {"status": "cancelled", "reason": "تست بازگشت موجودی"}, atok)
check("admin cancels paid order (restock)", s == 200 and t["status"] == "cancelled" and t["inventory_status"] == "released", (s, t))

print(f"\n{ok} passed, {bad} failed"); sys.exit(1 if bad else 0)
