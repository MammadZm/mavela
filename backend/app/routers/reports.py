from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

import jdatetime
from fastapi import APIRouter, Depends, Query
from sqlalchemy import Date, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.order import Order
from app.core.enums import OrderStatus
from app.schemas.report import SalesReportRow
from app.deps import get_current_admin

router = APIRouter(prefix="/reports/sales", tags=["reports"])

PAID_STATUSES = [
    OrderStatus.PAID,
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPED,
    OrderStatus.DELIVERED,
]

TEHRAN = ZoneInfo("Asia/Tehran")


def jalali_date(gregorian_date: date) -> jdatetime.date:
    return jdatetime.date.fromgregorian(date=gregorian_date)


def tehran_midnight_utc(gregorian_date: date) -> datetime:
    local_datetime = datetime.combine(
        gregorian_date,
        time.min,
        tzinfo=TEHRAN,
    )
    return local_datetime.astimezone(timezone.utc)


async def daily_gregorian_rows(
    db: AsyncSession,
    start_date: date | None = None,
    end_exclusive: date | None = None,
):
    # Convert the order timestamp to Tehran local time before grouping.
    local_day = cast(
        func.timezone("Asia/Tehran", Order.created_at),
        Date,
    )

    query = (
        select(
            local_day.label("local_day"),
            func.count(Order.id).label("orders_count"),
            func.sum(Order.total_amount).label("total_sales"),
        )
        .where(Order.status.in_(PAID_STATUSES))
        .group_by(local_day)
        .order_by(local_day)
    )

    if start_date is not None:
        query = query.where(
            Order.created_at >= tehran_midnight_utc(start_date)
        )

    if end_exclusive is not None:
        query = query.where(
            Order.created_at < tehran_midnight_utc(end_exclusive)
        )

    result = await db.execute(query)
    return result.all()


def make_row(period: str, orders_count: int, total_sales) -> SalesReportRow:
    return SalesReportRow(
        period=period,
        orders_count=int(orders_count or 0),
        total_sales=float(total_sales or 0),
    )


@router.get("/daily", response_model=list[SalesReportRow])
async def daily_sales_report(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """گزارش روزانه با تاریخ شمسی و روز کامل در منطقه زمانی تهران."""

    end_exclusive = (
        date.fromordinal(end_date.toordinal() + 1)
        if end_date is not None
        else None
    )

    rows = await daily_gregorian_rows(
        db,
        start_date=start_date,
        end_exclusive=end_exclusive,
    )

    return [
        make_row(
            jalali_date(row.local_day).strftime("%Y-%m-%d"),
            row.orders_count,
            row.total_sales,
        )
        for row in rows
    ]


@router.get("/monthly", response_model=list[SalesReportRow])
async def monthly_sales_report(
    year: int | None = Query(default=None, ge=1200, le=1600),
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """گزارش ماهانه بر اساس ماه‌های تقویم شمسی."""

    start_date = None
    end_exclusive = None

    if year is not None:
        start_date = jdatetime.date(year, 1, 1).togregorian()
        end_exclusive = jdatetime.date(year + 1, 1, 1).togregorian()

    rows = await daily_gregorian_rows(
        db,
        start_date=start_date,
        end_exclusive=end_exclusive,
    )

    totals: dict[str, dict[str, float | int]] = {}

    for row in rows:
        jalali = jalali_date(row.local_day)
        period = jalali.strftime("%Y-%m")

        bucket = totals.setdefault(
            period,
            {"orders_count": 0, "total_sales": 0.0},
        )
        bucket["orders_count"] += int(row.orders_count or 0)
        bucket["total_sales"] += float(row.total_sales or 0)

    return [
        make_row(period, values["orders_count"], values["total_sales"])
        for period, values in sorted(totals.items())
    ]


@router.get("/yearly", response_model=list[SalesReportRow])
async def yearly_sales_report(
    db: AsyncSession = Depends(get_db),
    _: object = Depends(get_current_admin),
):
    """گزارش سالانه بر اساس سال شمسی."""

    rows = await daily_gregorian_rows(db)
    totals: dict[str, dict[str, float | int]] = {}

    for row in rows:
        jalali = jalali_date(row.local_day)
        period = str(jalali.year)

        bucket = totals.setdefault(
            period,
            {"orders_count": 0, "total_sales": 0.0},
        )
        bucket["orders_count"] += int(row.orders_count or 0)
        bucket["total_sales"] += float(row.total_sales or 0)

    return [
        make_row(period, values["orders_count"], values["total_sales"])
        for period, values in sorted(totals.items())
    ]
