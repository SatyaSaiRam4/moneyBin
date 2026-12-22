"""captured payments may come from e-mail alerts and shared receipts

Non-destructive: only widens allowed values. ``transactions.source`` gains 'email' and 'receipt'; ``source_events.state``
gains 'review' (an e-mail alert that was clearly about a transaction but had no amount: kept as a review item only, never a
transaction). Existing rows are untouched. Downgrade narrows both again, first re-labelling rows so the old constraints hold.

Revision ID: d4e8b2a6c1f9
Revises: c3a9d1e7b5f2
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'd4e8b2a6c1f9'
down_revision: Union[str, Sequence[str], None] = 'c3a9d1e7b5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD = "source IN ('manual', 'notification', 'csv_import', 'pdf_import', 'sms')"
NEW = "source IN ('manual', 'notification', 'csv_import', 'pdf_import', 'sms', 'email', 'receipt')"


OLD_STATE = "state IS NULL OR state IN ('unsure', 'skipped', 'ignored')"
NEW_STATE = "state IS NULL OR state IN ('unsure', 'skipped', 'ignored', 'review')"


def upgrade() -> None:
    op.drop_constraint('ck_transactions_source', 'transactions', type_='check')
    op.create_check_constraint('ck_transactions_source', 'transactions', NEW)
    op.drop_constraint('ck_source_events_state', 'source_events', type_='check')
    op.create_check_constraint('ck_source_events_state', 'source_events', NEW_STATE)


def downgrade() -> None:
    op.execute("UPDATE transactions SET source = 'notification' WHERE source IN ('email', 'receipt')")
    op.drop_constraint('ck_transactions_source', 'transactions', type_='check')
    op.create_check_constraint('ck_transactions_source', 'transactions', OLD)
    op.execute("UPDATE source_events SET state = 'ignored' WHERE state = 'review'")
    op.drop_constraint('ck_source_events_state', 'source_events', type_='check')
    op.create_check_constraint('ck_source_events_state', 'source_events', OLD_STATE)
