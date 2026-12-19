"""smart shopping: price priority, offers, bill scan fields (cart tables only)

cart_items: receipt_total_paise (bill line, wins over every other price), offer (one item offer,
JSONB, applied only when confirmed), price_source gains 'store' and 'offer'.
carts: entry_mode (classic/calculator/voice/scan/bill), bill_offers (JSONB list), bill_date,
bill_tax_paise, bill_discount_paise.

Self-contained: touches only carts / cart_items, so it can be re-chained after other migrations.

Revision ID: c7a3e9d5b210
Revises: bf87171b1f0f
Create Date: 2026-12-19 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'c7a3e9d5b210'
down_revision: Union[str, Sequence[str], None] = 'bf87171b1f0f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_SOURCES = "price_source IS NULL OR price_source IN ('manual', 'mrp_scan', 'shelf_scan', 'last_price', 'receipt')"
NEW_SOURCES = ("price_source IS NULL OR price_source IN ('manual', 'mrp_scan', 'shelf_scan', 'last_price', 'receipt', "
               "'store', 'offer')")


def upgrade() -> None:
    op.add_column('cart_items', sa.Column('receipt_total_paise', sa.BigInteger(), nullable=True))
    op.add_column('cart_items', sa.Column('offer', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.create_check_constraint('ck_cart_items_receipt', 'cart_items',
                               'receipt_total_paise IS NULL OR receipt_total_paise >= 0')
    op.drop_constraint('ck_cart_items_price_source', 'cart_items', type_='check')
    op.create_check_constraint('ck_cart_items_price_source', 'cart_items', NEW_SOURCES)

    op.add_column('carts', sa.Column('entry_mode', sa.String(length=12), nullable=True))
    op.add_column('carts', sa.Column('bill_offers', postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column('carts', sa.Column('bill_date', sa.Date(), nullable=True))
    op.add_column('carts', sa.Column('bill_tax_paise', sa.BigInteger(), nullable=True))
    op.add_column('carts', sa.Column('bill_discount_paise', sa.BigInteger(), nullable=True))
    op.create_check_constraint('ck_carts_entry_mode', 'carts',
                               "entry_mode IS NULL OR entry_mode IN ('classic', 'calculator', 'voice', 'scan', 'bill')")


def downgrade() -> None:
    op.drop_constraint('ck_carts_entry_mode', 'carts', type_='check')
    op.drop_column('carts', 'bill_discount_paise')
    op.drop_column('carts', 'bill_tax_paise')
    op.drop_column('carts', 'bill_date')
    op.drop_column('carts', 'bill_offers')
    op.drop_column('carts', 'entry_mode')

    # rows using the new sources fall back to the closest old one before the old check returns
    op.execute("UPDATE cart_items SET price_source = 'shelf_scan' WHERE price_source = 'store'")
    op.execute("UPDATE cart_items SET price_source = 'manual' WHERE price_source = 'offer'")
    op.drop_constraint('ck_cart_items_price_source', 'cart_items', type_='check')
    op.create_check_constraint('ck_cart_items_price_source', 'cart_items', OLD_SOURCES)
    op.drop_constraint('ck_cart_items_receipt', 'cart_items', type_='check')
    op.drop_column('cart_items', 'offer')
    op.drop_column('cart_items', 'receipt_total_paise')
