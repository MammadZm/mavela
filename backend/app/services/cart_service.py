import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.models.discount_code import DiscountCode
from app.core.enums import OrderStatus, DiscountType


async def get_or_create_cart(db: AsyncSession, user_id: uuid.UUID) -> Order:
    """سبد خرید فعال کاربر را برمی‌گرداند یا در صورت نبود، یکی می‌سازد."""
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items))
        .where(Order.user_id == user_id, Order.is_cart == True, Order.status == OrderStatus.PENDING)  # noqa: E712
    )
    cart = result.scalar_one_or_none()
    if cart is None:
        cart = Order(user_id=user_id, is_cart=True, status=OrderStatus.PENDING)
        db.add(cart)
        await db.flush()
    return cart


async def recalculate_cart_total(db: AsyncSession, cart: Order) -> None:
    """مجموع مبلغ سبد را بر اساس آیتم‌ها و تخفیف اعمال‌شده دوباره محاسبه می‌کند."""
    subtotal = sum(float(item.unit_price) * item.quantity for item in cart.items)

    discount_amount = 0.0
    if cart.discount_code_id:
        result = await db.execute(select(DiscountCode).where(DiscountCode.id == cart.discount_code_id))
        discount = result.scalar_one_or_none()
        if discount:
            if subtotal < float(discount.min_purchase_amount):
                cart.discount_code_id = None
            elif discount.discount_type == DiscountType.PERCENT:
                discount_amount = subtotal * float(discount.percent_off) / 100
            else:
                discount_amount = float(discount.amount_off)

    cart.discount_amount = round(discount_amount, 2)
    cart.total_amount = round(max(subtotal - discount_amount, 0), 2)


async def add_item_to_cart(db: AsyncSession, user_id: uuid.UUID, product_id: uuid.UUID, quantity: int) -> Order:
    """افزودن محصول به سبد خرید؛ موجودی بررسی می‌شود ولی از انبار کسر نمی‌شود (کسر در نهایی‌کردن سفارش انجام می‌شود)."""
    result = await db.execute(select(Product).where(Product.id == product_id, Product.is_active == True))  # noqa: E712
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")
    if product.stock_quantity < quantity:
        raise HTTPException(status_code=400, detail="موجودی کافی نیست")

    cart = await get_or_create_cart(db, user_id)

    existing_item = next((i for i in cart.items if i.product_id == product_id), None)
    if existing_item:
        existing_item.quantity += quantity
        existing_item.unit_price = product.final_price
    else:
        cart.items.append(
            OrderItem(product_id=product_id, quantity=quantity, unit_price=product.final_price)
        )

    await db.flush()
    await recalculate_cart_total(db, cart)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart


async def apply_discount_to_cart(db: AsyncSession, cart: Order, code: str) -> Order:
    """اعمال کد تخفیف روی سبد خرید فعلی پس از بررسی اعتبار آن."""
    result = await db.execute(select(DiscountCode).where(DiscountCode.code == code))
    discount = result.scalar_one_or_none()
    if discount is None or not discount.is_active:
        raise HTTPException(status_code=404, detail="کد تخفیف نامعتبر است")
    if discount.expires_at and discount.expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="کد تخفیف منقضی شده است")
    if discount.max_uses is not None and discount.used_count >= discount.max_uses:
        raise HTTPException(status_code=400, detail="ظرفیت استفاده از این کد تمام شده است")

    subtotal = sum(float(item.unit_price) * item.quantity for item in cart.items)
    if subtotal < float(discount.min_purchase_amount):
        raise HTTPException(
            status_code=400,
            detail=f"حداقل مبلغ خرید برای این کد {discount.min_purchase_amount} است",
        )

    cart.discount_code_id = discount.id
    await recalculate_cart_total(db, cart)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart
