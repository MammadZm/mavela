import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.models.product_variant import ProductVariant
from app.models.discount_code import DiscountCode
from app.core.enums import OrderStatus, DiscountType


async def lock_cart_inventory_operations(db: AsyncSession) -> None:
    """Serialize cart/checkout/variant-delete mutations in one DB transaction."""
    await db.execute(text("SELECT pg_advisory_xact_lock(781234567)"))


async def get_or_create_cart(db: AsyncSession, user_id: uuid.UUID) -> Order:
    """سبد خرید فعال کاربر را برمی‌گرداند یا در صورت نبود، یکی می‌سازد."""
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(
            Order.user_id == user_id,
            Order.is_cart == True,  # noqa: E712
            Order.status == OrderStatus.PENDING,
        )
        .with_for_update()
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
    if subtotal <= 0:
        cart.discount_code_id = None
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


async def add_item_to_cart(
    db: AsyncSession,
    user_id: uuid.UUID,
    product_id: uuid.UUID,
    quantity: int,
    variant_id: uuid.UUID | None = None,
) -> Order:
    """افزودن محصول یا تنوع مشخص به سبد؛ بدون رزرو موجودی."""
    await lock_cart_inventory_operations(db)
    cart = await get_or_create_cart(db, user_id)

    result = await db.execute(
        select(Product)
        .where(
            Product.id == product_id,
            Product.is_active == True,  # noqa: E712
        )
        .with_for_update()
    )
    product = result.scalar_one_or_none()

    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    variants_result = await db.execute(
        select(ProductVariant.id).where(
            ProductVariant.product_id == product_id,
            ProductVariant.is_active == True,  # noqa: E712
        ).limit(1)
    )
    product_has_variants = variants_result.scalar_one_or_none() is not None

    variant = None

    if product_has_variants and variant_id is None:
        raise HTTPException(status_code=400, detail="ابتدا رنگ محصول را انتخاب کنید")

    if variant_id is not None:
        variant_result = await db.execute(
            select(ProductVariant).where(
                ProductVariant.id == variant_id,
                ProductVariant.product_id == product_id,
                ProductVariant.is_active == True,  # noqa: E712
            )
            .with_for_update()
        )
        variant = variant_result.scalar_one_or_none()

        if variant is None:
            raise HTTPException(status_code=404, detail="تنوع انتخاب‌شده یافت نشد")

        available = variant.stock_quantity - variant.reserved_quantity
    else:
        available = product.stock_quantity - product.reserved_quantity

    existing_item = next(
        (
            item for item in cart.items
            if item.product_id == product_id and item.variant_id == variant_id
        ),
        None,
    )

    requested_quantity = quantity + (
        existing_item.quantity if existing_item else 0
    )

    if requested_quantity > 99:
        raise HTTPException(status_code=400, detail="حداکثر تعداد هر قلم در سبد ۹۹ عدد است")

    if requested_quantity > available:
        raise HTTPException(
            status_code=400,
            detail="موجودی قابل سفارش کافی نیست",
        )

    if existing_item:
        existing_item.quantity = requested_quantity
        existing_item.unit_price = product.final_price
    else:
        cart.items.append(
            OrderItem(
                product_id=product_id,
                variant_id=variant.id if variant else None,
                variant_name_snapshot=variant.name if variant else None,
                variant_color_code_snapshot=variant.color_code if variant else None,
                variant_color_number_snapshot=variant.color_number if variant else None,
                quantity=quantity,
                unit_price=product.final_price,
                product=product,
            )
        )

    await db.flush()
    await recalculate_cart_total(db, cart)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart


async def apply_discount_to_cart(db: AsyncSession, cart: Order, code: str) -> Order:
    """اعمال کد تخفیف روی سبد خرید فعلی پس از بررسی اعتبار آن."""
    result = await db.execute(
        select(DiscountCode)
        .where(DiscountCode.code == code)
        .with_for_update()
    )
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


async def update_cart_item_quantity(
    db: AsyncSession,
    user_id: uuid.UUID,
    item_id: uuid.UUID,
    quantity: int,
) -> Order:
    """به‌روزرسانی تعداد قلم سبد با قفل و اعتبارسنجی موجودی قابل سفارش."""
    await lock_cart_inventory_operations(db)
    cart = await get_or_create_cart(db, user_id)
    item = next((entry for entry in cart.items if entry.id == item_id), None)
    if item is None:
        raise HTTPException(status_code=404, detail="قلم مورد نظر در سبد یافت نشد")

    product_result = await db.execute(
        select(Product).where(Product.id == item.product_id).with_for_update()
    )
    product = product_result.scalar_one_or_none()
    if product is None or not product.is_active:
        raise HTTPException(status_code=400, detail="این محصول دیگر قابل خرید نیست")

    if item.variant_id is not None:
        variant_result = await db.execute(
            select(ProductVariant)
            .where(
                ProductVariant.id == item.variant_id,
                ProductVariant.product_id == product.id,
                ProductVariant.is_active == True,  # noqa: E712
            )
            .with_for_update()
        )
        variant = variant_result.scalar_one_or_none()
        if variant is None:
            raise HTTPException(status_code=400, detail="رنگ انتخاب‌شده دیگر قابل خرید نیست")
        available = variant.stock_quantity - variant.reserved_quantity
        item.variant_name_snapshot = variant.name
        item.variant_color_code_snapshot = variant.color_code
        item.variant_color_number_snapshot = variant.color_number
    else:
        active_variant = await db.execute(
            select(ProductVariant.id).where(
                ProductVariant.product_id == product.id,
                ProductVariant.is_active == True,  # noqa: E712
            ).limit(1)
        )
        if active_variant.scalar_one_or_none() is not None:
            raise HTTPException(status_code=400, detail="برای این محصول انتخاب رنگ الزامی است")
        available = product.stock_quantity - product.reserved_quantity

    if quantity > available:
        raise HTTPException(status_code=400, detail="موجودی قابل سفارش کافی نیست")

    item.quantity = quantity
    item.unit_price = product.final_price
    item.product = product
    await db.flush()
    await recalculate_cart_total(db, cart)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart


async def clear_cart_discount(db: AsyncSession, user_id: uuid.UUID) -> Order:
    """حذف کد تخفیف از سبد فعال."""
    await lock_cart_inventory_operations(db)
    cart = await get_or_create_cart(db, user_id)
    cart.discount_code_id = None
    await recalculate_cart_total(db, cart)
    await db.commit()
    await db.refresh(cart, attribute_names=["items"])
    return cart
