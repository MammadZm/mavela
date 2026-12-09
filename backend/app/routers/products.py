import uuid
import warnings
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.product import Product
from app.models.product_variant import ProductVariant
from app.schemas.product import ProductCreate, ProductUpdate, ProductRead, ProductPublicRead, StockUpdate
from app.schemas.product_variant import ProductVariantCreate, ProductVariantUpdate, ProductVariantRead, ProductVariantPublicRead
from app.deps import get_current_admin
from app.services.cart_service import lock_cart_inventory_operations

router = APIRouter(prefix="/products", tags=["products"])


@router.get("/", response_model=list[ProductPublicRead])
async def list_products(
    category_id: uuid.UUID | None = None,
    is_active: bool | None = None,
    search: str | None = Query(default=None, description="جست‌وجو در عنوان محصول"),
    db: AsyncSession = Depends(get_db),
):
    """لیست محصولات با فیلتر اختیاری بر اساس دسته‌بندی، وضعیت فعال‌بودن و جست‌وجوی عنوان."""
    query = select(Product).options(selectinload(Product.variants))
    if category_id:
        query = query.where(Product.category_id == category_id)
    if is_active is not None:
        query = query.where(Product.is_active == is_active)
    if search:
        query = query.where(Product.title.ilike(f"%{search}%"))
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/admin-list", response_model=list[ProductRead])
async def list_products_admin(
    category_id: uuid.UUID | None = None,
    is_active: bool | None = None,
    search: str | None = Query(default=None, description="جست‌وجو در عنوان محصول"),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    query = select(Product).options(selectinload(Product.variants))
    if category_id:
        query = query.where(Product.category_id == category_id)
    if is_active is not None:
        query = query.where(Product.is_active == is_active)
    if search:
        query = query.where(Product.title.ilike(f"%{search}%"))
    result = await db.execute(query)
    return result.scalars().all()


@router.get("/low-stock", response_model=list[ProductRead])
async def list_low_stock_products(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست محصولاتی که موجودی آن‌ها به آستانه هشدار نزدیک شده (ولی صفر نیست)."""
    result = await db.execute(select(Product).options(selectinload(Product.variants)))
    return [product for product in result.scalars().all() if product.is_low_stock and not product.is_out_of_stock]


@router.get("/out-of-stock", response_model=list[ProductRead])
async def list_out_of_stock_products(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست محصولاتی که موجودی آن‌ها صفر شده است."""
    result = await db.execute(select(Product).options(selectinload(Product.variants)))
    return [product for product in result.scalars().all() if product.is_out_of_stock]





MAX_IMAGE_SIZE = 5 * 1024 * 1024
MEDIA_DIR = Path("/app/media/products")
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_PIXELS = 25_000_000
MAX_IMAGE_DIMENSION = 1600
WEBP_QUALITY = 82

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS


@router.post("/{product_id}/image", response_model=ProductRead)
async def upload_product_image(
    product_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """آپلود تصویر محصول و تبدیل خودکار آن به WebP؛ فقط ادمین."""
    result = await db.execute(select(Product).where(Product.id == product_id))
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    raw = await file.read(MAX_IMAGE_SIZE + 1)
    if not raw:
        raise HTTPException(status_code=400, detail="فایل تصویر خالی است")
    if len(raw) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="حجم تصویر نباید بیشتر از ۵ مگابایت باشد",
        )

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)

            with Image.open(BytesIO(raw)) as probe:
                detected_format = probe.format
                probe.verify()

            if detected_format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail="فرمت مجاز تصویر فقط JPEG، PNG و WebP است",
                )

            with Image.open(BytesIO(raw)) as source_image:
                image = ImageOps.exif_transpose(source_image)
                image.load()

                if image.width * image.height > MAX_IMAGE_PIXELS:
                    raise HTTPException(
                        status_code=400,
                        detail="ابعاد تصویر بیش از حد مجاز است",
                    )

                has_alpha = (
                    "A" in image.getbands()
                    or "transparency" in image.info
                )
                image = image.convert("RGBA" if has_alpha else "RGB")

                image.thumbnail(
                    (MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION),
                    Image.Resampling.LANCZOS,
                )

                output = BytesIO()
                image.save(
                    output,
                    format="WEBP",
                    quality=WEBP_QUALITY,
                    method=6,
                )
                image_bytes = output.getvalue()

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="فایل ارسالی تصویر معتبر یا قابل پردازش نیست",
        )

    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.webp"
    destination = MEDIA_DIR / filename

    destination.write_bytes(image_bytes)
    old_image_url = product.image_url

    try:
        product.image_url = f"/media/products/{filename}"
        await db.commit()
        await db.refresh(product)
    except Exception:
        destination.unlink(missing_ok=True)
        await db.rollback()
        raise

    if old_image_url and old_image_url.startswith("/media/products/"):
        old_name = old_image_url.rsplit("/", 1)[-1]
        if old_name and old_name == Path(old_name).name:
            old_file = MEDIA_DIR / old_name
            if old_file != destination:
                old_file.unlink(missing_ok=True)

    return product




@router.get("/{product_id}/variants", response_model=list[ProductVariantPublicRead])
async def list_product_variants(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    """فقط رنگ‌های فعال محصول برای نمایش به مشتری."""
    result = await db.execute(
        select(Product).where(Product.id == product_id)
    )
    product = result.scalar_one_or_none()
    if product is None or not product.is_active:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    result = await db.execute(
        select(ProductVariant)
        .where(
            ProductVariant.product_id == product_id,
            ProductVariant.is_active.is_(True),
        )
        .order_by(ProductVariant.sort_order, ProductVariant.created_at)
    )
    return result.scalars().all()



@router.get(
    "/{product_id}/variants/all",
    response_model=list[ProductVariantRead],
)
async def list_product_variants_admin(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """فهرست تمام رنگ‌ها برای پنل مدیریت."""
    result = await db.execute(
        select(Product).where(Product.id == product_id)
    )
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    result = await db.execute(
        select(ProductVariant)
        .where(ProductVariant.product_id == product_id)
        .order_by(ProductVariant.sort_order, ProductVariant.created_at)
    )
    return result.scalars().all()


@router.post(
    "/{product_id}/variants",
    response_model=ProductVariantRead,
    status_code=201,
)
async def create_product_variant(
    product_id: uuid.UUID,
    payload: ProductVariantCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await lock_cart_inventory_operations(db)
    result = await db.execute(
        select(Product).where(Product.id == product_id).with_for_update()
    )
    if result.scalar_one_or_none() is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    variant = ProductVariant(
        product_id=product_id,
        **payload.model_dump(),
    )
    db.add(variant)
    await db.commit()
    await db.refresh(variant)
    return variant


@router.put(
    "/{product_id}/variants/{variant_id}",
    response_model=ProductVariantRead,
)
async def update_product_variant(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    payload: ProductVariantUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await lock_cart_inventory_operations(db)
    result = await db.execute(
        select(ProductVariant).where(
            ProductVariant.id == variant_id,
            ProductVariant.product_id == product_id,
        ).with_for_update()
    )
    variant = result.scalar_one_or_none()
    if variant is None:
        raise HTTPException(status_code=404, detail="رنگ محصول یافت نشد")

    changes = payload.model_dump(exclude_unset=True)
    next_stock = changes.get("stock_quantity", variant.stock_quantity)
    if next_stock is not None and next_stock < variant.reserved_quantity:
        raise HTTPException(
            status_code=400,
            detail="موجودی نمی‌تواند کمتر از تعداد رزروشده باشد",
        )
    for field, value in changes.items():
        if field in {"stock_quantity", "low_stock_threshold"} and value is None:
            continue
        setattr(variant, field, value)

    await db.commit()
    await db.refresh(variant)
    return variant


@router.delete(
    "/{product_id}/variants/{variant_id}",
    status_code=204,
)
async def delete_product_variant(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    from sqlalchemy.orm import selectinload
    from app.models.order import Order
    from app.models.order_item import OrderItem
    from app.models.purchase_invoice import PurchaseInvoice, PurchaseInvoiceItem
    from app.models.purchase_list import PurchaseList
    from app.core.enums import OrderStatus, PurchaseListStatus
    from app.services.cart_service import (
        lock_cart_inventory_operations,
        recalculate_cart_total,
    )

    # قفل مشترک با افزودن به سبد، حذف قلم و Checkout
    await lock_cart_inventory_operations(db)

    # ترتیب قفل: محصول، سپس رنگ؛ مشابه ترتیب Checkout
    product_result = await db.execute(
        select(Product)
        .where(Product.id == product_id)
        .with_for_update()
    )
    product = product_result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    variant_result = await db.execute(
        select(ProductVariant)
        .where(
            ProductVariant.id == variant_id,
            ProductVariant.product_id == product_id,
        )
        .with_for_update()
    )
    variant = variant_result.scalar_one_or_none()
    if variant is None:
        raise HTTPException(status_code=404, detail="رنگ محصول یافت نشد")

    if variant.reserved_quantity > 0:
        raise HTTPException(
            status_code=409,
            detail="این رنگ در سفارش پرداخت‌نشده رزرو شده است و فعلاً قابل حذف نیست",
        )

    pending_invoice_result = await db.execute(
        select(PurchaseInvoiceItem.id)
        .join(PurchaseInvoice, PurchaseInvoice.id == PurchaseInvoiceItem.invoice_id)
        .where(
            PurchaseInvoiceItem.variant_id == variant.id,
            PurchaseInvoice.status == "draft",
        )
        .limit(1)
    )
    if pending_invoice_result.first():
        raise HTTPException(status_code=409, detail="این رنگ در فاکتور خرید دریافت‌نشده ثبت شده است؛ ابتدا فاکتور را تعیین تکلیف کنید")

    pending_list_result = await db.execute(
        select(PurchaseList.id).where(
            PurchaseList.variant_id == variant.id,
            PurchaseList.status.in_([PurchaseListStatus.DRAFT, PurchaseListStatus.ORDERED]),
        ).limit(1)
    )
    if pending_list_result.first():
        raise HTTPException(status_code=409, detail="برای این رنگ سفارش خرید باز وجود دارد؛ ابتدا سفارش را تعیین تکلیف کنید")

    # فقط سبدهای فعال را اصلاح می‌کنیم؛ سفارش‌های ثبت‌شده و تاریخی باقی می‌مانند.
    cart_orders_result = await db.execute(
        select(Order)
        .options(selectinload(Order.items))
        .where(
            Order.id.in_(
                select(OrderItem.order_id).where(
                    OrderItem.variant_id == variant.id
                )
            ),
            Order.is_cart == True,  # noqa: E712
            Order.status == OrderStatus.PENDING,
        )
        .order_by(Order.id)
        .with_for_update()
    )

    for cart in cart_orders_result.scalars().all():
        for cart_item in list(cart.items):
            if cart_item.variant_id == variant.id:
                cart.items.remove(cart_item)

        await db.flush()
        await recalculate_cart_total(db, cart)

    # حذف رنگ؛ FKهای سوابق خرید و سفارش به NULL تبدیل می‌شوند
    # و Snapshot نام و مشخصات رنگ در سوابق باقی می‌ماند.
    await db.delete(variant)
    await db.commit()
    return None



@router.post(
    "/{product_id}/variants/{variant_id}/image",
    response_model=ProductVariantRead,
)
async def upload_product_variant_image(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """آپلود تصویر رنگ و تبدیل خودکار به WebP؛ فقط ادمین."""
    result = await db.execute(
        select(ProductVariant).where(
            ProductVariant.id == variant_id,
            ProductVariant.product_id == product_id,
        )
    )
    variant = result.scalar_one_or_none()
    if variant is None:
        raise HTTPException(status_code=404, detail="رنگ محصول یافت نشد")

    raw = await file.read(MAX_IMAGE_SIZE + 1)
    if not raw:
        raise HTTPException(status_code=400, detail="فایل تصویر خالی است")
    if len(raw) > MAX_IMAGE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="حجم تصویر نباید بیشتر از ۵ مگابایت باشد",
        )

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)

            with Image.open(BytesIO(raw)) as probe:
                detected_format = probe.format
                probe.verify()

            if detected_format not in ALLOWED_IMAGE_FORMATS:
                raise HTTPException(
                    status_code=400,
                    detail="فرمت مجاز تصویر فقط JPEG، PNG و WebP است",
                )

            with Image.open(BytesIO(raw)) as source_image:
                image = ImageOps.exif_transpose(source_image)
                image.load()

                if image.width * image.height > MAX_IMAGE_PIXELS:
                    raise HTTPException(
                        status_code=400,
                        detail="ابعاد تصویر بیش از حد مجاز است",
                    )

                has_alpha = (
                    "A" in image.getbands()
                    or "transparency" in image.info
                )
                image = image.convert("RGBA" if has_alpha else "RGB")
                image.thumbnail(
                    (MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION),
                    Image.Resampling.LANCZOS,
                )

                output = BytesIO()
                image.save(
                    output,
                    format="WEBP",
                    quality=WEBP_QUALITY,
                    method=6,
                )
                image_bytes = output.getvalue()

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="فایل ارسالی تصویر معتبر یا قابل پردازش نیست",
        )

    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.webp"
    destination = MEDIA_DIR / filename
    destination.write_bytes(image_bytes)

    old_image_url = variant.image_url

    try:
        variant.image_url = f"/media/products/{filename}"
        await db.commit()
        await db.refresh(variant)
    except Exception:
        destination.unlink(missing_ok=True)
        await db.rollback()
        raise

    if old_image_url and old_image_url.startswith("/media/products/"):
        old_name = old_image_url.rsplit("/", 1)[-1]
        if old_name and old_name == Path(old_name).name:
            old_file = MEDIA_DIR / old_name
            if old_file != destination:
                old_file.unlink(missing_ok=True)

    return variant

@router.get("/{product_id}", response_model=ProductPublicRead)
async def get_product(product_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """دریافت جزئیات عمومی محصول بدون افشای تعداد دقیق موجودی."""
    result = await db.execute(
        select(Product).options(selectinload(Product.variants)).where(Product.id == product_id)
    )
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")
    return product


@router.post("/", response_model=ProductRead, status_code=201)
async def create_product(
    payload: ProductCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ساخت محصول جدید (فقط ادمین)."""
    result = await db.execute(select(Product).where(Product.slug == payload.slug))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="این slug قبلاً استفاده شده است")

    product = Product(**payload.model_dump())
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return product


@router.put("/{product_id}", response_model=ProductRead)
async def update_product(
    product_id: uuid.UUID,
    payload: ProductUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """ویرایش محصول شامل قیمت، تخفیف، دسته‌بندی و وضعیت (فقط ادمین)."""
    await lock_cart_inventory_operations(db)
    result = await db.execute(select(Product).where(Product.id == product_id).with_for_update())
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    changes = payload.model_dump(exclude_unset=True)
    if "stock_quantity" in changes or "low_stock_threshold" in changes:
        variants_result = await db.execute(
            select(ProductVariant.id).where(ProductVariant.product_id == product.id)
        )
        if variants_result.first():
            raise HTTPException(status_code=400, detail="این محصول رنگ‌بندی دارد؛ موجودی باید از بخش موجودی هر رنگ تغییر کند")
    for field, value in changes.items():
        setattr(product, field, value)

    await db.commit()
    await db.refresh(product)
    return product


@router.patch("/{product_id}/stock", response_model=ProductRead)
async def update_stock(
    product_id: uuid.UUID,
    payload: StockUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """تنظیم مستقیم مقدار موجودی محصول (فقط ادمین)."""
    await lock_cart_inventory_operations(db)
    result = await db.execute(select(Product).where(Product.id == product_id).with_for_update())
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    variants_result = await db.execute(
        select(ProductVariant.id).where(ProductVariant.product_id == product.id)
    )
    if variants_result.first():
        raise HTTPException(status_code=400, detail="این محصول رنگ‌بندی دارد؛ موجودی باید از بخش موجودی هر رنگ تغییر کند")

    product.stock_quantity = payload.stock_quantity
    await db.commit()
    await db.refresh(product)
    return product


@router.delete("/{product_id}", status_code=204)
async def delete_product(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """حذف محصول (فقط ادمین)."""
    result = await db.execute(select(Product).where(Product.id == product_id))
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    await db.delete(product)
    await db.commit()
