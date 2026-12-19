"""confirm bank accounts detected from SMS and attach their held payments

Bank SMS reach the app only from bank senders on the user's own phone, so the account they name is the
user's. The old flow kept such accounts "pending" until asked. This one-time, idempotent data step
confirms them (one per owner/bank/suffix, never when it would make the match ambiguous) and attaches
the earlier unassigned transactions. No rows are deleted. Downgrade is a no-op (data stays correct).

Revision ID: e5b1c4d8a7f3
Revises: c7a3e9d5b210
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'e5b1c4d8a7f3'
down_revision: Union[str, Sequence[str], None] = 'c7a3e9d5b210'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        UPDATE accounts a SET confirmation_state = 'confirmed', prompt_state = NULL
        WHERE a.confirmation_state = 'pending' AND a.bank_code IS NOT NULL AND a.masked_suffix IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM accounts c WHERE c.owner_id = a.owner_id AND c.bank_code = a.bank_code
                          AND c.masked_suffix = a.masked_suffix AND c.confirmation_state = 'confirmed')
          AND a.id = (SELECT p.id FROM accounts p WHERE p.owner_id = a.owner_id AND p.bank_code = a.bank_code
                      AND p.masked_suffix = a.masked_suffix AND p.confirmation_state = 'pending'
                      ORDER BY p.created_at, p.id LIMIT 1)
    """)
    op.execute("""
        UPDATE transactions t SET account_id = a.id
        FROM source_events se, accounts a
        WHERE se.transaction_id = t.id AND t.account_id IS NULL AND t.merged_into_id IS NULL
          AND a.owner_id = t.owner_id AND a.bank_code = se.bank_code AND a.masked_suffix = se.account_suffix
          AND a.confirmation_state = 'confirmed'
          AND (SELECT count(*) FROM accounts c WHERE c.owner_id = a.owner_id AND c.bank_code = a.bank_code
               AND c.masked_suffix = a.masked_suffix AND c.confirmation_state = 'confirmed') = 1
    """)
    # the "is this yours?" questions are moot now
    op.execute("""
        UPDATE notifications SET resolved_at = now(), action_state = 'done', read_at = COALESCE(read_at, now())
        WHERE type = 'new_bank_account' AND resolved_at IS NULL AND action_state = 'needed'
          AND entity_id IN (SELECT id FROM accounts WHERE confirmation_state = 'confirmed')
    """)


def downgrade() -> None:
    # Data-only migration: nothing structural to undo; confirmed accounts stay confirmed.
    pass
