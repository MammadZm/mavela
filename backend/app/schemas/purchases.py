import uuid
from datetime import date, datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field



# -------------------------
# Supplier schemas
# -------------------------

class SupplierCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=500)
    notes: str | None = None


class SupplierUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=500)
    notes: str | None = None
    is_active: bool | None = None


class SupplierRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    phone: str | None
    email: str | None
    address: str | None
    notes: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


# -------------------------
# Purchase invoice schemas
# -------------------------

class PurchaseInvoiceItemCreate(BaseModel):
    product_id: uuid.UUID
    variant_id: uuid.UUID | None = None
    quantity: int = Field(gt=0)
    unit_cost: Decimal = Field(ge=Decimal("0"))
    discount_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0"),
    )


class PurchaseInvoiceCreate(BaseModel):
    supplier_id: uuid.UUID
    invoice_number: str | None = Field(default=None, max_length=100)
    invoice_date: date = Field(default_factory=date.today)
    items: list[PurchaseInvoiceItemCreate] = Field(min_length=1)
    discount_amount: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0"),
    )
    extra_cost: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0"),
    )
    notes: str | None = None


class PurchasePaymentCreate(BaseModel):
    amount: Decimal = Field(gt=Decimal("0"))
    payment_date: date = Field(default_factory=date.today)
    method: str = Field(default="cash", min_length=1, max_length=50)
    reference: str | None = Field(default=None, max_length=200)
    notes: str | None = None


# -------------------------
# Read schemas
# -------------------------

class PurchaseInvoiceItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    product_id: uuid.UUID
    variant_id: uuid.UUID | None = None
    variant_name_snapshot: str | None = None
    variant_color_code_snapshot: str | None = None
    variant_color_number_snapshot: str | None = None
    quantity: int
    unit_cost: Decimal
    discount_amount: Decimal
    line_total: Decimal


class PurchasePaymentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    amount: Decimal
    payment_date: date
    method: str
    reference: str | None
    notes: str | None
    created_at: datetime


class PurchaseInvoiceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    supplier_id: uuid.UUID
    invoice_number: str | None
    invoice_date: date
    status: str
    subtotal: Decimal
    discount_amount: Decimal
    extra_cost: Decimal
    total_amount: Decimal
    notes: str | None
    received_at: datetime | None
    created_at: datetime
    updated_at: datetime
    items: list[PurchaseInvoiceItemRead] = Field(default_factory=list)
    payments: list[PurchasePaymentRead] = Field(default_factory=list)


class PurchaseInvoiceReportRow(BaseModel):
    id: uuid.UUID
    invoice_number: str | None
    invoice_date: date
    supplier_id: uuid.UUID
    supplier_name: str
    status: str
    total_amount: Decimal
    paid_amount: Decimal
    remaining_amount: Decimal
