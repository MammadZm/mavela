import uuid
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.order import Order
from app.models.product import Product
from app.models.product_variant import ProductVariant
from app.models.discount_code import DiscountCode
from app.core.enums import OrderStatus
from app.schemas.cart import CartItemAdd, CartRead, ApplyDiscountRequest, CheckoutRequest, OrderRead
from app.deps import get_current_user
from app.models.user import User
from app.services.cart_service import (
    get_or_create_cart,
    add_item_to_cart,
    apply_discount_to_cart,
    recalculate_cart_total,
    lock_cart_inventory_operations,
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
    return await add_item_to_cart(
        db,
        current_user.id,
        payload.product_id,
        payload.quantity,
        variant_id=payload.variant_id,
    )


@router.delete("/items/{item_id}", response_model=CartRead)
async def remove_from_cart(
    item_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """حذف یک قلم از سبد خرید."""
    await lock_cart_inventory_operations(db)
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
    await lock_cart_inventory_operations(db)

    if not current_user.profile_is_complete:
        raise HTTPException(
            status_code=400,
            detail="برای ثبت سفارش، نام، شماره موبایل، استان، شهر، آدرس کامل و کد پستی را در پروفایل تکمیل کنید",
        )

    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items))
        .where(
            Order.user_id == current_user.id,
            Order.is_cart == True,  # noqa: E712
            Order.status == OrderStatus.PENDING,
        )
        .with_for_update()
    )
    cart = result.scalar_one_or_none()
    if cart is None or not cart.items:
        raise HTTPException(status_code=400, detail="سبد خرید خالی است")

    # ابتدا محصولات و تنوع‌ها را قفل می‌کنیم.
    # ترتیب ثابت قفل‌ها احتمال deadlock را کاهش می‌دهد.
    product_ids = sorted({item.product_id for item in cart.items}, key=str)
    variant_ids = sorted(
        {item.variant_id for item in cart.items if item.variant_id is not None},
        key=str,
    )

    products_result = await db.execute(
        select(Product)
        .where(Product.id.in_(product_ids))
        .order_by(Product.id)
        .with_for_update()
    )
    products = {product.id: product for product in products_result.scalars().all()}

    variants = {}
    if variant_ids:
        variants_result = await db.execute(
            select(ProductVariant)
            .where(ProductVariant.id.in_(variant_ids))
            .order_by(ProductVariant.id)
            .with_for_update()
        )
        variants = {
            variant.id: variant
            for variant in variants_result.scalars().all()
        }

    # تعداد تمام ردیف‌های مربوط به هر محصول یا تنوع را تجمیع می‌کنیم.
    reservation_totals = {}
    reservation_objects = {}

    for item in cart.items:
        product = products.get(item.product_id)

        if product is None or not product.is_active:
            raise HTTPException(
                status_code=400,
                detail="یکی از محصولات سفارش دیگر قابل خرید نیست",
            )

        if item.variant_id is not None:
            variant = variants.get(item.variant_id)

            if (
                variant is None
                or variant.product_id != product.id
                or not variant.is_active
            ):
                raise HTTPException(
                    status_code=400,
                    detail="یکی از رنگ‌های انتخاب‌شده دیگر قابل خرید نیست",
                )

            stock_key = ("variant", variant.id)
            reservation_objects[stock_key] = variant

        else:
            active_variant_result = await db.execute(
                select(ProductVariant.id)
                .where(
                    ProductVariant.product_id == product.id,
                    ProductVariant.is_active == True,  # noqa: E712
                )
                .limit(1)
            )

            if active_variant_result.scalar_one_or_none() is not None:
                raise HTTPException(
                    status_code=400,
                    detail="برای یکی از محصولات، انتخاب رنگ الزامی است",
                )

            stock_key = ("product", product.id)
            reservation_objects[stock_key] = product

        reservation_totals[stock_key] = (
            reservation_totals.get(stock_key, 0) + item.quantity
        )

    # موجودی بر اساس مجموع تعداد هر محصول/تنوع بررسی می‌شود.
    for stock_key, total_quantity in reservation_totals.items():
        stock_object = reservation_objects[stock_key]
        available = stock_object.stock_quantity - stock_object.reserved_quantity

        if available < total_quantity:
            raise HTTPException(
                status_code=400,
                detail="موجودی یکی از محصولات یا رنگ‌های انتخاب‌شده کافی نیست",
            )

    # فقط پس از اعتبارسنجی تمام اقلام، رزرو انجام می‌شود.
    now = datetime.now(timezone.utc)

    for stock_key, total_quantity in reservation_totals.items():
        reservation_objects[stock_key].reserved_quantity += total_quantity

    cart.is_cart = False
    cart.status = OrderStatus.AWAITING_PAYMENT
    cart.inventory_status = "reserved"
    cart.inventory_reserved_at = now
    cart.inventory_finalized_at = None
    cart.inventory_released_at = None
    cart.receipt_deadline_at = now + timedelta(minutes=10)
    cart.receipt_warning_sent_at = None
    cart.receipt_submitted_at = None
    cart.last_admin_reminder_at = now

    cart.shipping_address = current_user.address
    cart.shipping_province = current_user.province
    cart.shipping_city = current_user.city
    cart.shipping_postal_code = current_user.postal_code
    cart.recipient_name = current_user.full_name
    cart.recipient_phone = current_user.phone_number

    if cart.discount_code_id:
        discount_result = await db.execute(
            select(DiscountCode)
            .where(DiscountCode.id == cart.discount_code_id)
            .with_for_update()
        )
        discount = discount_result.scalar_one_or_none()

        if discount is None or not discount.is_active:
            raise HTTPException(
                status_code=400,
                detail="کد تخفیف این سفارش دیگر معتبر نیست",
            )

        if discount.expires_at is not None and discount.expires_at <= now:
            raise HTTPException(
                status_code=400,
                detail="مهلت استفاده از کد تخفیف به پایان رسیده است",
            )

        if (
            discount.max_uses is not None
            and discount.used_count >= discount.max_uses
        ):
            raise HTTPException(
                status_code=400,
                detail="ظرفیت استفاده از این کد تخفیف تمام شده است",
            )

        subtotal = sum(
            float(item.unit_price) * item.quantity
            for item in cart.items
        )

        if subtotal < float(discount.min_purchase_amount):
            raise HTTPException(
                status_code=400,
                detail="مبلغ سفارش به حداقل خرید کد تخفیف نمی‌رسد",
            )

        discount.used_count += 1

    await db.commit()
    await db.refresh(cart)
    return cart
