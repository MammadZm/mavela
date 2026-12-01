from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.order import Order
from app.core.enums import OrderStatus
from app.schemas.report import SalesReportRow
from app.deps import get_current_admin

router = APIRouter(prefix="/reports/sales", tags=["reports"])

PAID_STATUSES = [OrderStatus.PAID, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED]


@router.get("/daily", response_model=list[SalesReportRow])
async def daily_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """داده خام فروش روزانه (بدون نمودار) برای بازه زمانی دلخواه (فقط ادمین)."""
    period_expr = func.to_char(Order.created_at, "YYYY-MM-DD")
    query = (
        select(period_expr.label("period"), func.count(Order.id), func.sum(Order.total_amount))
        .where(Order.status.in_(PAID_STATUSES))
        .group_by(period_expr)
        .order_by(period_expr)
    )
    if start_date:
        query = query.where(Order.created_at >= start_date)
    if end_date:
        query = query.where(Order.created_at <= end_date)

    result = await db.execute(query)
    return [
        SalesReportRow(period=row[0], orders_count=row[1], total_sales=float(row[2] or 0))
        for row in result.all()
    ]


@router.get("/monthly", response_model=list[SalesReportRow])
async def monthly_sales_report(
    year: int | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """داده خام فروش ماهانه (بدون نمودار)؛ در صورت تعیین year فقط همان سال برگردانده می‌شود (فقط ادمین)."""
    period_expr = func.to_char(Order.created_at, "YYYY-MM")
    query = (
        select(period_expr.label("period"), func.count(Order.id), func.sum(Order.total_amount))
        .where(Order.status.in_(PAID_STATUSES))
        .group_by(period_expr)
        .order_by(period_expr)
    )
    if year:
        query = query.where(func.extract("year", Order.created_at) == year)

    result = await db.execute(query)
    return [
        SalesReportRow(period=row[0], orders_count=row[1], total_sales=float(row[2] or 0))
        for row in result.all()
    ]


@router.get("/yearly", response_model=list[SalesReportRow])
async def yearly_sales_report(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """داده خام فروش سالانه (بدون نمودار) (فقط ادمین)."""
    period_expr = func.to_char(Order.created_at, "YYYY")
    query = (
        select(period_expr.label("period"), func.count(Order.id), func.sum(Order.total_amount))
        .where(Order.status.in_(PAID_STATUSES))
        .group_by(period_expr)
        .order_by(period_expr)
    )
    result = await db.execute(query)
    return [
        SalesReportRow(period=row[0], orders_count=row[1], total_sales=float(row[2] or 0))
        for row in result.all()
    ]
