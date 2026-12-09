"""site settings (contact info for footer)

Revision ID: 0012_site_settings
Revises: 0011_account_security
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0012_site_settings"
down_revision = "0011_account_security"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "site_settings",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True, nullable=False),
        sa.Column("contact_email", sa.String(255), nullable=True),
        sa.Column("instagram", sa.String(100), nullable=True),
        sa.Column("telegram", sa.String(100), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("site_settings")
