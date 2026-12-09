import uuid
import warnings
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageOps

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.deps import get_current_admin
from app.models.product import Product
from app.models.product_variant import ProductVariant
from app.models.product_image import ProductImage
from app.models.product_variant_image import ProductVariantImage
from app.schemas.product_image import ProductImageRead, ImageOrderUpdate


router = APIRouter(prefix="/products", tags=["product-galleries"])

MAX_IMAGE_SIZE = 5 * 1024 * 1024
MEDIA_DIR = Path("/app/media/products")
ALLOWED_IMAGE_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_IMAGE_PIXELS = 25_000_000
MAX_IMAGE_DIMENSION = 1600
WEBP_QUALITY = 82

Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS


async def process_image(file: UploadFile) -> bytes:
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

            with Image.open(BytesIO(raw)) as source:
                image = ImageOps.exif_transpose(source)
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
                return output.getvalue()

    except HTTPException:
        raise
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="فایل ارسالی تصویر معتبر یا قابل پردازش نیست",
        )


def save_image_file(image_bytes: bytes) -> tuple[str, Path]:
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)

    filename = f"{uuid.uuid4().hex}.webp"
    destination = MEDIA_DIR / filename
    destination.write_bytes(image_bytes)

    return f"/media/products/{filename}", destination


async def delete_file_if_unreferenced(
    db: AsyncSession,
    image_url: str,
) -> None:
    prefix = "/media/products/"

    if not image_url.startswith(prefix):
        return

    filename = image_url[len(prefix):]

    if not filename or Path(filename).name != filename:
        return

    media_root = MEDIA_DIR.resolve()
    candidate = (MEDIA_DIR / filename).resolve()

    if candidate.parent != media_root:
        return

    checks = [
        select(Product.id).where(Product.image_url == image_url).limit(1),
        select(ProductVariant.id).where(
            ProductVariant.image_url == image_url
        ).limit(1),
        select(ProductImage.id).where(
            ProductImage.image_url == image_url
        ).limit(1),
        select(ProductVariantImage.id).where(
            ProductVariantImage.image_url == image_url
        ).limit(1),
    ]

    for query in checks:
        result = await db.execute(query)
        if result.scalar_one_or_none() is not None:
            return

    try:
        candidate.unlink(missing_ok=True)
    except OSError:
        pass


async def get_product_or_404(
    db: AsyncSession,
    product_id: uuid.UUID,
) -> Product:
    result = await db.execute(
        select(Product).where(Product.id == product_id)
    )
    product = result.scalar_one_or_none()

    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    return product


async def get_variant_or_404(
    db: AsyncSession,
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
) -> ProductVariant:
    result = await db.execute(
        select(ProductVariant).where(
            ProductVariant.id == variant_id,
            ProductVariant.product_id == product_id,
        )
    )
    variant = result.scalar_one_or_none()

    if variant is None:
        raise HTTPException(status_code=404, detail="رنگ محصول یافت نشد")

    return variant


# ---------------- GENERAL PRODUCT GALLERY ----------------

@router.get(
    "/{product_id}/images",
    response_model=list[ProductImageRead],
)
async def list_product_images(
    product_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    product = await get_product_or_404(db, product_id)
    if not product.is_active:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    result = await db.execute(
        select(ProductImage)
        .where(ProductImage.product_id == product_id)
        .order_by(ProductImage.sort_order, ProductImage.created_at)
    )
    return result.scalars().all()


@router.post(
    "/{product_id}/images",
    response_model=ProductImageRead,
    status_code=201,
)
async def add_product_image(
    product_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await get_product_or_404(db, product_id)

    image_bytes = await process_image(file)
    image_url, destination = save_image_file(image_bytes)

    try:
        result = await db.execute(
            select(func.coalesce(func.max(ProductImage.sort_order), -1))
            .where(ProductImage.product_id == product_id)
        )
        next_order = result.scalar_one() + 1

        image = ProductImage(
            product_id=product_id,
            image_url=image_url,
            sort_order=next_order,
        )
        db.add(image)
        await db.commit()
        await db.refresh(image)
        return image

    except Exception:
        await db.rollback()
        destination.unlink(missing_ok=True)
        raise


@router.put(
    "/{product_id}/images/order",
    response_model=list[ProductImageRead],
)
async def reorder_product_images(
    product_id: uuid.UUID,
    payload: ImageOrderUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await get_product_or_404(db, product_id)

    if len(set(payload.image_ids)) != len(payload.image_ids):
        raise HTTPException(status_code=400, detail="شناسه تکراری است")

    result = await db.execute(
        select(ProductImage).where(
            ProductImage.product_id == product_id
        )
    )
    images = result.scalars().all()
    by_id = {image.id: image for image in images}

    if set(by_id) != set(payload.image_ids):
        raise HTTPException(
            status_code=400,
            detail="فهرست تصاویر با تصاویر ثبت‌شده مطابقت ندارد",
        )

    for index, image_id in enumerate(payload.image_ids):
        by_id[image_id].sort_order = index

    await db.commit()

    result = await db.execute(
        select(ProductImage)
        .where(ProductImage.product_id == product_id)
        .order_by(ProductImage.sort_order, ProductImage.created_at)
    )
    return result.scalars().all()


@router.delete(
    "/{product_id}/images/{image_id}",
    status_code=204,
)
async def delete_product_image(
    product_id: uuid.UUID,
    image_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(ProductImage).where(
            ProductImage.id == image_id,
            ProductImage.product_id == product_id,
        )
    )
    image = result.scalar_one_or_none()

    if image is None:
        raise HTTPException(status_code=404, detail="تصویر یافت نشد")

    image_url = image.image_url
    await db.delete(image)
    await db.commit()

    await delete_file_if_unreferenced(db, image_url)
    return None


# ---------------- VARIANT GALLERY ----------------

@router.get(
    "/{product_id}/variants/{variant_id}/images",
    response_model=list[ProductImageRead],
)
async def list_variant_images(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
):
    product = await get_product_or_404(db, product_id)
    if not product.is_active:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    variant = await get_variant_or_404(db, product_id, variant_id)
    if not variant.is_active:
        raise HTTPException(status_code=404, detail="رنگ محصول یافت نشد")

    result = await db.execute(
        select(ProductVariantImage)
        .where(ProductVariantImage.variant_id == variant_id)
        .order_by(
            ProductVariantImage.sort_order,
            ProductVariantImage.created_at,
        )
    )
    return result.scalars().all()


@router.post(
    "/{product_id}/variants/{variant_id}/images",
    response_model=ProductImageRead,
    status_code=201,
)
async def add_variant_image(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await get_product_or_404(db, product_id)
    await get_variant_or_404(db, product_id, variant_id)

    image_bytes = await process_image(file)
    image_url, destination = save_image_file(image_bytes)

    try:
        result = await db.execute(
            select(
                func.coalesce(func.max(ProductVariantImage.sort_order), -1)
            ).where(ProductVariantImage.variant_id == variant_id)
        )
        next_order = result.scalar_one() + 1

        image = ProductVariantImage(
            variant_id=variant_id,
            image_url=image_url,
            sort_order=next_order,
        )
        db.add(image)
        await db.commit()
        await db.refresh(image)
        return image

    except Exception:
        await db.rollback()
        destination.unlink(missing_ok=True)
        raise


@router.put(
    "/{product_id}/variants/{variant_id}/images/order",
    response_model=list[ProductImageRead],
)
async def reorder_variant_images(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    payload: ImageOrderUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await get_product_or_404(db, product_id)
    await get_variant_or_404(db, product_id, variant_id)

    if len(set(payload.image_ids)) != len(payload.image_ids):
        raise HTTPException(status_code=400, detail="شناسه تکراری است")

    result = await db.execute(
        select(ProductVariantImage).where(
            ProductVariantImage.variant_id == variant_id
        )
    )
    images = result.scalars().all()
    by_id = {image.id: image for image in images}

    if set(by_id) != set(payload.image_ids):
        raise HTTPException(
            status_code=400,
            detail="فهرست تصاویر با تصاویر ثبت‌شده مطابقت ندارد",
        )

    for index, image_id in enumerate(payload.image_ids):
        by_id[image_id].sort_order = index

    await db.commit()

    result = await db.execute(
        select(ProductVariantImage)
        .where(ProductVariantImage.variant_id == variant_id)
        .order_by(
            ProductVariantImage.sort_order,
            ProductVariantImage.created_at,
        )
    )
    return result.scalars().all()


@router.delete(
    "/{product_id}/variants/{variant_id}/images/{image_id}",
    status_code=204,
)
async def delete_variant_image(
    product_id: uuid.UUID,
    variant_id: uuid.UUID,
    image_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    await get_product_or_404(db, product_id)
    await get_variant_or_404(db, product_id, variant_id)

    result = await db.execute(
        select(ProductVariantImage).where(
            ProductVariantImage.id == image_id,
            ProductVariantImage.variant_id == variant_id,
        )
    )
    image = result.scalar_one_or_none()

    if image is None:
        raise HTTPException(status_code=404, detail="تصویر یافت نشد")

    image_url = image.image_url
    await db.delete(image)
    await db.commit()

    await delete_file_if_unreferenced(db, image_url)
    return None
