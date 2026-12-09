"""add custom notification categories and group deletion support

Revision ID: 0007_notification_categories
Revises: 0006_inventory_reservations
"""
from alembic import op
import sqlalchemy as sa
import uuid
from sqlalchemy.dialects import postgresql

revision = "0007_notification_categories"
down_revision = "0006_inventory_reservations"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "notification_categories",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False, unique=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    categories = sa.table(
        "notification_categories",
        sa.column("id", postgresql.UUID(as_uuid=True)),
        sa.column("name", sa.String(length=80)),
        sa.column("is_active", sa.Boolean()),
    )
    op.bulk_insert(categories, [
        {"id": uuid.uuid4(), "name": "اطلاعیه عمومی", "is_active": True},
        {"id": uuid.uuid4(), "name": "به‌روزرسانی سفارش", "is_active": True},
        {"id": uuid.uuid4(), "name": "به‌روزرسانی پرداخت", "is_active": True},
    ])
    op.add_column(
        "notifications",
        sa.Column(
            "category_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("notification_categories.id", ondelete="SET NULL"),
            nullable=True,
        ),
    )
    op.add_column(
        "notifications",
        sa.Column("group_id", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_index("ix_notifications_category_id", "notifications", ["category_id"])
    op.create_index("ix_notifications_group_id", "notifications", ["group_id"])


def downgrade():
    op.drop_index("ix_notifications_group_id", table_name="notifications")
    op.drop_index("ix_notifications_category_id", table_name="notifications")
    op.drop_column("notifications", "group_id")
    op.drop_column("notifications", "category_id")
    op.drop_table("notification_categories")
