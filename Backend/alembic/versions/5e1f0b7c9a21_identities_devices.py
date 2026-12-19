"""Phase 1B: linked sign-in identities, phone codes, authorized devices + capture ownership

- auth_identities: every way to sign in (google sub / email / E.164 phone), globally unique per
  (provider, subject). Backfilled from users.email (verified or not) and the legacy user_identities
  (Google subs). Nothing is deleted: user_identities stays as it was.
- users.email becomes nullable (phone-only profiles).
- auth_codes.purpose accepts the new code kinds (phone sign-in, linking, re-auth, phone second factor).
- device_tokens is extended into "Your phones": install id, model, name, seen times, authorized,
  capture_enabled (one profile per install), revoked_at. token becomes optional.
- refresh_tokens.device_install_id ties a session to a phone so "remove phone" can sign it out.

Revision ID: 5e1f0b7c9a21
Revises: 35c291ee41ce
Create Date: 2026-12-14 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '5e1f0b7c9a21'
down_revision: Union[str, Sequence[str], None] = '35c291ee41ce'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_PURPOSES = "purpose IN ('verify_email', 'reset_password')"
NEW_PURPOSES = ("purpose IN ('verify_email', 'reset_password', 'phone_login', 'link_email', 'link_phone', "
                "'reauth', 'phone_second_factor')")


def upgrade() -> None:
    # ---- auth_identities ----
    op.create_table(
        'auth_identities',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('provider', sa.String(length=20), nullable=False),
        sa.Column('subject', sa.String(length=320), nullable=False),
        sa.Column('email', sa.String(length=320), nullable=True),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('is_primary', sa.Boolean(), server_default=sa.text('false'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('recovery_requested_at', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("provider IN ('google', 'email', 'phone')", name='ck_auth_identities_provider'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('provider', 'subject', name='uq_auth_identities_provider_subject'),
    )
    op.create_index(op.f('ix_auth_identities_user_id'), 'auth_identities', ['user_id'], unique=False)
    op.create_index('uq_auth_identities_primary', 'auth_identities', ['user_id', 'provider'], unique=True,
                    postgresql_where=sa.text('is_primary'))
    op.execute('ALTER TABLE "auth_identities" ENABLE ROW LEVEL SECURITY')

    # ---- backfill: one email identity per existing user (verified iff the email was verified) ----
    op.execute("""
        INSERT INTO auth_identities (id, user_id, provider, subject, verified_at, is_primary, created_at, last_used_at)
        SELECT gen_random_uuid(), u.id, 'email', u.email,
               CASE WHEN u.email_verified THEN u.created_at END, true, u.created_at,
               CASE WHEN u.email_verified THEN u.last_login_at END
        FROM users u
        WHERE u.email IS NOT NULL
        ON CONFLICT (provider, subject) DO NOTHING
    """)
    # ---- backfill: every legacy Google link (the earliest per user is that user's primary Google) ----
    op.execute("""
        INSERT INTO auth_identities (id, user_id, provider, subject, email, verified_at, is_primary, created_at)
        SELECT gen_random_uuid(), ui.user_id, 'google', ui.provider_subject, ui.email, ui.created_at,
               row_number() OVER (PARTITION BY ui.user_id ORDER BY ui.created_at, ui.id) = 1, ui.created_at
        FROM user_identities ui
        WHERE ui.provider = 'google'
        ON CONFLICT (provider, subject) DO NOTHING
    """)

    # ---- users.email: optional (phone-only profiles) ----
    op.alter_column('users', 'email', existing_type=sa.String(length=320), nullable=True)

    # ---- auth_codes: new purposes ----
    op.drop_constraint('ck_auth_codes_purpose', 'auth_codes', type_='check')
    op.create_check_constraint('ck_auth_codes_purpose', 'auth_codes', NEW_PURPOSES)

    # ---- device_tokens -> "Your phones" ----
    op.alter_column('device_tokens', 'token', existing_type=sa.String(length=500), nullable=True)
    op.add_column('device_tokens', sa.Column('install_id', sa.String(length=64), nullable=True))
    op.add_column('device_tokens', sa.Column('model', sa.String(length=120), nullable=True))
    op.add_column('device_tokens', sa.Column('name', sa.String(length=80), nullable=True))
    op.add_column('device_tokens', sa.Column('first_seen_at', sa.DateTime(timezone=True),
                                             server_default=sa.text('now()'), nullable=False))
    op.add_column('device_tokens', sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('device_tokens', sa.Column('authorized', sa.Boolean(), server_default=sa.text('true'),
                                             nullable=False))
    op.add_column('device_tokens', sa.Column('capture_enabled', sa.Boolean(), server_default=sa.text('false'),
                                             nullable=False))
    op.add_column('device_tokens', sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True))
    op.execute("UPDATE device_tokens SET first_seen_at = created_at, last_seen_at = updated_at")
    op.create_unique_constraint('uq_device_tokens_owner_install', 'device_tokens', ['owner_id', 'install_id'])
    op.create_index('uq_device_tokens_capture_install', 'device_tokens', ['install_id'], unique=True,
                    postgresql_where=sa.text('capture_enabled'))

    # ---- refresh_tokens: which phone a session belongs to ----
    op.add_column('refresh_tokens', sa.Column('device_install_id', sa.String(length=64), nullable=True))
    op.create_index(op.f('ix_refresh_tokens_device_install_id'), 'refresh_tokens', ['device_install_id'],
                    unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_refresh_tokens_device_install_id'), table_name='refresh_tokens')
    op.drop_column('refresh_tokens', 'device_install_id')

    op.drop_index('uq_device_tokens_capture_install', table_name='device_tokens',
                  postgresql_where=sa.text('capture_enabled'))
    op.drop_constraint('uq_device_tokens_owner_install', 'device_tokens', type_='unique')
    for col in ('revoked_at', 'capture_enabled', 'authorized', 'last_seen_at', 'first_seen_at', 'name', 'model',
                'install_id'):
        op.drop_column('device_tokens', col)
    # Phones registered without a push token keep their row; NOT NULL comes back only when it is safe.
    op.execute("""
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM device_tokens WHERE token IS NULL) THEN
            ALTER TABLE device_tokens ALTER COLUMN token SET NOT NULL;
          END IF;
        END $$;
    """)

    # one-time codes of the new kinds are short-lived secrets, not user data
    op.execute("DELETE FROM auth_codes WHERE purpose NOT IN ('verify_email', 'reset_password')")
    op.drop_constraint('ck_auth_codes_purpose', 'auth_codes', type_='check')
    op.create_check_constraint('ck_auth_codes_purpose', 'auth_codes', OLD_PURPOSES)

    # Google accounts linked after the upgrade go back to the legacy table so Google sign-in keeps working.
    op.execute("""
        INSERT INTO user_identities (id, user_id, provider, provider_subject, email, created_at)
        SELECT gen_random_uuid(), ai.user_id, 'google', ai.subject, ai.email, ai.created_at
        FROM auth_identities ai
        WHERE ai.provider = 'google'
        ON CONFLICT (provider, provider_subject) DO NOTHING
    """)
    # Phone-only profiles have no email: keep the column optional rather than invent addresses.
    op.execute("""
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM users WHERE email IS NULL) THEN
            ALTER TABLE users ALTER COLUMN email SET NOT NULL;
          END IF;
        END $$;
    """)

    op.drop_index('uq_auth_identities_primary', table_name='auth_identities',
                  postgresql_where=sa.text('is_primary'))
    op.drop_index(op.f('ix_auth_identities_user_id'), table_name='auth_identities')
    op.drop_table('auth_identities')
