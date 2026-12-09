"""multiple public contact phone numbers for footer

Revision ID: 0013_site_contact_phones
Revises: 0012_site_settings
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0013_site_contact_phones"
down_revision = "0012_site_settings"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "site_contact_phones",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("label", sa.String(length=80), nullable=False, server_default="تماس با ما"),
        sa.Column("phone_number", sa.String(length=20), nullable=False, unique=True),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("site_contact_phones")
