"""Maya: plan on users (free | premium, no billing) and per-message context

users.plan: entitlement for per-plan daily Maya limits. Nothing sets it to 'premium' yet (no billing).
ai_messages.meta: small JSON about the assistant turn (intent, tool, args, period) so follow-ups like
"and last month?" or "only Union Bank" work. Never holds message text or amounts.

Revision ID: e5b81c9a3d44
Revises: c7a3e9d5b210
Create Date: 2026-12-19 15:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e5b81c9a3d44"
down_revision: Union[str, None] = "c7a3e9d5b210"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("plan", sa.String(length=20), nullable=False, server_default="free"))
    op.create_check_constraint("ck_users_plan", "users", "plan IN ('free', 'premium')")
    op.add_column("ai_messages", sa.Column("meta", postgresql.JSONB(astext_type=sa.Text()), nullable=False,
                                           server_default=sa.text("'{}'::jsonb")))


def downgrade() -> None:
    op.drop_column("ai_messages", "meta")
    op.drop_constraint("ck_users_plan", "users", type_="check")
    op.drop_column("users", "plan")
