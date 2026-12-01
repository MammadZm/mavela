import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.product import Product
from app.schemas.product import ProductCreate, ProductUpdate, ProductRead, StockUpdate
from app.deps import get_current_admin

router = APIRouter(prefix="/products", tags=["products"])


@router.get("/", response_model=list[ProductRead])
async def list_products(
    category_id: uuid.UUID | None = None,
    is_active: bool | None = None,
    search: str | None = Query(default=None, description="جست‌وجو در عنوان محصول"),
    db: AsyncSession = Depends(get_db),
):
    """لیست محصولات با فیلتر اختیاری بر اساس دسته‌بندی، وضعیت فعال‌بودن و جست‌وجوی عنوان."""
    query = select(Product)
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
    result = await db.execute(
        select(Product).where(
            Product.stock_quantity > 0,
            Product.stock_quantity <= Product.low_stock_threshold,
        )
    )
    return result.scalars().all()


@router.get("/out-of-stock", response_model=list[ProductRead])
async def list_out_of_stock_products(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """لیست محصولاتی که موجودی آن‌ها صفر شده است."""
    result = await db.execute(select(Product).where(Product.stock_quantity <= 0))
    return result.scalars().all()


@router.get("/{product_id}", response_model=ProductRead)
async def get_product(product_id: uuid.UUID, db: AsyncSession = Depends(get_db)):
    """دریافت جزئیات یک محصول."""
    result = await db.execute(select(Product).where(Product.id == product_id))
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
    result = await db.execute(select(Product).where(Product.id == product_id))
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

    for field, value in payload.model_dump(exclude_unset=True).items():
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
    result = await db.execute(select(Product).where(Product.id == product_id))
    product = result.scalar_one_or_none()
    if product is None:
        raise HTTPException(status_code=404, detail="محصول یافت نشد")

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
