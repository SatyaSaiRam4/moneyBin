"""Password hashing with argon2id (argon2-cffi defaults follow RFC 9106 low-memory profile)."""

from __future__ import annotations

from functools import lru_cache

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_hasher = PasswordHasher()  # Type.ID by default

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 256



@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    """Verified against when the user has no password so that timing does not reveal it.
    Computed on first use, not at import: an argon2 hash costs ~80 ms and 64 MB, which slowed cold start."""
    return _hasher.hash("moneytrack-dummy-password")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    try:
        return _hasher.verify(password_hash or _dummy_hash(), password) and password_hash is not None
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False
