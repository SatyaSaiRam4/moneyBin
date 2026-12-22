"""optimisation: indexes for hot queries / foreign keys, receipt thumbnails

Non-destructive: two nullable columns on attachments (encrypted 320 px thumbnail) and twelve indexes
(mostly partial "IS NOT NULL" ones, which stay tiny). No data is changed or removed.
Downgrade drops the indexes and the two thumbnail columns (thumbnails are rebuilt by
scripts/optimise_storage.py --thumbs --apply).

Revision ID: f1a2b3c4d5e6
Revises: d4b8e1a6c902
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = 'f1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = 'd4b8e1a6c902'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# (name, table, columns-or-expressions, partial WHERE or None)
INDEXES = [
    ("ix_source_events_transaction", "source_events", ["transaction_id"], "transaction_id IS NOT NULL"),
    ("ix_transaction_sources_source_event", "transaction_sources", ["source_event_id"],
     "source_event_id IS NOT NULL"),
    ("ix_transaction_sources_original_tx", "transaction_sources", ["original_transaction_id"],
     "original_transaction_id IS NOT NULL"),
    ("ix_pending_questions_transaction", "pending_questions", ["transaction_id"], "transaction_id IS NOT NULL"),
    ("ix_pending_questions_source_event", "pending_questions", ["source_event_id"], "source_event_id IS NOT NULL"),
    ("ix_transactions_person", "transactions", ["person_id"], "person_id IS NOT NULL"),
    ("ix_transactions_duplicate_of", "transactions", ["duplicate_candidate_of_id"],
     "duplicate_candidate_of_id IS NOT NULL"),
    ("ix_transactions_transfer_peer", "transactions", ["transfer_peer_id"], "transfer_peer_id IS NOT NULL"),
    ("ix_persons_owner_norm_name", "persons",
     ["owner_id", sa.text("lower(regexp_replace(btrim(display_name), '\\s+', ' ', 'g'))")], None),
    ("ix_notifications_owner_open", "notifications", ["owner_id", "created_at"], "resolved_at IS NULL"),
    ("ix_notifications_owner_unread", "notifications", ["owner_id"], "read_at IS NULL"),
    ("ix_maya_actions_expires", "maya_actions", ["expires_at"], None),
]


def upgrade() -> None:
    op.add_column('attachments', sa.Column('thumb_nonce', sa.LargeBinary(), nullable=True))
    op.add_column('attachments', sa.Column('thumb_ciphertext', sa.LargeBinary(), nullable=True))
    for name, table, cols, where in INDEXES:
        op.create_index(name, table, cols, unique=False, if_not_exists=True,
                        postgresql_where=sa.text(where) if where else None)


def downgrade() -> None:
    for name, table, _cols, _where in reversed(INDEXES):
        op.drop_index(name, table_name=table, if_exists=True)
    op.drop_column('attachments', 'thumb_ciphertext')
    op.drop_column('attachments', 'thumb_nonce')
