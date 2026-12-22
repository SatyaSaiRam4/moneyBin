import os

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from config import DATABASE_URL


def _env_int(name: str, default: int, lo: int, hi: int) -> int:
    try:
        return max(lo, min(hi, int(os.getenv(name, "").strip() or default)))
    except ValueError:
        return default


# Sized for Render FREE (one small worker) + Supabase FREE session pooler (few connections shared by both
# servers): each server keeps at most DB_POOL_SIZE + DB_MAX_OVERFLOW connections (3 + 2 = 5, so two servers
# use at most 10). pool_recycle drops connections the pooler may already have closed while the service slept;
# pool_pre_ping catches the rest. See docs/OPTIMISATION.md.
POOL_SIZE = _env_int("DB_POOL_SIZE", 3, 1, 20)
MAX_OVERFLOW = _env_int("DB_MAX_OVERFLOW", 2, 0, 20)
POOL_RECYCLE_S = _env_int("DB_POOL_RECYCLE", 300, 30, 3600)
POOL_TIMEOUT_S = _env_int("DB_POOL_TIMEOUT", 20, 1, 120)

engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_size=POOL_SIZE,
    max_overflow=MAX_OVERFLOW,
    pool_recycle=POOL_RECYCLE_S,
    pool_timeout=POOL_TIMEOUT_S,
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


class Base(DeclarativeBase):
    """Base class for all models. Alembic autogenerate reads Base.metadata."""


def get_db():
    """FastAPI dependency that yields a DB session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
