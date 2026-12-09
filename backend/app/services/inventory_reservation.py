from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.discount_code import DiscountCode
from app.models.order import Order
from app.models.order_item import OrderItem
from app.models.product import Product
from app.models.product_variant import ProductVariant


async def _lock_order_stock(
    db: AsyncSession,
    order: Order,
) -> tuple[list[OrderItem], dict[tuple[str, object], object]]:
    """
    قفل‌گذاری قطعی روی محصولات و تنوع‌های سفارش.
    ترتیب قفل‌ها با مسیر checkout یکسان است:
    ابتدا محصولات و سپس تنوع‌ها.
    """
    items_result = await db.execute(
        select(OrderItem)
        .where(OrderItem.order_id == order.id)
        .order_by(OrderItem.product_id, OrderItem.variant_id)
    )
    items = list(items_result.scalars().all())

    product_ids = sorted({item.product_id for item in items}, key=str)
    variant_ids = sorted(
        {item.variant_id for item in items if item.variant_id is not None},
        key=str,
    )

    products_result = await db.execute(
        select(Product)
        .where(Product.id.in_(product_ids))
        .order_by(Product.id)
        .with_for_update()
    )
    products = {
        product.id: product
        for product in products_result.scalars().all()
    }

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

    stock_objects = {}

    for item in items:
        if item.variant_id is not None:
            stock_object = variants.get(item.variant_id)
            if stock_object is None:
                raise RuntimeError(
                    f"Reserved variant {item.variant_id} is missing "
                    f"for order {order.id}"
                )

            if stock_object.product_id != item.product_id:
                raise RuntimeError(
                    f"Variant/product mismatch in order {order.id}"
                )

            stock_objects[("variant", item.variant_id)] = stock_object
        else:
            stock_object = products.get(item.product_id)
            if stock_object is None:
                raise RuntimeError(
                    f"Product {item.product_id} is missing "
                    f"for order {order.id}"
                )

            stock_objects[("product", item.product_id)] = stock_object

    return items, stock_objects


def _quantity_totals(
    items: list[OrderItem],
) -> dict[tuple[str, object], int]:
    totals: dict[tuple[str, object], int] = {}

    for item in items:
        if item.variant_id is not None:
            key = ("variant", item.variant_id)
        else:
            key = ("product", item.product_id)

        totals[key] = totals.get(key, 0) + item.quantity

    return totals


async def finalize_inventory(
    db: AsyncSession,
    order: Order,
) -> bool:
    """
    نهایی‌سازی رزرو پس از تأیید پرداخت.
    موجودی واقعی و رزروشده هر دو کاهش می‌یابند.
    اجرای دوباره، موجودی را دوباره کم نمی‌کند.
    """
    if order.inventory_status == "consumed":
        return False

    if order.inventory_status != "reserved":
        raise RuntimeError(
            f"Order {order.id} inventory is not reserved "
            f"(status={order.inventory_status})"
        )

    if order.inventory_finalized_at is not None:
        raise RuntimeError(
            f"Order {order.id} has finalized timestamp "
            "but inconsistent inventory status"
        )

    items, stock_objects = await _lock_order_stock(db, order)
    totals = _quantity_totals(items)

    for key, quantity in totals.items():
        stock_object = stock_objects[key]

        if stock_object.reserved_quantity < quantity:
            raise RuntimeError(
                f"Insufficient reserved stock for {key} "
                f"while finalizing order {order.id}"
            )

        if stock_object.stock_quantity < quantity:
            raise RuntimeError(
                f"Insufficient physical stock for {key} "
                f"while finalizing order {order.id}"
            )

    for key, quantity in totals.items():
        stock_object = stock_objects[key]
        stock_object.stock_quantity -= quantity
        stock_object.reserved_quantity -= quantity

    now = datetime.now(timezone.utc)
    order.inventory_status = "consumed"
    order.inventory_finalized_at = now
    order.inventory_released_at = None
    order.receipt_deadline_at = None

    await db.flush()
    return True


async def restore_discount_usage(db: AsyncSession, order: Order) -> None:
    """
    با لغو یا انقضای سفارش، یک بار استفاده‌ی کد تخفیف برمی‌گردد.
    فقط از مسیرهایی صدا زده می‌شود که یک‌بار برای هر سفارش اجرا می‌شوند
    (release_inventory و restock_inventory)، پس تکراری کم نمی‌شود.
    قفل کد تخفیف بعد از قفل محصولات است؛ مثل ترتیب مسیر checkout.
    """
    if order.discount_code_id is None:
        return

    result = await db.execute(
        select(DiscountCode)
        .where(DiscountCode.id == order.discount_code_id)
        .with_for_update()
    )
    discount = result.scalar_one_or_none()
    if discount is not None and discount.used_count > 0:
        discount.used_count -= 1


async def restock_inventory(
    db: AsyncSession,
    order: Order,
) -> bool:
    """
    لغو سفارش پرداخت‌شده توسط ادمین: موجودی واقعی به انبار برمی‌گردد
    (قبلاً با تأیید پرداخت از موجودی کم شده بود). یک‌بار اجرا می‌شود.
    """
    if order.inventory_status == "released":
        return False

    if order.inventory_status != "consumed":
        raise RuntimeError(
            f"Order {order.id} inventory is not consumed "
            f"(status={order.inventory_status})"
        )

    items, stock_objects = await _lock_order_stock(db, order)
    totals = _quantity_totals(items)

    for key, quantity in totals.items():
        stock_objects[key].stock_quantity += quantity

    order.inventory_status = "released"
    order.inventory_released_at = datetime.now(timezone.utc)
    order.receipt_deadline_at = None

    await restore_discount_usage(db, order)
    await db.flush()
    return True


async def release_inventory(
    db: AsyncSession,
    order: Order,
) -> bool:
    """
    آزادسازی رزرو پس از رد رسید یا انقضای سفارش.
    موجودی واقعی تغییر نمی‌کند.
    اجرای دوباره، رزرو را دوباره کم نمی‌کند.
    """
    if order.inventory_status == "released":
        return False

    if order.inventory_status == "consumed":
        raise RuntimeError(
            f"Cannot release finalized inventory for order {order.id}"
        )

    if order.inventory_status != "reserved":
        raise RuntimeError(
            f"Order {order.id} inventory is not reserved "
            f"(status={order.inventory_status})"
        )

    if order.inventory_released_at is not None:
        raise RuntimeError(
            f"Order {order.id} has released timestamp "
            "but inconsistent inventory status"
        )

    items, stock_objects = await _lock_order_stock(db, order)
    totals = _quantity_totals(items)

    for key, quantity in totals.items():
        stock_object = stock_objects[key]

        if stock_object.reserved_quantity < quantity:
            raise RuntimeError(
                f"Insufficient reserved stock for {key} "
                f"while releasing order {order.id}"
            )

    for key, quantity in totals.items():
        stock_objects[key].reserved_quantity -= quantity

    now = datetime.now(timezone.utc)
    order.inventory_status = "released"
    order.inventory_released_at = now
    order.receipt_deadline_at = None

    await restore_discount_usage(db, order)
    await db.flush()
    return True
