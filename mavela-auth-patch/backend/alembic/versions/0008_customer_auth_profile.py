"""customer phone auth and complete customer profile

Revision ID: 0008_customer_auth_profile
Revises: 0007_notification_categories
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0008_customer_auth_profile"
down_revision = "0007_notification_categories"
branch_labels = None
depends_on = None

def upgrade():
    op.alter_column("users", "email", existing_type=sa.String(length=255), nullable=True)
    op.add_column("users", sa.Column("phone_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("province", sa.String(length=100), nullable=True))
    op.add_column("users", sa.Column("city", sa.String(length=100), nullable=True))
    op.add_column("users", sa.Column("postal_code", sa.String(length=20), nullable=True))
    op.create_table(
        "otp_challenges",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("phone_number", sa.String(length=20), nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("purpose", sa.String(length=20), nullable=False, server_default="login"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_otp_challenges_phone_number", "otp_challenges", ["phone_number"])
    op.create_index("ix_otp_challenges_expires_at", "otp_challenges", ["expires_at"])
    op.create_index("ix_otp_phone_created", "otp_challenges", ["phone_number", "created_at"])
    op.add_column("orders", sa.Column("shipping_province", sa.String(length=100), nullable=True))
    op.add_column("orders", sa.Column("shipping_city", sa.String(length=100), nullable=True))
    op.add_column("orders", sa.Column("shipping_postal_code", sa.String(length=20), nullable=True))

def downgrade():
    op.drop_column("orders", "shipping_postal_code")
    op.drop_column("orders", "shipping_city")
    op.drop_column("orders", "shipping_province")
    op.drop_index("ix_otp_phone_created", table_name="otp_challenges")
    op.drop_index("ix_otp_challenges_expires_at", table_name="otp_challenges")
    op.drop_index("ix_otp_challenges_phone_number", table_name="otp_challenges")
    op.drop_table("otp_challenges")
    op.drop_column("users", "postal_code")
    op.drop_column("users", "city")
    op.drop_column("users", "province")
    op.drop_column("users", "phone_verified_at")
    # Keep email nullable on downgrade as well: newly registered phone-only
    # customers may legitimately have no email, and rollback must not lose them.
