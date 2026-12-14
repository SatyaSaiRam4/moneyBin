"""maya core: proposed actions (confirm-before-mutate) + token counters on ai_usage

Revision ID: d7e3a91c5b20
Revises: 35c291ee41ce
Create Date: 2026-12-14 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = 'd7e3a91c5b20'
down_revision: Union[str, Sequence[str], None] = '35c291ee41ce'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('ai_usage', sa.Column('prompt_tokens', sa.Integer(), server_default=sa.text('0'), nullable=False))
    op.add_column('ai_usage', sa.Column('output_tokens', sa.Integer(), server_default=sa.text('0'), nullable=False))
    op.create_table(
        'maya_actions',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('owner_id', sa.UUID(), nullable=False),
        sa.Column('conversation_id', sa.UUID(), nullable=True),
        sa.Column('kind', sa.String(length=40), nullable=False),
        sa.Column('payload', postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column('summary', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=20), server_default='proposed', nullable=False),
        sa.Column('idempotency_key', sa.String(length=100), nullable=True),
        sa.Column('result', postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("status IN ('proposed', 'done', 'cancelled', 'failed')", name='ck_maya_actions_status'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('owner_id', 'idempotency_key', name='uq_maya_actions_owner_idem'),
    )
    op.create_index('ix_maya_actions_owner_created', 'maya_actions', ['owner_id', 'created_at'], unique=False)
    # RLS on, no policies (same as every other table): only the backend (table owner) can read it.
    op.execute('ALTER TABLE "maya_actions" ENABLE ROW LEVEL SECURITY')


def downgrade() -> None:
    op.drop_index('ix_maya_actions_owner_created', table_name='maya_actions')
    op.drop_table('maya_actions')
    op.drop_column('ai_usage', 'output_tokens')
    op.drop_column('ai_usage', 'prompt_tokens')
