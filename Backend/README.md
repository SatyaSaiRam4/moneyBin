# MoneyTrack backend (FastAPI)

The API for MoneyTrack, an Indian personal money manager. `API_CONTRACT.md` defines it.
All money values are integer paise. Timestamps are stored and returned in UTC. Month and day boundaries are computed in Asia/Kolkata.

## Layout

```
main.py              FastAPI app (/, /health, /db-check; every API route is under /v1)
config.py            loads DATABASE_URL (.env locally, Render env in prod)
connections.py       engine, SessionLocal, Base, get_db
app/models.py        SQLAlchemy models (each user table has owner_id)
app/schemas.py       Pydantic v2 request/response models
app/auth.py          Supabase JWT verification, current_user, profile and category seeding
app/errors.py        error shape {"error": {code, message, details}}
app/services/        finance.py (pure money rules), ledger.py (obligations/FIFO),
                     csv_import.py, analytics.py, transactions.py, common.py
app/routers/         endpoint modules
alembic/             migrations (initial revision 3b3493e3ef84)
tests/               pytest suite
```

## Setup

```bash
cd Backend
python3.12 -m venv myenv
myenv/bin/pip install -r requirements.txt
# create .env containing DATABASE_URL=postgresql://... (Supabase session pooler)
myenv/bin/alembic upgrade head
ALLOW_DEV_AUTH=true myenv/bin/uvicorn main:app --reload
```

To call the API locally without a Supabase token, start the server with `ALLOW_DEV_AUTH=true` and send `X-Dev-User: <any uuid>`:

```bash
curl -H "X-Dev-User: 11111111-1111-1111-1111-111111111111" localhost:8000/v1/me
```

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Postgres URL. `postgres://` and `postgresql://` are rewritten to use psycopg 3. |
| `SUPABASE_URL` | one of these two | e.g. `https://xyz.supabase.co`. Tokens signed with ES256 or RS256 are verified against `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`. The keys are cached. |
| `SUPABASE_JWT_SECRET` | one of these two | The legacy HS256 JWT secret. Tokens signed with HS256 are verified with it. The audience must be `authenticated`. |
| `ALLOW_DEV_AUTH` | no (default off) | Set to `true` to accept an `X-Dev-User: <uuid>` header in place of a JWT. **Never enable this in production.** |
| `CORS_ORIGINS` | no (default `*`) | A comma-separated list of allowed origins. |

On first access for a user, the backend creates a profile and seeds 16 system categories.

## Migrations

```bash
myenv/bin/alembic upgrade head        # apply
myenv/bin/alembic downgrade base      # drop everything
myenv/bin/alembic revision --autogenerate -m "message"   # after model changes; review the file
```

The initial migration also enables Row Level Security on every table and creates no policies. This stops Supabase's public Data API from reading them. The backend connects as the table owner, so RLS does not apply to it.

The Render start command is `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`.

## Tests

```bash
myenv/bin/python -m pytest -q
```

- `tests/test_finance.py` contains pure unit tests for the money rules, the CSV parser and UPI masking.
- `tests/test_api.py` contains API tests. They use FastAPI's TestClient and run against the database in `DATABASE_URL` with `ALLOW_DEV_AUTH=true`. Each test uses fresh random owner UUIDs. All rows for those owners are deleted at teardown.
- Run the migrations before running the tests. Use a database dedicated to this app.

## Key rules (see `app/services/finance.py`)

- Only transactions with `status == success` and `merged_into_id IS NULL` count toward totals.
- A person's `net_outgoing` is sent minus received. It is not a debt figure.
- `loan_given` creates a receivable obligation and `loan_taken` creates a payable one. Repayments are allocated FIFO to that person's oldest open obligation. Any excess stays unallocated.
- Expense excludes self transfers, loans, repayments, investments and card payments. A refund (kind `refund`, direction `in`) reduces expense in the period it arrives.
- Notification events are idempotent per `event_key`. An event whose reference matches an existing transaction is added as a source of that transaction. An event with the same amount, direction and counterparty within ±10 minutes of another becomes a `needs_review` duplicate candidate. It is never merged automatically.
- CSV import accepts files of up to 5 MB and recognises common column names from Indian banks. Preview flags rows that duplicate an existing transaction, matched by reference or by IST date, amount and direction. Confirm skips those rows, so importing the same file twice creates nothing new.
