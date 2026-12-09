"""shipping settings, package presets, product weight, order shipping fields

Revision ID: 0009_shipping
Revises: 0008_customer_auth_profile
"""
import json
import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0009_shipping"
down_revision = "0008_customer_auth_profile"
branch_labels = None
depends_on = None

DEFAULT_SERVICES = [
    {"courier_code": "POSTEX_EXPRESS", "service_type": "DGX_STANDARD", "label": "پستکس وان - اکسپرس"},
    {"courier_code": "IR_POST", "service_type": "EXPRESS", "label": "پست پیشتاز"},
    {"courier_code": "IR_POST", "service_type": "PRIORITY", "label": "پست ویژه"},
    {"courier_code": "IR_POST", "service_type": "POSTEXPRESS", "label": "پست اکسپرس"},
    {"courier_code": "DEKAPOST", "service_type": "DEKBETCITY", "label": "دکاپیشرو بین شهری"},
    {"courier_code": "CHAPAR", "service_type": "CHAPAR", "label": "چاپار"},
]

# (name, length, width, height, postex box id)
DEFAULT_PRESETS = [
    ("جعبه سایز 1 (10*10*15)", 10, 10, 15, 4),
    ("جعبه سایز 2 (10*15*20)", 15, 10, 20, 5),
    ("جعبه سایز 3 (15*20*20)", 20, 15, 20, 6),
]


def upgrade():
    op.add_column("products", sa.Column("weight_grams", sa.Integer(), nullable=True))

    op.add_column("orders", sa.Column("shipping_cost", sa.Numeric(12, 2), nullable=False, server_default="0"))
    op.add_column("orders", sa.Column("shipping_city_id", sa.Integer(), nullable=True))
    op.add_column("orders", sa.Column("shipping_courier_code", sa.String(50), nullable=True))
    op.add_column("orders", sa.Column("shipping_service_type", sa.String(50), nullable=True))
    op.add_column("orders", sa.Column("shipping_service_name", sa.String(150), nullable=True))
    op.add_column("orders", sa.Column("shipping_eta", sa.String(100), nullable=True))
    op.add_column("orders", sa.Column("shipping_collection_type", sa.String(30), nullable=True))
    op.add_column("orders", sa.Column("shipping_package", postgresql.JSONB(), nullable=True))

    presets = op.create_table(
        "package_presets",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("length", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("box_type_id", sa.Integer(), nullable=False),
        sa.Column("packaging_weight_grams", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )
    settings = op.create_table(
        "shipping_settings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("origin_city_id", sa.Integer(), nullable=False, server_default="371"),
        sa.Column("origin_city_name", sa.String(100), nullable=False, server_default="زنجان"),
        sa.Column("collection_type", sa.String(30), nullable=False, server_default="pick_up"),
        sa.Column("default_weight_grams", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("default_preset_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("package_presets.id", ondelete="SET NULL"), nullable=True),
        sa.Column("fallback_fee", sa.Integer(), nullable=True),
        sa.Column("include_pickup_in_price", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("enabled_services", postgresql.JSONB(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )

    preset_rows = []
    for i, (name, l, w, h, box) in enumerate(DEFAULT_PRESETS):
        preset_rows.append({"id": uuid.uuid4(), "name": name, "length": l, "width": w, "height": h,
                            "box_type_id": box, "packaging_weight_grams": 0, "is_active": True, "sort_order": i})
    op.bulk_insert(presets, preset_rows)
    op.bulk_insert(settings, [{
        "id": uuid.uuid4(), "is_enabled": True, "origin_city_id": 371, "origin_city_name": "زنجان",
        "collection_type": "pick_up", "default_weight_grams": 300,
        "default_preset_id": preset_rows[1]["id"], "fallback_fee": None,
        "include_pickup_in_price": False, "enabled_services": DEFAULT_SERVICES,
    }])


def downgrade():
    op.drop_table("shipping_settings")
    op.drop_table("package_presets")
    for col in ("shipping_package", "shipping_collection_type", "shipping_eta", "shipping_service_name",
                "shipping_service_type", "shipping_courier_code", "shipping_city_id", "shipping_cost"):
        op.drop_column("orders", col)
    op.drop_column("products", "weight_grams")
