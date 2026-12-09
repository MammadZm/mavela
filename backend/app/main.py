from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import (
    auth, users, products, categories, purchase_lists, purchases,
    cart, discount_codes, payments, notifications, reports,
    admin_users, admin_settings, product_galleries, shipping, orders, admin_orders,
    online_payments, site_settings,
    site_contact_phones,
)

# در production مستندات خودکار API خاموش است
_docs_kwargs = (
    {"docs_url": None, "redoc_url": None, "openapi_url": None}
    if settings.is_production
    else {}
)

app = FastAPI(title="Shop API", version="0.2.0", **_docs_kwargs)

# احراز هویت با هدر Authorization (Bearer) است، نه کوکی؛ پس credentials لازم نیست.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

@app.middleware("http")
async def no_store_api_responses(request, call_next):
    """
    پاسخ‌های API نباید توسط CDN یا مرورگر کش شوند (حاوی داده‌ی کاربر و توکن‌اند).
    مسیرهایی که خودشان Cache-Control می‌گذارند دست‌نخورده می‌مانند.
    """
    response = await call_next(request)
    if "cache-control" not in response.headers:
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(auth.router)
app.include_router(users.router)
app.include_router(products.router)
app.include_router(product_galleries.router)
app.include_router(categories.router)
app.include_router(purchase_lists.router)
app.include_router(purchases.router)
app.include_router(cart.router)
app.include_router(discount_codes.router)
app.include_router(payments.router)
app.include_router(online_payments.router)
app.include_router(notifications.router)
app.include_router(reports.router)
app.include_router(admin_users.router)
app.include_router(admin_settings.router)
app.include_router(shipping.router)
app.include_router(shipping.admin_router)
app.include_router(orders.router)
app.include_router(admin_orders.router)
app.include_router(site_settings.router)
app.include_router(site_contact_phones.router)


@app.get("/health")
async def health_check():
    return {"status": "ok"}
