"""initial schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-01
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None

# برچسب‌ها نام اعضای enum در پایتون هستند (رفتار پیش‌فرض SQLAlchemy)، نه مقدارها
user_role = postgresql.ENUM("ADMIN", "CUSTOMER", name="user_role", create_type=False)
order_status = postgresql.ENUM(
    "PENDING", "AWAITING_PAYMENT", "PAID", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED",
    name="order_status", create_type=False,
)
payment_status = postgresql.ENUM(
    "PENDING_REVIEW", "APPROVED", "REJECTED", name="payment_status", create_type=False
)
notification_type = postgresql.ENUM(
    "ORDER_UPDATE", "PAYMENT_UPDATE", "SYSTEM", name="notification_type", create_type=False
)
discount_type = postgresql.ENUM("PERCENT", "FIXED", name="discount_type", create_type=False)
purchase_list_status = postgresql.ENUM(
    "DRAFT", "ORDERED", "RECEIVED", "CANCELLED", name="purchase_list_status", create_type=False
)

ALL_ENUMS = [
    user_role, order_status, payment_status,
    notification_type, discount_type, purchase_list_status,
]


def _id():
    return sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False)


def _created_at():
    return sa.Column(
        "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def _updated_at():
    return sa.Column(
        "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
    )


def _fk(name, target, nullable):
    return sa.Column(name, postgresql.UUID(as_uuid=True), sa.ForeignKey(target), nullable=nullable)


def upgrade() -> None:
    bind = op.get_bind()
    for e in ALL_ENUMS:
        e.create(bind, checkfirst=True)

    op.create_table(
        "users",
        _id(),
        sa.Column("full_name", sa.String(150), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("phone_number", sa.String(20), nullable=True),
        sa.Column("address", sa.String(500), nullable=True),
        sa.Column("hashed_password", sa.String(255), nullable=False),
        sa.Column("role", user_role, nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        _created_at(),
        _updated_at(),
        sa.UniqueConstraint("phone_number"),
    )
    op.create_index(op.f("ix_users_email"), "users", ["email"], unique=True)

    op.create_table(
        "categories",
        _id(),
        sa.Column("name", sa.String(150), nullable=False),
        sa.Column("slug", sa.String(170), nullable=False),
        _fk("parent_id", "categories.id", True),
        _created_at(),
    )
    op.create_index(op.f("ix_categories_slug"), "categories", ["slug"], unique=True)

    op.create_table(
        "products",
        _id(),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("slug", sa.String(275), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("price", sa.Numeric(12, 2), nullable=False),
        sa.Column("discount_percent", sa.Numeric(5, 2), nullable=True),
        sa.Column("discount_price", sa.Numeric(12, 2), nullable=True),
        sa.Column("stock_quantity", sa.Integer(), nullable=False),
        sa.Column("low_stock_threshold", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        _fk("category_id", "categories.id", True),
        _created_at(),
        _updated_at(),
    )
    op.create_index(op.f("ix_products_slug"), "products", ["slug"], unique=True)

    op.create_table(
        "discount_codes",
        _id(),
        sa.Column("code", sa.String(50), nullable=False),
        sa.Column("discount_type", discount_type, nullable=False),
        sa.Column("percent_off", sa.Numeric(5, 2), nullable=True),
        sa.Column("amount_off", sa.Numeric(12, 2), nullable=True),
        sa.Column("min_purchase_amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("max_uses", sa.Integer(), nullable=True),
        sa.Column("used_count", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        _created_at(),
    )
    op.create_index(op.f("ix_discount_codes_code"), "discount_codes", ["code"], unique=True)

    op.create_table(
        "orders",
        _id(),
        _fk("user_id", "users.id", False),
        sa.Column("status", order_status, nullable=False),
        sa.Column("is_cart", sa.Boolean(), nullable=False),
        sa.Column("total_amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("discount_amount", sa.Numeric(12, 2), nullable=False),
        _fk("discount_code_id", "discount_codes.id", True),
        sa.Column("shipping_address", sa.String(500), nullable=True),
        sa.Column("recipient_name", sa.String(150), nullable=True),
        sa.Column("recipient_phone", sa.String(20), nullable=True),
        _created_at(),
        _updated_at(),
    )

    op.create_table(
        "order_items",
        _id(),
        _fk("order_id", "orders.id", False),
        _fk("product_id", "products.id", False),
        sa.Column("quantity", sa.Integer(), nullable=False),
        sa.Column("unit_price", sa.Numeric(12, 2), nullable=False),
    )

    op.create_table(
        "purchase_lists",
        _id(),
        _fk("product_id", "products.id", False),
        sa.Column("requested_quantity", sa.Integer(), nullable=False),
        sa.Column("supplier_name", sa.String(200), nullable=True),
        sa.Column("supplier_contact", sa.String(200), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("status", purchase_list_status, nullable=False),
        _fk("created_by_admin_id", "users.id", False),
        _created_at(),
        _updated_at(),
    )

    op.create_table(
        "card_payments",
        _id(),
        _fk("order_id", "orders.id", False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("destination_card_number", sa.String(20), nullable=True),
        sa.Column("source_card_last4", sa.String(4), nullable=True),
        sa.Column("tracking_code", sa.String(100), nullable=True),
        sa.Column("receipt_image_url", sa.String(500), nullable=True),
        sa.Column("status", payment_status, nullable=False),
        _fk("reviewed_by_admin_id", "users.id", True),
        _created_at(),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "card_payment_destinations",
        _id(),
        sa.Column("card_number", sa.String(20), nullable=False),
        sa.Column("owner_name", sa.String(150), nullable=False),
        sa.Column("bank_name", sa.String(100), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        _created_at(),
    )

    op.create_table(
        "online_payments",
        _id(),
        _fk("order_id", "orders.id", False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("gateway_name", sa.String(50), nullable=False),
        sa.Column("authority", sa.String(200), nullable=True),
        sa.Column("ref_id", sa.String(200), nullable=True),
        sa.Column("is_paid", sa.Boolean(), nullable=False),
        _created_at(),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "notifications",
        _id(),
        _fk("user_id", "users.id", False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("notif_type", notification_type, nullable=False),
        sa.Column("is_read", sa.Boolean(), nullable=False),
        _created_at(),
    )

    op.create_table(
        "payment_gateway_settings",
        _id(),
        sa.Column("gateway_name", sa.String(50), nullable=False),
        sa.Column("merchant_id", sa.String(200), nullable=True),
        sa.Column("callback_url", sa.String(500), nullable=True),
        sa.Column("is_sandbox", sa.Boolean(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        _updated_at(),
    )


def downgrade() -> None:
    op.drop_table("payment_gateway_settings")
    op.drop_table("notifications")
    op.drop_table("online_payments")
    op.drop_table("card_payment_destinations")
    op.drop_table("card_payments")
    op.drop_table("purchase_lists")
    op.drop_table("order_items")
    op.drop_table("orders")
    op.drop_index(op.f("ix_discount_codes_code"), table_name="discount_codes")
    op.drop_table("discount_codes")
    op.drop_index(op.f("ix_products_slug"), table_name="products")
    op.drop_table("products")
    op.drop_index(op.f("ix_categories_slug"), table_name="categories")
    op.drop_table("categories")
    op.drop_index(op.f("ix_users_email"), table_name="users")
    op.drop_table("users")

    bind = op.get_bind()
    for e in reversed(ALL_ENUMS):
        e.drop(bind, checkfirst=True)
