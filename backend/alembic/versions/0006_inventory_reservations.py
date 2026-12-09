"""add variant inventory and order reservation lifecycle

Revision ID: 0006_inventory_reservations
Revises: 0005_product_galleries
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "0006_inventory_reservations"
down_revision = "0005_product_galleries"
branch_labels = None
depends_on = None


def upgrade():
    # Product-level reservations for products without variants.
    op.add_column(
        "products",
        sa.Column(
            "reserved_quantity",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.create_check_constraint(
        "ck_products_reserved_nonnegative",
        "products",
        "reserved_quantity >= 0",
    )
    op.create_check_constraint(
        "ck_products_reserved_lte_stock",
        "products",
        "reserved_quantity <= stock_quantity",
    )

    # Independent inventory for every color variant.
    op.add_column(
        "product_variants",
        sa.Column(
            "stock_quantity",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.add_column(
        "product_variants",
        sa.Column(
            "reserved_quantity",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.add_column(
        "product_variants",
        sa.Column(
            "low_stock_threshold",
            sa.Integer(),
            nullable=False,
            server_default="5",
        ),
    )

    op.create_check_constraint(
        "ck_product_variants_stock_nonnegative",
        "product_variants",
        "stock_quantity >= 0",
    )
    op.create_check_constraint(
        "ck_product_variants_reserved_nonnegative",
        "product_variants",
        "reserved_quantity >= 0",
    )
    op.create_check_constraint(
        "ck_product_variants_reserved_lte_stock",
        "product_variants",
        "reserved_quantity <= stock_quantity",
    )

    # Order-level reservation and receipt deadline lifecycle.
    op.add_column(
        "orders",
        sa.Column(
            "inventory_status",
            sa.String(length=20),
            nullable=False,
            server_default="none",
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "receipt_deadline_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "receipt_warning_sent_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "receipt_submitted_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "last_admin_reminder_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "inventory_reserved_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "inventory_finalized_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "orders",
        sa.Column(
            "inventory_released_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )

    op.create_check_constraint(
        "ck_orders_inventory_status",
        "orders",
        "inventory_status IN ('none', 'reserved', 'consumed', 'released')",
    )
    op.create_index(
        "ix_orders_receipt_deadline_at",
        "orders",
        ["receipt_deadline_at"],
    )
    op.create_index(
        "ix_orders_last_admin_reminder_at",
        "orders",
        ["last_admin_reminder_at"],
    )

    # Preserve the selected variant details in historical order items.
    op.add_column(
        "order_items",
        sa.Column(
            "variant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("product_variants.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "order_items",
        sa.Column("variant_name_snapshot", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "order_items",
        sa.Column("variant_color_code_snapshot", sa.String(length=7), nullable=True),
    )
    op.add_column(
        "order_items",
        sa.Column("variant_color_number_snapshot", sa.String(length=50), nullable=True),
    )
    op.create_index(
        "ix_order_items_variant_id",
        "order_items",
        ["variant_id"],
    )

    # Preserve variant details in supplier invoice history.
    op.add_column(
        "purchase_invoice_items",
        sa.Column(
            "variant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("product_variants.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "purchase_invoice_items",
        sa.Column("variant_name_snapshot", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "purchase_invoice_items",
        sa.Column("variant_color_code_snapshot", sa.String(length=7), nullable=True),
    )
    op.add_column(
        "purchase_invoice_items",
        sa.Column("variant_color_number_snapshot", sa.String(length=50), nullable=True),
    )
    op.create_index(
        "ix_purchase_invoice_items_variant_id",
        "purchase_invoice_items",
        ["variant_id"],
    )

    # Preserve variant details in purchase-list history.
    op.add_column(
        "purchase_lists",
        sa.Column(
            "variant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("product_variants.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "purchase_lists",
        sa.Column("variant_name_snapshot", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "purchase_lists",
        sa.Column("variant_color_code_snapshot", sa.String(length=7), nullable=True),
    )
    op.add_column(
        "purchase_lists",
        sa.Column("variant_color_number_snapshot", sa.String(length=50), nullable=True),
    )
    op.create_index(
        "ix_purchase_lists_variant_id",
        "purchase_lists",
        ["variant_id"],
    )


def downgrade():
    op.drop_index("ix_purchase_lists_variant_id", table_name="purchase_lists")
    op.drop_column("purchase_lists", "variant_color_number_snapshot")
    op.drop_column("purchase_lists", "variant_color_code_snapshot")
    op.drop_column("purchase_lists", "variant_name_snapshot")
    op.drop_column("purchase_lists", "variant_id")

    op.drop_index(
        "ix_purchase_invoice_items_variant_id",
        table_name="purchase_invoice_items",
    )
    op.drop_column("purchase_invoice_items", "variant_color_number_snapshot")
    op.drop_column("purchase_invoice_items", "variant_color_code_snapshot")
    op.drop_column("purchase_invoice_items", "variant_name_snapshot")
    op.drop_column("purchase_invoice_items", "variant_id")

    op.drop_index("ix_order_items_variant_id", table_name="order_items")
    op.drop_column("order_items", "variant_color_number_snapshot")
    op.drop_column("order_items", "variant_color_code_snapshot")
    op.drop_column("order_items", "variant_name_snapshot")
    op.drop_column("order_items", "variant_id")

    op.drop_index("ix_orders_last_admin_reminder_at", table_name="orders")
    op.drop_index("ix_orders_receipt_deadline_at", table_name="orders")
    op.drop_constraint("ck_orders_inventory_status", "orders", type_="check")

    op.drop_column("orders", "inventory_released_at")
    op.drop_column("orders", "inventory_finalized_at")
    op.drop_column("orders", "inventory_reserved_at")
    op.drop_column("orders", "last_admin_reminder_at")
    op.drop_column("orders", "receipt_submitted_at")
    op.drop_column("orders", "receipt_warning_sent_at")
    op.drop_column("orders", "receipt_deadline_at")
    op.drop_column("orders", "inventory_status")

    op.drop_constraint(
        "ck_product_variants_reserved_lte_stock",
        "product_variants",
        type_="check",
    )
    op.drop_constraint(
        "ck_product_variants_reserved_nonnegative",
        "product_variants",
        type_="check",
    )
    op.drop_constraint(
        "ck_product_variants_stock_nonnegative",
        "product_variants",
        type_="check",
    )
    op.drop_column("product_variants", "low_stock_threshold")
    op.drop_column("product_variants", "reserved_quantity")
    op.drop_column("product_variants", "stock_quantity")

    op.drop_constraint(
        "ck_products_reserved_lte_stock",
        "products",
        type_="check",
    )
    op.drop_constraint(
        "ck_products_reserved_nonnegative",
        "products",
        type_="check",
    )
    op.drop_column("products", "reserved_quantity")
