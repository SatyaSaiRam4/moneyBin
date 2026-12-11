"""API tests run against the configured DATABASE_URL using random owner ids.

Every test gets fresh owner UUIDs and all rows for those owners are deleted afterwards.
"""

import os
import sys
import uuid

import pytest

os.environ["ALLOW_DEV_AUTH"] = "true"
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")  # test_security enables it explicitly
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import text  # noqa: E402

from connections import Base, engine  # noqa: E402
import main  # noqa: E402


class UserClient:
    def __init__(self, client: TestClient, owner: uuid.UUID):
        self.c = client
        self.owner = owner
        self.headers = {"X-Dev-User": str(owner)}

    def _call(self, method, path, **kw):
        headers = {**self.headers, **kw.pop("headers", {})}
        return self.c.request(method, path, headers=headers, **kw)

    def get(self, path, **kw):
        return self._call("GET", path, **kw)

    def post(self, path, **kw):
        return self._call("POST", path, **kw)

    def patch(self, path, **kw):
        return self._call("PATCH", path, **kw)

    def put(self, path, **kw):
        return self._call("PUT", path, **kw)

    def delete(self, path, **kw):
        return self._call("DELETE", path, **kw)


@pytest.fixture(scope="session")
def client():
    with TestClient(main.app) as c:
        yield c


def _cleanup(owner: uuid.UUID):
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            if "owner_id" in table.c:
                conn.execute(text(f'DELETE FROM "{table.name}" WHERE owner_id = :o'), {"o": owner})


@pytest.fixture
def make_user(client):
    owners = []

    def _make() -> UserClient:
        owner = uuid.uuid4()
        owners.append(owner)
        return UserClient(client, owner)

    yield _make
    for o in owners:
        _cleanup(o)


@pytest.fixture
def user(make_user):
    return make_user()
