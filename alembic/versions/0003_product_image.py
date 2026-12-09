"""add product image URL

Revision ID: 0003_product_image
Revises: 0002_supplier_purchases
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_product_image"
down_revision = "0002_supplier_purchases"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "products",
        sa.Column("image_url", sa.String(length=500), nullable=True),
    )


def downgrade():
    op.drop_column("products", "image_url")
