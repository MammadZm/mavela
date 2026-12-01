from datetime import date

from pydantic import BaseModel


class SalesReportRow(BaseModel):
    period: str  # مثلا "2025-12-01" یا "2025-12" یا "2025"
    orders_count: int
    total_sales: float
