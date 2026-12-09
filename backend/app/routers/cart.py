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
from app.schemas.cart import CartItemAdd, CartItemUpdate, CartRead, ApplyDiscountRequest, CheckoutRequest, OrderRead
from app.deps import get_current_user
from app.models.user import User
from app.models.order_item import OrderItem
from app.routers.auth import normalize_phone
from app.services.order_events import log_order_event
from app.services.order_payment import pick_card_destination, receipt_window
from app.services.shipping_service import (
    get_shipping_settings,
    package_for_cart,
    quote_options,
)
from app.services.cart_service import (
    get_or_create_cart,
    add_item_to_cart,
    apply_discount_to_cart,
    recalculate_cart_total,
    lock_cart_inventory_operations,
    update_cart_item_quantity,
    clear_cart_discount,
)

router = APIRouter(prefix="/cart", tags=["cart"])


@router.get("/", response_model=CartRead)
async def get_cart(db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)):
    """دریافت سبد خرید فعال کاربر جاری."""
    await lock_cart_inventory_operations(db)
    cart = await get_or_create_cart(db, current_user.id)
    await db.commit()
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.id == cart.id)
    )
    return result.scalar_one()


@router.post("/items", response_model=CartRead)
async def add_to_cart(
    payload: CartItemAdd,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """افزودن یک محصول به سبد خرید."""
    cart = await add_item_to_cart(
        db,
        current_user.id,
        payload.product_id,
        payload.quantity,
        variant_id=payload.variant_id,
    )
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.id == cart.id)
    )
    return result.scalar_one()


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
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.id == cart.id)
    )
    return result.scalar_one()


@router.put("/items/{item_id}", response_model=CartRead)
async def update_cart_item(
    item_id: uuid.UUID,
    payload: CartItemUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """تغییر تعداد یک قلم در سبد خرید."""
    cart = await update_cart_item_quantity(
        db, current_user.id, item_id, payload.quantity
    )
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.id == cart.id)
    )
    return result.scalar_one()


@router.delete("/discount", response_model=CartRead)
async def remove_cart_discount(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """حذف کد تخفیف اعمال‌شده از سبد."""
    cart = await clear_cart_discount(db, current_user.id)
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.id == cart.id)
    )
    return result.scalar_one()


@router.post("/apply-discount", response_model=CartRead)
async def apply_discount(
    payload: ApplyDiscountRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """اعمال کد تخفیف روی سبد خرید فعلی."""
    await lock_cart_inventory_operations(db)
    cart = await get_or_create_cart(db, current_user.id)
    cart = await apply_discount_to_cart(db, cart, payload.code)
    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items).selectinload(OrderItem.product))
        .where(Order.id == cart.id)
    )
    return result.scalar_one()


_PACKAGE_KEYS = ("length", "width", "height", "box_type_id", "weight_grams", "value_irr", "preset_id")


@router.post("/checkout", response_model=OrderRead)
async def checkout(
    payload: CheckoutRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    ثبت نهایی سفارش با آدرس، شهر مقصد و گزینه ارسال انتخاب‌شده.

    هزینه ارسال از کلاینت پذیرفته نمی‌شود: سرور دوباره از پستکس قیمت می‌گیرد و فقط اگر
    گزینه انتخاب‌شده هنوز معتبر بود سفارش را ثبت می‌کند. تماس با پستکس عمداً *قبل* از
    قفل سراسری موجودی انجام می‌شود تا کندی پستکس همه‌ی سبدها را متوقف نکند.
    """
    phone = normalize_phone(payload.recipient_phone)

    # ---- ۱) آماده‌سازی بدون قفل: کارت مقصد، بسته‌ی ارسال و قیمت‌گیری ----
    destination = await pick_card_destination(db)
    if destination is None:
        raise HTTPException(
            status_code=503,
            detail="پرداخت کارت‌به‌کارت هنوز پیکربندی نشده است؛ لطفاً بعداً تلاش کنید",
        )

    cfg = await get_shipping_settings(db)
    pre_result = await db.execute(
        select(Order)
        .options(selectinload(Order.items))
        .where(
            Order.user_id == current_user.id,
            Order.is_cart == True,  # noqa: E712
            Order.status == OrderStatus.PENDING,
        )
    )
    pre_cart = pre_result.scalar_one_or_none()
    if pre_cart is None or not pre_cart.items:
        raise HTTPException(status_code=400, detail="سبد خرید خالی است")

    quoted_package = await package_for_cart(db, pre_cart, cfg)
    await db.commit()  # تراکنش را پیش از تماس شبکه‌ای ببند

    options = await quote_options(cfg, payload.city_id, quoted_package)
    chosen = next((o for o in options if o["id"] == payload.shipping_option_id), None)
    if chosen is None:
        raise HTTPException(
            status_code=409,
            detail="گزینه ارسال انتخاب‌شده دیگر در دسترس نیست؛ لطفاً دوباره انتخاب کنید",
        )

    # ---- ۲) بخش قفل‌شده: بررسی موجودی، رزرو و ثبت ----
    await lock_cart_inventory_operations(db)

    result = await db.execute(
        select(Order)
        .options(selectinload(Order.items))
        .where(
            Order.user_id == current_user.id,
            Order.is_cart == True,  # noqa: E712
            Order.status == OrderStatus.PENDING,
        )
        .with_for_update()
        # اشیای ORM در مرحله‌ی ۱ بارگذاری شده‌اند؛ داده‌ی تازه‌ی پس از قفل لازم است
        .execution_options(populate_existing=True)
    )
    cart = result.scalar_one_or_none()
    if cart is None or not cart.items:
        raise HTTPException(status_code=400, detail="سبد خرید خالی است")

    # اگر سبد بین قیمت‌گیری و ثبت تغییر کرده، هزینه ارسال قدیمی است.
    locked_package = await package_for_cart(db, cart, cfg)
    if any(locked_package[k] != quoted_package[k] for k in _PACKAGE_KEYS):
        raise HTTPException(
            status_code=409,
            detail="محتوای سبد تغییر کرده است؛ هزینه ارسال را دوباره محاسبه کنید",
        )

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
        .execution_options(populate_existing=True)
    )
    products = {product.id: product for product in products_result.scalars().all()}

    variants = {}
    if variant_ids:
        variants_result = await db.execute(
            select(ProductVariant)
            .where(ProductVariant.id.in_(variant_ids))
            .order_by(ProductVariant.id)
            .with_for_update()
            .execution_options(populate_existing=True)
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
    cart.receipt_deadline_at = now + receipt_window()
    cart.receipt_warning_sent_at = None
    cart.receipt_submitted_at = None
    cart.last_admin_reminder_at = now

    cart.recipient_name = payload.recipient_name
    cart.recipient_phone = phone
    cart.shipping_province = payload.province
    cart.shipping_city = payload.city
    cart.shipping_city_id = payload.city_id
    cart.shipping_address = payload.address
    cart.shipping_postal_code = payload.postal_code

    cart.shipping_cost = chosen["price"]
    cart.shipping_courier_code = chosen["courier_code"]
    cart.shipping_service_type = chosen["service_type"]
    cart.shipping_service_name = chosen["name"]
    cart.shipping_eta = chosen.get("eta")
    cart.shipping_collection_type = cfg.collection_type
    cart.shipping_package = locked_package

    log_order_event(
        db, cart, action="created", actor_id=current_user.id, actor_role="customer",
        from_status=OrderStatus.PENDING.value, to_status=OrderStatus.AWAITING_PAYMENT.value,
    )

    if payload.save_to_profile:
        current_user.address = payload.address
        current_user.province = payload.province
        current_user.city = payload.city
        current_user.postal_code = payload.postal_code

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
