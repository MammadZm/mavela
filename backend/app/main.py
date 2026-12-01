from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routers import admin_users, admin_settings

from app.config import settings
from app.routers import (
    auth, users, products, categories, purchase_lists,
    cart, discount_codes, payments, notifications, reports,
)

app = FastAPI(title="Shop API", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(products.router)
app.include_router(categories.router)
app.include_router(purchase_lists.router)
app.include_router(cart.router)
app.include_router(discount_codes.router)
app.include_router(payments.router)
app.include_router(notifications.router)
app.include_router(reports.router)
app.include_router(admin_users.router)
app.include_router(admin_settings.router)


@app.get("/health")
async def health_check():
    return {"status": "ok"}
