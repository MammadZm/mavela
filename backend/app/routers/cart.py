import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.order import Order
from app.models.product import Product
from app.core.enums import OrderStatus
from app.schemas.cart import CartItemAdd, CartRead, ApplyDiscountRequest, CheckoutRequest, OrderRead
from app.deps import get_current_user
from app.models.user import User
from app.services.cart_service import (
    get_or_create_cart,
    add_item_to_cart,
    apply_discount_to_cart,
    recalculate_cart_total,
)

router = APIRouter(prefix="/cart", tags=["cart"])


@router.get("/", response_model=CartRead)
async def get_cart(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """دریافت سبد خرید فعال کاربر جاری."""
    cart = await get_or_create_cart(db, current_user.id)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart


@router.post("/items", response_model=CartRead)
async def add_to_cart(
    payload: CartItemAdd,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """افزودن یک محصول به سبد خرید."""
    return await add_item_to_cart(db, current_user.id, payload.product_id, payload.quantity)


@router.delete("/items/{item_id}", response_model=CartRead)
async def remove_from_cart(
    item_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """حذف یک قلم از سبد خرید."""
    cart = await get_or_create_cart(db, current_user.id)
    item = next((i for i in cart.items if i.id == item_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="قلم مورد نظر در سبد یافت نشد")

    cart.items.remove(item)
    await db.flush()
    await recalculate_cart_total(db, cart)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart


@router.post("/apply-discount", response_model=CartRead)
async def apply_discount(
    payload: ApplyDiscountRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """اعمال کد تخفیف روی سبد خرید فعلی."""
    cart = await get_or_create_cart(db, current_user.id)
    return await apply_discount_to_cart(db, cart, payload.code)


@router.post("/checkout", response_model=OrderRead)
async def checkout(
    payload: CheckoutRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """نهایی‌کردن سفارش؛ پیش از تایید نهایی، تکمیل بودن پروفایل (نام، آدرس، تلفن) الزامی است."""
    if not current_user.profile_is_complete and not payload.shipping_address:
        raise HTTPException(
            status_code=400,
            detail="برای ثبت نهایی سفارش باید پروفایل خود (نام، آدرس، تلفن) را تکمیل کنید",
        )

    result = await db.execute(
        select(Order).options(selectinload(Order.items)).where(
            Order.user_id == current_user.id, Order.is_cart == True, Order.status == OrderStatus.PENDING  # noqa: E712
        )
    )
    cart = result.scalar_one_or_none()
    if cart is None or not cart.items:
        raise HTTPException(status_code=400, detail="سبد خرید خالی است")

    # بررسی و کسر موجودی
    for item in cart.items:
        product_result = await db.execute(select(Product).where(Product.id == item.product_id))
        product = product_result.scalar_one_or_none()
        if product is None or product.stock_quantity < item.quantity:
            raise HTTPException(status_code=400, detail=f"موجودی کافی برای یکی از محصولات وجود ندارد")
        product.stock_quantity -= item.quantity

    cart.is_cart = False
    cart.status = OrderStatus.AWAITING_PAYMENT
    cart.shipping_address = payload.shipping_address or current_user.address
    cart.recipient_name = current_user.full_name
    cart.recipient_phone = current_user.phone_number

    if cart.discount_code_id:
        from app.models.discount_code import DiscountCode
        discount_result = await db.execute(select(DiscountCode).where(DiscountCode.id == cart.discount_code_id))
        discount = discount_result.scalar_one_or_none()
        if discount:
            discount.used_count += 1

    await db.commit()
    await db.refresh(cart)
    return cart
