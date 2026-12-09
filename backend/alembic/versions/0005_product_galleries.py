"""add product and variant image galleries

Revision ID: 0005_product_galleries
Revises: 0004_product_variants
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0005_product_galleries"
down_revision = "0004_product_variants"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "product_images",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "product_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("products.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("image_url", sa.String(length=500), nullable=False),
        sa.Column(
            "sort_order",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_product_images_product_id",
        "product_images",
        ["product_id"],
    )

    op.create_table(
        "product_variant_images",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            nullable=False,
        ),
        sa.Column(
            "variant_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("product_variants.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("image_url", sa.String(length=500), nullable=False),
        sa.Column(
            "sort_order",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index(
        "ix_product_variant_images_variant_id",
        "product_variant_images",
        ["variant_id"],
    )

    # انتقال تصاویر فعلی محصول به گالری عمومی
    op.execute("""
        INSERT INTO product_images
            (id, product_id, image_url, sort_order, created_at)
        SELECT
            gen_random_uuid(), id, image_url, 0, now()
        FROM products
        WHERE image_url IS NOT NULL AND image_url <> ''
    """)

    # انتقال تصاویر فعلی رنگ‌ها به گالری اختصاصی همان رنگ
    op.execute("""
        INSERT INTO product_variant_images
            (id, variant_id, image_url, sort_order, created_at)
        SELECT
            gen_random_uuid(), id, image_url, 0, now()
        FROM product_variants
        WHERE image_url IS NOT NULL AND image_url <> ''
    """)


def downgrade():
    op.drop_index(
        "ix_product_variant_images_variant_id",
        table_name="product_variant_images",
    )
    op.drop_table("product_variant_images")

    op.drop_index(
        "ix_product_images_product_id",
        table_name="product_images",
    )
    op.drop_table("product_images")
