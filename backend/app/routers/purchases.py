from __future__ import annotations

import uuid
import jdatetime
from io import BytesIO
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment

from app.database import get_db
from app.deps import get_current_admin
from app.models.supplier import Supplier
from app.models.purchase_invoice import (
    PurchaseInvoice,
    PurchaseInvoiceItem,
    PurchasePayment,
)
from app.models.product import Product
from app.models.product_variant import ProductVariant
from app.schemas.purchases import (
    SupplierCreate,
    SupplierUpdate,
    SupplierRead,
    PurchaseInvoiceCreate,
    PurchaseInvoiceRead,
    PurchasePaymentCreate,
)

router = APIRouter(
    prefix="/admin/purchases",
    tags=["admin-purchases"],
)

CENT = Decimal("0.01")


def money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def jalali_date(value: date) -> str:
    return jdatetime.date.fromgregorian(date=value).strftime("%Y/%m/%d")


async def load_invoice(db: AsyncSession, invoice_id: uuid.UUID):
    result = await db.execute(
        select(PurchaseInvoice)
        .where(PurchaseInvoice.id == invoice_id)
        .options(
            selectinload(PurchaseInvoice.items),
            selectinload(PurchaseInvoice.payments),
        )
    )
    return result.scalar_one_or_none()


@router.get("/suppliers", response_model=list[SupplierRead])
async def list_suppliers(
    active_only: bool = False,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    query = select(Supplier).order_by(Supplier.name)

    if active_only:
        query = query.where(Supplier.is_active.is_(True))

    result = await db.execute(query)
    return result.scalars().all()


@router.post("/suppliers", response_model=SupplierRead, status_code=201)
async def create_supplier(
    payload: SupplierCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    supplier = Supplier(**payload.model_dump())
    db.add(supplier)
    await db.commit()
    await db.refresh(supplier)
    return supplier


@router.put("/suppliers/{supplier_id}", response_model=SupplierRead)
async def update_supplier(
    supplier_id: uuid.UUID,
    payload: SupplierUpdate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(Supplier).where(Supplier.id == supplier_id)
    )
    supplier = result.scalar_one_or_none()

    if supplier is None:
        raise HTTPException(status_code=404, detail="تأمین‌کننده پیدا نشد")

    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(supplier, field, value)

    await db.commit()
    await db.refresh(supplier)
    return supplier


@router.get("/invoices", response_model=list[PurchaseInvoiceRead])
async def list_invoices(
    supplier_id: uuid.UUID | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    query = (
        select(PurchaseInvoice)
        .options(
            selectinload(PurchaseInvoice.items),
            selectinload(PurchaseInvoice.payments),
        )
        .order_by(PurchaseInvoice.invoice_date.desc())
    )

    if supplier_id:
        query = query.where(PurchaseInvoice.supplier_id == supplier_id)

    if start_date:
        query = query.where(PurchaseInvoice.invoice_date >= start_date)

    if end_date:
        query = query.where(PurchaseInvoice.invoice_date <= end_date)

    if status:
        query = query.where(PurchaseInvoice.status == status)

    result = await db.execute(query)
    return result.scalars().all()


@router.post("/invoices", response_model=PurchaseInvoiceRead, status_code=201)
async def create_invoice(
    payload: PurchaseInvoiceCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    supplier_result = await db.execute(
        select(Supplier).where(Supplier.id == payload.supplier_id)
    )
    supplier = supplier_result.scalar_one_or_none()

    if supplier is None:
        raise HTTPException(status_code=404, detail="تأمین‌کننده پیدا نشد")

    if not supplier.is_active:
        raise HTTPException(
            status_code=400,
            detail="تأمین‌کننده غیرفعال است",
        )

    subtotal = Decimal("0.00")
    invoice_items = []

    for item in payload.items:
        product_result = await db.execute(
            select(Product).where(Product.id == item.product_id)
        )
        product = product_result.scalar_one_or_none()

        if product is None:
            raise HTTPException(
                status_code=404,
                detail=f"محصول با شناسه {item.product_id} پیدا نشد",
            )

        variant = None
        variants_result = await db.execute(
            select(ProductVariant).where(ProductVariant.product_id == product.id)
        )
        all_variants = variants_result.scalars().all()
        if all_variants and item.variant_id is None:
            raise HTTPException(status_code=400, detail=f"برای محصول «{product.title}» باید رنگ را انتخاب کنید")
        if item.variant_id is not None:
            variant_result = await db.execute(
                select(ProductVariant).where(
                    ProductVariant.id == item.variant_id,
                    ProductVariant.product_id == product.id,
                    ProductVariant.is_active.is_(True),
                )
            )
            variant = variant_result.scalar_one_or_none()
            if variant is None:
                raise HTTPException(status_code=400, detail=f"رنگ انتخاب‌شده برای محصول «{product.title}» معتبر نیست")

        gross = money(Decimal(item.quantity) * item.unit_cost)
        line_discount = money(item.discount_amount)

        if line_discount > gross:
            raise HTTPException(
                status_code=400,
                detail=f"تخفیف قلم {product.title} بیشتر از مبلغ آن است",
            )

        line_total = money(gross - line_discount)
        subtotal += line_total

        invoice_items.append(
            PurchaseInvoiceItem(
                product_id=product.id,
                variant_id=variant.id if variant else None,
                variant_name_snapshot=variant.name if variant else None,
                variant_color_code_snapshot=variant.color_code if variant else None,
                variant_color_number_snapshot=variant.color_number if variant else None,
                quantity=item.quantity,
                unit_cost=money(item.unit_cost),
                discount_amount=line_discount,
                line_total=line_total,
            )
        )

    subtotal = money(subtotal)
    invoice_discount = money(payload.discount_amount)
    extra_cost = money(payload.extra_cost)

    if invoice_discount > subtotal:
        raise HTTPException(
            status_code=400,
            detail="تخفیف فاکتور نمی‌تواند از مبلغ اقلام بیشتر باشد",
        )

    total = money(subtotal - invoice_discount + extra_cost)

    invoice = PurchaseInvoice(
        supplier_id=supplier.id,
        invoice_number=payload.invoice_number,
        invoice_date=payload.invoice_date,
        status="draft",
        subtotal=subtotal,
        discount_amount=invoice_discount,
        extra_cost=extra_cost,
        total_amount=total,
        notes=payload.notes,
        items=invoice_items,
    )

    db.add(invoice)
    await db.commit()

    saved_invoice = await load_invoice(db, invoice.id)
    return saved_invoice


@router.post(
    "/invoices/{invoice_id}/receive",
    response_model=PurchaseInvoiceRead,
)
async def receive_invoice(
    invoice_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(PurchaseInvoice)
        .where(PurchaseInvoice.id == invoice_id)
        .with_for_update()
    )
    invoice = result.scalar_one_or_none()

    if invoice is None:
        raise HTTPException(status_code=404, detail="فاکتور پیدا نشد")

    if invoice.status == "received":
        saved_invoice = await load_invoice(db, invoice.id)
        return saved_invoice

    if invoice.status == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="فاکتور لغوشده قابل دریافت نیست",
        )

    items_result = await db.execute(
        select(PurchaseInvoiceItem)
        .where(PurchaseInvoiceItem.invoice_id == invoice.id)
    )
    items = items_result.scalars().all()

    for item in items:
        product_result = await db.execute(
            select(Product)
            .where(Product.id == item.product_id)
            .with_for_update()
        )
        product = product_result.scalar_one_or_none()

        if product is None:
            raise HTTPException(
                status_code=404,
                detail="یکی از محصولات فاکتور دیگر وجود ندارد",
            )

        if item.variant_id is not None:
            variant_result = await db.execute(
                select(ProductVariant)
                .where(ProductVariant.id == item.variant_id, ProductVariant.product_id == product.id)
                .with_for_update()
            )
            variant = variant_result.scalar_one_or_none()
            if variant is None:
                raise HTTPException(status_code=409, detail="رنگ این قلم پس از ثبت فاکتور حذف شده است؛ دریافت فاکتور متوقف شد")
            variant.stock_quantity += item.quantity
        elif (
            item.variant_name_snapshot
            or item.variant_color_code_snapshot
            or item.variant_color_number_snapshot
        ):
            raise HTTPException(status_code=409, detail="رنگ ثبت‌شده در این فاکتور حذف شده است؛ موجودی به محصول دیگری منتقل نمی‌شود")
        else:
            variants_result = await db.execute(
                select(ProductVariant.id).where(ProductVariant.product_id == product.id)
            )
            if variants_result.first():
                raise HTTPException(status_code=409, detail="این محصول اکنون رنگ‌بندی دارد؛ فاکتور قدیمی بدون رنگ قابل دریافت نیست")
            product.stock_quantity += item.quantity

    invoice.status = "received"
    invoice.received_at = datetime.now(timezone.utc)

    await db.commit()

    saved_invoice = await load_invoice(db, invoice.id)
    return saved_invoice


@router.post(
    "/invoices/{invoice_id}/payments",
    response_model=PurchaseInvoiceRead,
    status_code=201,
)
async def add_invoice_payment(
    invoice_id: uuid.UUID,
    payload: PurchasePaymentCreate,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    result = await db.execute(
        select(PurchaseInvoice)
        .where(PurchaseInvoice.id == invoice_id)
        .with_for_update()
    )
    invoice = result.scalar_one_or_none()

    if invoice is None:
        raise HTTPException(status_code=404, detail="فاکتور پیدا نشد")

    if invoice.status == "cancelled":
        raise HTTPException(
            status_code=400,
            detail="برای فاکتور لغوشده نمی‌توان پرداخت ثبت کرد",
        )

    paid_result = await db.execute(
        select(func.coalesce(func.sum(PurchasePayment.amount), 0))
        .where(PurchasePayment.invoice_id == invoice.id)
    )
    paid_amount = money(Decimal(str(paid_result.scalar_one())))

    remaining = money(invoice.total_amount - paid_amount)
    payment_amount = money(payload.amount)

    if payment_amount > remaining:
        raise HTTPException(
            status_code=400,
            detail=f"مبلغ پرداخت از مانده فاکتور بیشتر است: {remaining}",
        )

    payment = PurchasePayment(
        invoice_id=invoice.id,
        amount=payment_amount,
        payment_date=payload.payment_date,
        method=payload.method,
        reference=payload.reference,
        notes=payload.notes,
    )

    db.add(payment)
    await db.commit()

    saved_invoice = await load_invoice(db, invoice.id)
    return saved_invoice


@router.get("/reports")
async def purchase_report(
    supplier_id: uuid.UUID | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    query = (
        select(PurchaseInvoice)
        .options(
            selectinload(PurchaseInvoice.supplier),
            selectinload(PurchaseInvoice.payments),
            selectinload(PurchaseInvoice.items).selectinload(
                PurchaseInvoiceItem.product
            ),
        )
        .order_by(PurchaseInvoice.invoice_date.desc())
    )

    if supplier_id:
        query = query.where(PurchaseInvoice.supplier_id == supplier_id)

    if start_date:
        query = query.where(PurchaseInvoice.invoice_date >= start_date)

    if end_date:
        query = query.where(PurchaseInvoice.invoice_date <= end_date)

    if status:
        query = query.where(PurchaseInvoice.status == status)

    result = await db.execute(query)
    invoices = result.scalars().all()

    invoice_rows = []
    supplier_totals = {}

    total_purchase = Decimal("0.00")
    total_paid = Decimal("0.00")
    total_remaining = Decimal("0.00")

    for invoice in invoices:
        paid = money(
            sum(
                (Decimal(str(payment.amount)) for payment in invoice.payments),
                Decimal("0.00"),
            )
        )
        remaining = money(max(invoice.total_amount - paid, Decimal("0.00")))

        invoice_rows.append({
            "id": str(invoice.id),
            "invoice_number": invoice.invoice_number,
            "invoice_date": invoice.invoice_date.isoformat(),
            "supplier_id": str(invoice.supplier_id),
            "supplier_name": invoice.supplier.name,
            "supplier_phone": invoice.supplier.phone,
            "supplier_email": invoice.supplier.email,
            "supplier_address": invoice.supplier.address,
            "status": invoice.status,
            "subtotal": str(invoice.subtotal),
            "discount_amount": str(invoice.discount_amount),
            "extra_cost": str(invoice.extra_cost),
            "total_amount": str(invoice.total_amount),
            "paid_amount": str(paid),
            "remaining_amount": str(remaining),
            "notes": invoice.notes,
            "items": [
                {
                    "product_id": str(item.product_id),
                    "product_title": item.product.title if item.product else "محصول حذف‌شده",
                    "variant_id": str(item.variant_id) if item.variant_id else None,
                    "variant_name_snapshot": item.variant_name_snapshot,
                    "variant_color_code_snapshot": item.variant_color_code_snapshot,
                    "variant_color_number_snapshot": item.variant_color_number_snapshot,
                    "quantity": item.quantity,
                    "unit_cost": str(item.unit_cost),
                    "discount_amount": str(item.discount_amount),
                    "line_total": str(item.line_total),
                }
                for item in invoice.items
            ],
            "payments": [
                {
                    "amount": str(payment.amount),
                    "payment_date": payment.payment_date.isoformat(),
                    "method": payment.method,
                    "reference": payment.reference,
                    "notes": payment.notes,
                }
                for payment in invoice.payments
            ],
        })

        key = str(invoice.supplier_id)

        if key not in supplier_totals:
            supplier_totals[key] = {
                "supplier_id": key,
                "supplier_name": invoice.supplier.name,
                "purchase_total": Decimal("0.00"),
                "paid_total": Decimal("0.00"),
                "remaining_total": Decimal("0.00"),
            }

        supplier_totals[key]["purchase_total"] += invoice.total_amount
        supplier_totals[key]["paid_total"] += paid
        supplier_totals[key]["remaining_total"] += remaining

        total_purchase += invoice.total_amount
        total_paid += paid
        total_remaining += remaining

    supplier_rows = []

    for item in supplier_totals.values():
        supplier_rows.append({
            "supplier_id": item["supplier_id"],
            "supplier_name": item["supplier_name"],
            "purchase_total": str(money(item["purchase_total"])),
            "paid_total": str(money(item["paid_total"])),
            "remaining_total": str(money(item["remaining_total"])),
        })

    return {
        "filters": {
            "supplier_id": str(supplier_id) if supplier_id else None,
            "start_date": start_date.isoformat() if start_date else None,
            "end_date": end_date.isoformat() if end_date else None,
            "status": status,
        },
        "summary": {
            "invoice_count": len(invoice_rows),
            "purchase_total": str(money(total_purchase)),
            "paid_total": str(money(total_paid)),
            "remaining_total": str(money(total_remaining)),
        },
        "suppliers": supplier_rows,
        "invoices": invoice_rows,
    }


@router.get("/reports/export.xlsx")
async def export_purchase_report_excel(
    supplier_id: uuid.UUID | None = None,
    start_date: date | None = None,
    end_date: date | None = None,
    status: str | None = None,
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="تاریخ شروع نباید بعد از تاریخ پایان باشد",
        )

    query = (
        select(PurchaseInvoice)
        .options(
            selectinload(PurchaseInvoice.supplier),
            selectinload(PurchaseInvoice.items).selectinload(
                PurchaseInvoiceItem.product
            ),
            selectinload(PurchaseInvoice.payments),
        )
        .order_by(PurchaseInvoice.invoice_date.desc())
    )

    if supplier_id:
        query = query.where(PurchaseInvoice.supplier_id == supplier_id)
    if start_date:
        query = query.where(PurchaseInvoice.invoice_date >= start_date)
    if end_date:
        query = query.where(PurchaseInvoice.invoice_date <= end_date)
    if status:
        query = query.where(PurchaseInvoice.status == status)

    result = await db.execute(query)
    invoices = result.scalars().all()

    wb = Workbook()
    summary = wb.active
    summary.title = "خلاصه تأمین‌کنندگان"
    summary.append([
        "تأمین‌کننده", "تلفن", "ایمیل",
        "جمع فاکتورها", "پرداخت‌شده", "مانده بدهی",
    ])

    invoice_sheet = wb.create_sheet("فاکتورها")
    invoice_sheet.append([
        "شماره فاکتور", "تاریخ", "تأمین‌کننده", "وضعیت",
        "جمع اقلام", "تخفیف", "هزینه اضافی",
        "مبلغ نهایی", "پرداخت‌شده", "مانده",
        "توضیحات",
    ])

    item_sheet = wb.create_sheet("اقلام فاکتورها")
    item_sheet.append([
        "شماره فاکتور", "تأمین‌کننده", "محصول", "رنگ",
        "تعداد", "قیمت واحد", "تخفیف قلم", "جمع قلم",
    ])

    payment_sheet = wb.create_sheet("پرداخت‌ها")
    payment_sheet.append([
        "شماره فاکتور", "تأمین‌کننده", "تاریخ پرداخت",
        "مبلغ", "روش پرداخت", "شماره پیگیری", "توضیحات",
    ])

    supplier_totals = {}
    status_labels = {
        "draft": "پیش‌نویس",
        "received": "دریافت‌شده",
        "cancelled": "لغوشده",
    }

    for invoice in invoices:
        supplier = invoice.supplier
        name = supplier.name if supplier else "تأمین‌کننده حذف‌شده"
        paid = sum(
            (Decimal(str(payment.amount)) for payment in invoice.payments),
            Decimal("0.00"),
        )
        remaining = max(invoice.total_amount - paid, Decimal("0.00"))
        key = str(invoice.supplier_id)

        if key not in supplier_totals:
            supplier_totals[key] = {
                "name": name,
                "phone": supplier.phone if supplier else None,
                "email": supplier.email if supplier else None,
                "total": Decimal("0.00"),
                "paid": Decimal("0.00"),
                "remaining": Decimal("0.00"),
            }

        supplier_totals[key]["total"] += invoice.total_amount
        supplier_totals[key]["paid"] += paid
        supplier_totals[key]["remaining"] += remaining

        invoice_sheet.append([
            invoice.invoice_number or "",
            jalali_date(invoice.invoice_date),
            name,
            status_labels.get(invoice.status, invoice.status),
            float(invoice.subtotal),
            float(invoice.discount_amount),
            float(invoice.extra_cost),
            float(invoice.total_amount),
            float(paid),
            float(remaining),
            invoice.notes or "",
        ])

        for item in invoice.items:
            item_sheet.append([
                invoice.invoice_number or "",
                name,
                item.product.title if item.product else "محصول حذف‌شده",
                item.variant_name_snapshot or item.variant_color_number_snapshot or "—",
                item.quantity,
                float(item.unit_cost),
                float(item.discount_amount),
                float(item.line_total),
            ])

        for payment in invoice.payments:
            payment_sheet.append([
                invoice.invoice_number or "",
                name,
                jalali_date(payment.payment_date),
                float(payment.amount),
                payment.method,
                payment.reference or "",
                payment.notes or "",
            ])

    for item in supplier_totals.values():
        summary.append([
            item["name"],
            item["phone"] or "",
            item["email"] or "",
            float(item["total"]),
            float(item["paid"]),
            float(item["remaining"]),
        ])

    # Format headers, widths and numeric columns.
    for sheet in wb.worksheets:
        sheet.freeze_panes = "A2"
        sheet.auto_filter.ref = sheet.dimensions

        for cell in sheet[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.alignment = Alignment(horizontal="center")

        for column in sheet.columns:
            letter = column[0].column_letter
            max_length = max(
                (len(str(cell.value or "")) for cell in column),
                default=10,
            )
            sheet.column_dimensions[letter].width = min(max(max_length + 3, 14), 34)

    output = BytesIO()
    wb.save(output)

    return Response(
        content=output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": 'attachment; filename="mavela-purchase-report.xlsx"'
        },
    )
