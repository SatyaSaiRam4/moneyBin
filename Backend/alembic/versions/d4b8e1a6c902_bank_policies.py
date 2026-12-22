"""bank SMS-alert policies (versioned) and the banks a profile uses

Non-destructive: three new tables; seeds policy-set version 1 from app/data/moneytrack_bank_sms_coverage.json.
Downgrade drops the three tables.

Revision ID: d4b8e1a6c902
Revises: c3a9d1e7b5f2
"""
import json
import os
from datetime import date
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = 'd4b8e1a6c902'
down_revision: Union[str, Sequence[str], None] = 'd4e8b2a6c1f9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    sets = op.create_table(
        'bank_policy_sets',
        sa.Column('version', sa.Integer(), autoincrement=False, nullable=False),
        sa.Column('published_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('note', sa.String(length=300), nullable=True),
        sa.PrimaryKeyConstraint('version'),
    )
    pol = op.create_table(
        'bank_policies',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('policy_set_version', sa.Integer(), nullable=False),
        sa.Column('bank_id', sa.String(length=30), nullable=False),
        sa.Column('name', sa.String(length=120), nullable=False),
        sa.Column('short_names', postgresql.ARRAY(sa.Text()), server_default=sa.text("'{}'::text[]"), nullable=False),
        sa.Column('kind', sa.String(length=30), server_default='other', nullable=False),
        sa.Column('products', postgresql.JSONB(astext_type=sa.Text()), server_default=sa.text("'[]'::jsonb"),
                  nullable=False),
        sa.Column('out_threshold_paise', sa.BigInteger(), nullable=False),
        sa.Column('in_threshold_paise', sa.BigInteger(), nullable=False),
        sa.Column('effective_date', sa.Date(), nullable=True),
        sa.Column('status', sa.String(length=15), nullable=False),
        sa.Column('source_note', sa.Text(), nullable=True),
        sa.CheckConstraint("status IN ('verified', 'rbi_fallback', 'unconfirmed')", name='ck_bank_policies_status'),
        sa.CheckConstraint('out_threshold_paise >= 0 AND in_threshold_paise >= 0',
                           name='ck_bank_policies_thresholds'),
        sa.ForeignKeyConstraint(['policy_set_version'], ['bank_policy_sets.version'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('policy_set_version', 'bank_id', name='uq_bank_policies_version_bank'),
    )
    op.create_index(op.f('ix_bank_policies_policy_set_version'), 'bank_policies', ['policy_set_version'])
    op.create_table(
        'user_banks',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('owner_id', sa.UUID(), nullable=False),
        sa.Column('bank_id', sa.String(length=30), nullable=False),
        sa.Column('selected_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('owner_id', 'bank_id', name='uq_user_banks_owner_bank'),
    )
    op.create_index(op.f('ix_user_banks_owner_id'), 'user_banks', ['owner_id'])

    # seed version 1 (idempotent: tables were just created)
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
                        'app', 'data', 'moneytrack_bank_sms_coverage.json')
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    import uuid
    op.bulk_insert(sets, [{'version': 1, 'note': 'bundled seed'}])
    op.bulk_insert(pol, [{
        'id': uuid.uuid4(), 'policy_set_version': 1, 'bank_id': b['id'], 'name': b['name'],
        'short_names': b.get('short_names') or [], 'kind': b.get('kind') or 'other',
        'products': b.get('products') or [], 'out_threshold_paise': b['out_threshold_paise'],
        'in_threshold_paise': b['in_threshold_paise'],
        'effective_date': date.fromisoformat(b['effective_date']) if b.get('effective_date') else None,
        'status': b['status'], 'source_note': b.get('source_note'),
    } for b in data['banks']])


def downgrade() -> None:
    op.drop_index(op.f('ix_user_banks_owner_id'), table_name='user_banks')
    op.drop_table('user_banks')
    op.drop_index(op.f('ix_bank_policies_policy_set_version'), table_name='bank_policies')
    op.drop_table('bank_policies')
    op.drop_table('bank_policy_sets')
