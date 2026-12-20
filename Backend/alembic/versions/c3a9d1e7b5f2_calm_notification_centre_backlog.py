"""calm the Notification Centre: close the old backlog of duplicate / answered / stale payment items

One-time, idempotent, data only (nothing is deleted; rows stay, read and resolved):
  1. "What was it for?" items (no longer created; the question stays in "needs your answer"),
  2. payment items (money in / money out / who was it) older than 2 days,
  3. items of payments that were merged into another payment,
  4. "who was it?" items whose payment now has a person or a name,
  5. exact duplicates of one payment's item (same owner, type, amount, direction within 15 minutes).
The app's per-user routine (`notifications.tidy`) applies the same rules whenever the centre is checked.
Downgrade is a no-op.

Revision ID: c3a9d1e7b5f2
Revises: b7d2f4a9c613
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'c3a9d1e7b5f2'
down_revision: Union[str, Sequence[str], None] = 'b7d2f4a9c613'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CLOSE = """
    resolved_at = now(), read_at = COALESCE(read_at, now()),
    action_state = CASE WHEN action_state = 'needed' THEN 'done' ELSE action_state END
"""


def upgrade() -> None:
    op.execute(f"UPDATE notifications SET {CLOSE} WHERE resolved_at IS NULL AND type = 'missing_purpose'")
    op.execute(f"""UPDATE notifications SET {CLOSE} WHERE resolved_at IS NULL
        AND type IN ('incoming_transaction', 'outgoing_transaction', 'unknown_counterparty')
        AND created_at < now() - interval '2 days'""")
    op.execute(f"""UPDATE notifications SET {CLOSE} WHERE resolved_at IS NULL
        AND type IN ('incoming_transaction', 'outgoing_transaction', 'unknown_counterparty')
        AND params ->> 'transaction_id' IN (SELECT id::text FROM transactions WHERE merged_into_id IS NOT NULL)""")
    op.execute(f"""UPDATE notifications SET {CLOSE} WHERE resolved_at IS NULL AND type = 'unknown_counterparty'
        AND params ->> 'transaction_id' IN (
            SELECT id::text FROM transactions
            WHERE person_id IS NOT NULL OR (counterparty_raw IS NOT NULL AND btrim(counterparty_raw) <> ''))""")
    op.execute(f"""UPDATE notifications SET {CLOSE} WHERE id IN (
        SELECT id FROM (
            SELECT id, created_at - lag(created_at) OVER (
                       PARTITION BY owner_id, type, params ->> 'amount_paise', params ->> 'direction'
                       ORDER BY created_at, id) AS gap
            FROM notifications
            WHERE resolved_at IS NULL AND dedupe_key LIKE 'txn:%'
              AND type IN ('incoming_transaction', 'outgoing_transaction', 'unknown_counterparty')
        ) d WHERE gap IS NOT NULL AND gap <= interval '15 minutes')""")


def downgrade() -> None:
    pass
