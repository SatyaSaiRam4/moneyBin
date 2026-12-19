"""merge bank accounts that differ only in account-number padding ("8266" vs "08266")

Banks print the same account differently ("A/c *8266", "A/c no. XXXXXXX08266"), so two accounts were
created for one bank account. The matching key is (bank, LAST 4 DIGITS). This one-time, idempotent step:
  1. keeps the account with the most payments (oldest on a tie) per (owner, bank, last 4),
  2. moves the other accounts' payments and statement imports onto it,
  3. marks the extra accounts "rejected" (hidden, NOT deleted: nothing is lost),
  4. shortens every stored suffix (accounts and captured events) to its last 4 digits.
Downgrade is a no-op (the data stays correct).

Revision ID: b7d2f4a9c613
Revises: e5b81c9a3d44
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'b7d2f4a9c613'
down_revision: Union[str, Sequence[str], None] = 'e5b81c9a3d44'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DUP_MAP = """
    CREATE TEMP TABLE _acct_dups ON COMMIT DROP AS
    WITH ranked AS (
      SELECT a.id, a.owner_id, a.bank_code, right(a.masked_suffix, 4) AS k,
             row_number() OVER (
               PARTITION BY a.owner_id, a.bank_code, right(a.masked_suffix, 4)
               ORDER BY (SELECT count(*) FROM transactions t WHERE t.account_id = a.id) DESC, a.created_at, a.id
             ) AS rn
      FROM accounts a
      WHERE a.bank_code IS NOT NULL AND a.masked_suffix IS NOT NULL AND a.confirmation_state = 'confirmed'
    )
    SELECT d.id AS dup_id, k.id AS keep_id
    FROM ranked d JOIN ranked k
      ON k.owner_id = d.owner_id AND k.bank_code = d.bank_code AND k.k = d.k AND k.rn = 1
    WHERE d.rn > 1
"""


def upgrade() -> None:
    op.execute("DROP TABLE IF EXISTS _acct_dups")
    op.execute(DUP_MAP)
    op.execute("UPDATE transactions t SET account_id = m.keep_id FROM _acct_dups m WHERE t.account_id = m.dup_id")
    op.execute("UPDATE imports i SET account_id = m.keep_id FROM _acct_dups m WHERE i.account_id = m.dup_id")
    op.execute("UPDATE accounts a SET confirmation_state = 'rejected', prompt_state = NULL "
               "FROM _acct_dups m WHERE a.id = m.dup_id")
    op.execute("UPDATE accounts SET masked_suffix = right(masked_suffix, 4) "
               "WHERE masked_suffix IS NOT NULL AND length(masked_suffix) > 4")
    op.execute("UPDATE source_events SET account_suffix = right(account_suffix, 4) "
               "WHERE account_suffix IS NOT NULL AND length(account_suffix) > 4")


def downgrade() -> None:
    pass
