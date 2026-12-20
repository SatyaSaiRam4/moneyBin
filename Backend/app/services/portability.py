"""Full data export (F06), restore into an empty account (F07) and account purge (deletion).

Export = every row the user owns, table by table (secrets such as password / token / code hashes are
never exported). Restore re-creates the user's own data with fresh ids, so an export can be restored into
a new account while the old one still exists.
"""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime, timezone
from typing import Any, Optional

from sqlalchemy import Table, delete, select, text
from sqlalchemy.dialects.postgresql import UUID as PG_UUID
from sqlalchemy.orm import Session
from sqlalchemy.types import Date, DateTime

from connections import Base

from ..errors import conflict, validation_error
from ..models import AuthCode, AuthIdentity, Category, DeletionRequest, Profile, RefreshToken, User, UserIdentity

log = logging.getLogger("moneytrack.privacy")

EXPORT_FORMAT = "moneytrack-export"
EXPORT_VERSION = 1
SECRET_COLUMNS = {"token_hash", "password_hash", "code_hash", "failed_login_count", "locked_until"}
# encrypted receipt / voice-note bytes are not put in the JSON export (metadata, OCR fields and transcripts are)
BINARY_COLUMNS = {"nonce", "ciphertext"}
# tables re-created by restore, in dependency order (forward references are patched in a second pass)
RESTORE_TABLES = [
    "accounts", "categories", "persons", "person_aliases", "imports", "import_rows", "transactions",
    "transaction_splits", "transaction_sources", "obligations", "settlement_allocations", "budgets", "goals",
    "recurring_items", "refunds", "consents",
    # Smart Cart (carts point at transactions above; a bill photo link is dropped because files aren't exported)
    "carts", "cart_items", "user_products", "price_history",
]
MAX_RESTORE_ROWS = 200_000


def _json(v: Any) -> Any:
    if isinstance(v, uuid.UUID):
        return str(v)
    if isinstance(v, datetime):
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)
        return v.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(v, date):
        return v.isoformat()
    return v


def _owned_tables() -> list[Table]:
    return [t for t in Base.metadata.sorted_tables if "owner_id" in t.c]


def export_all(db: Session, owner: uuid.UUID) -> dict:
    tables: dict[str, list[dict]] = {}
    for t in _owned_tables():
        cols = [c for c in t.c if c.name not in SECRET_COLUMNS and c.name not in BINARY_COLUMNS]
        rows = db.execute(select(*cols).where(t.c.owner_id == owner)).mappings().all()
        tables[t.name] = [{k: _json(v) for k, v in r.items()} for r in rows]
    user = db.execute(select(User).where(User.id == owner)).scalar_one_or_none()
    account = None
    if user is not None:
        account = {"id": str(user.id), "email": user.email, "name": user.name, "email_verified": user.email_verified,
                   "created_at": _json(user.created_at),
                   "sign_in_methods": (["password"] if user.password_hash else [])
                   + sorted({i.provider for i in user.identities if i.verified_at and i.provider != "email"}),
                   "sign_in_ways": [{"provider": i.provider,
                                     "subject": (i.email or "Google account") if i.provider == "google" else i.subject,
                                     "verified": i.verified_at is not None, "is_primary": i.is_primary}
                                    for i in user.identities]}
    return {
        "format": EXPORT_FORMAT, "version": EXPORT_VERSION, "exported_at": _json(datetime.now(timezone.utc)),
        "owner_id": str(owner), "account": account,
        "counts": {k: len(v) for k, v in tables.items()},
        "tables": tables,
    }


def _is_empty(db: Session, owner: uuid.UUID) -> bool:
    for name in RESTORE_TABLES:
        if name in ("categories", "consents"):
            continue
        t = Base.metadata.tables[name]
        if db.execute(select(t.c.id).where(t.c.owner_id == owner).limit(1)).first():
            return False
    # only the seeded system categories may exist
    custom = db.execute(select(Category.id).where(Category.owner_id == owner, Category.is_system.is_(False))
                        .limit(1)).first()
    return custom is None


def _forward_ref(table: str, col) -> bool:
    """FK to a row inserted later (or in the same table): set it in a second pass."""
    for fk in col.foreign_keys:
        target = fk.column.table.name
        if target in RESTORE_TABLES and RESTORE_TABLES.index(target) >= RESTORE_TABLES.index(table):
            return True
    return False


def _coerce(col, value: Any) -> Any:
    if value is None:
        return None
    if isinstance(col.type, PG_UUID):
        return uuid.UUID(str(value))
    if isinstance(col.type, DateTime):
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    if isinstance(col.type, Date):
        return date.fromisoformat(str(value)[:10])
    return value


def restore(db: Session, owner: uuid.UUID, payload: dict) -> dict:
    if not isinstance(payload, dict) or payload.get("format") != EXPORT_FORMAT:
        raise validation_error("not a MoneyTrack export file")
    if int(payload.get("version") or 0) > EXPORT_VERSION:
        raise validation_error("this export was made by a newer app version")
    tables = payload.get("tables")
    if not isinstance(tables, dict):
        raise validation_error("export has no tables")
    if sum(len(v) for v in tables.values() if isinstance(v, list)) > MAX_RESTORE_ROWS:
        raise validation_error("export too large to restore")
    if not _is_empty(db, owner):
        raise conflict("restore only works into an empty account", {"reason": "account_not_empty"})

    # every exported id gets a fresh uuid (system categories map onto the seeded ones by name)
    id_map: dict[str, uuid.UUID] = {}
    existing_cats = {c.name: c.id for c in db.execute(select(Category).where(Category.owner_id == owner)).scalars()}
    for name in RESTORE_TABLES:
        for row in tables.get(name) or []:
            if not isinstance(row, dict) or "id" not in row:
                raise validation_error(f"bad row in {name}")
            if name == "categories" and row.get("name") in existing_cats:
                id_map[str(row["id"])] = existing_cats[row["name"]]
            else:
                id_map[str(row["id"])] = uuid.uuid4()

    counts: dict[str, int] = {}
    patches: list[tuple[Table, uuid.UUID, dict]] = []
    try:
        for name in RESTORE_TABLES:
            t = Base.metadata.tables[name]
            rows = tables.get(name) or []
            values = []
            for row in rows:
                if name == "categories" and row.get("name") in existing_cats:
                    continue
                out: dict[str, Any] = {}
                patch: dict[str, Any] = {}
                for col in t.c:
                    if col.name not in row or col.name in SECRET_COLUMNS:
                        continue
                    v = row[col.name]
                    if col.name == "owner_id":
                        v = owner
                    elif col.name == "id" or col.foreign_keys:
                        if v is not None:
                            mapped = id_map.get(str(v))
                            if mapped is None and col.foreign_keys:
                                if not col.nullable:
                                    raise validation_error(f"{name}.{col.name} points at a missing row")
                                v = None
                            else:
                                v = mapped
                    else:
                        v = _coerce(col, v)
                    if v is not None and _forward_ref(name, col):
                        patch[col.name] = v
                        v = None
                    out[col.name] = v
                out["owner_id"] = owner
                if name == "categories":
                    out["is_system"] = False
                values.append(out)
                if patch:
                    patches.append((t, out["id"], patch))
            if values:
                db.execute(t.insert(), values)
            counts[name] = len(values)
        for t, row_id, patch in patches:
            db.execute(t.update().where(t.c.id == row_id).values(**patch))
        prefs = (payload.get("tables") or {}).get("profiles") or []
        if prefs and isinstance(prefs[0], dict):
            prof = db.execute(select(Profile).where(Profile.owner_id == owner)).scalar_one_or_none()
            if prof is not None:
                for k in ("display_name", "locale", "timezone", "preferences"):
                    if prefs[0].get(k) is not None:
                        setattr(prof, k, prefs[0][k])
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"status": "restored", "counts": counts}


# ---------------- deletion / purge ----------------
def purge_owner(db: Session, owner: uuid.UUID) -> None:
    """Delete every row belonging to ``owner``: all owned tables, the user, identities, tokens and codes."""
    email = db.execute(select(User.email).where(User.id == owner)).scalar()
    subjects = list(db.execute(select(AuthIdentity.subject).where(
        AuthIdentity.user_id == owner, AuthIdentity.provider.in_(("email", "phone")))).scalars())
    for t in reversed(_owned_tables()):
        db.execute(delete(t).where(t.c.owner_id == owner))
    # someone else's group this person had joined: keep the group's ledger intact, but the member no longer
    # points at a deleted login (becomes a name-only placeholder)
    db.execute(text("UPDATE group_members SET user_id = NULL, status = 'active' WHERE user_id = :o"), {"o": owner})
    db.execute(text("UPDATE group_invites SET accepted_by_user_id = NULL WHERE accepted_by_user_id = :o"), {"o": owner})
    db.execute(delete(RefreshToken).where(RefreshToken.user_id == owner))
    db.execute(delete(UserIdentity).where(UserIdentity.user_id == owner))
    db.execute(delete(AuthIdentity).where(AuthIdentity.user_id == owner))
    targets = {*subjects, *([email] if email else [])}
    if targets:
        db.execute(delete(AuthCode).where(AuthCode.email.in_(targets)))
    db.execute(delete(User).where(User.id == owner))


def purge_due(db: Session, now: Optional[datetime] = None, batch: int = 50) -> int:
    """Purge accounts whose scheduled deletion date has passed. Idempotent; returns accounts purged."""
    now = now or datetime.now(timezone.utc)
    purged = 0
    while True:
        owners = list(db.execute(select(DeletionRequest.owner_id).where(
            DeletionRequest.status == "scheduled", DeletionRequest.scheduled_for <= now)
            .distinct().limit(batch)).scalars())
        if not owners:
            return purged
        for owner in owners:
            purge_owner(db, owner)
            db.commit()
            purged += 1
            log.info("purged account %s (scheduled deletion)", owner)
        if len(owners) < batch:
            return purged


def run_startup_purge() -> None:
    """Called from the app lifespan: never blocks startup on failure."""
    from connections import SessionLocal

    try:
        with SessionLocal() as db:
            db.execute(text("select 1"))
            n = purge_due(db)
            if n:
                log.info("startup purge removed %d account(s)", n)
            from .attachments import purge_expired

            files = purge_expired(db)
            db.commit()
            if files:
                log.info("startup purge removed %d expired attachment(s)", files)
    except Exception as exc:  # pragma: no cover - db unavailable at boot
        log.warning("startup purge skipped: %s", exc)
