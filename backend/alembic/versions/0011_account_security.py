"""account security: login lockout counters and password_changed_at (token invalidation)

Revision ID: 0011_account_security
Revises: 0010_order_fulfillment
"""
from alembic import op
import sqlalchemy as sa

revision = "0011_account_security"
down_revision = "0010_order_fulfillment"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("failed_login_count", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("users", sa.Column("locked_until", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("password_changed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "password_changed_at")
    op.drop_column("users", "locked_until")
    op.drop_column("users", "failed_login_count")
