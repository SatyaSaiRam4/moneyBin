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
app/auth.py          access-token verification (own JWT, then legacy Supabase), current_user, profile seeding
app/routers/auth.py  /v1/auth/* (signup, codes, login, Google, phone, refresh, password reset, reauth, identities)
app/routers/devices.py /v1/devices (Your phones, capture ownership)
app/errors.py        error shape {"error": {code, message, details}}
app/services/        finance.py (pure money rules), ledger.py (obligations/FIFO),
                     csv_import.py, analytics.py, transactions.py, common.py,
                     passwords.py (argon2id), tokens.py (JWT + refresh rotation),
                     email.py (Brevo API / SMTP), google_auth.py (ID-token check)
                     cart_math.py (Smart Cart money rules), barcodes.py (GTIN checks),
                     product_lookup.py (Open Food Facts proxy + cache)
app/routers/         endpoint modules
alembic/             migrations (3b3493e3ef84 initial, b6865b828bba auth tables, 5e1f0b7c9a21 identities + phones)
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

To call the API locally without a token, start the server with `ALLOW_DEV_AUTH=true` and send `X-Dev-User: <any uuid>`:

```bash
curl -H "X-Dev-User: 11111111-1111-1111-1111-111111111111" localhost:8000/v1/me
```

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Postgres URL. `postgres://` and `postgresql://` are rewritten to use psycopg 3. |
| `JWT_SECRET` | strongly recommended | HS256 key for access tokens (32+ random characters, e.g. `python -c "import secrets;print(secrets.token_urlsafe(48))"`). If unset, a key is derived from `DATABASE_URL` and a warning is logged. Changing it signs everyone out of their access tokens (refresh tokens keep working). |
| `BREVO_API_KEY` | yes, for email (or SMTP) | Brevo transactional email HTTP API key. Tried first. |
| `EMAIL_FROM` | yes, for email | Sender, `you@domain` or `MoneyTrack <you@domain>`. Must be a verified Brevo sender. The name defaults to `MoneyTrack`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | no | SMTP fallback when Brevo fails or is not set. Port 465 uses implicit TLS, anything else uses STARTTLS (default 587). Render free instances may block outbound SMTP, which is why the HTTP API comes first. |
| `SUPPORT_EMAIL` | no | Reply-To and help line in emails. |
| `GOOGLE_CLIENT_IDS` | yes, for Google sign-in | Comma-separated OAuth client IDs accepted as the ID token `aud` (the Web client ID, plus Android client IDs if tokens are minted for them). |
| `GOOGLE_WEB_CLIENT_ID` | no | Web client ID returned by `/v1/auth/config` for the app to use as `serverClientId`. Defaults to the first `GOOGLE_CLIENT_IDS` entry. |
| `SUPABASE_URL` | no (legacy) | Still accepted: ES256/RS256 Supabase tokens are verified against `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`. |
| `SUPABASE_JWT_SECRET` | no (legacy) | Legacy Supabase HS256 secret (audience `authenticated`). |
| `ALLOW_DEV_AUTH` | no (default off) | Set to `true` to accept an `X-Dev-User: <uuid>` header in place of a JWT. **Never enable this in production.** |
| `CORS_ORIGINS` | no (default `*`) | A comma-separated list of allowed origins. |
| `PRODUCT_LOOKUP_ENABLED` | no (default `true`) | Smart Cart barcode lookup through Open Food Facts. `false` → `GET /v1/products/{code}` answers `lookup:"disabled"` and makes no outbound calls (manual entry still works). |
| `OFF_BASE_URL` | no (default `https://world.openfoodfacts.org`) | Open Food Facts base URL (e.g. the staging server for testing). Only the barcode is sent. No API key is needed. |
| `SMS_PROVIDER` | no (default off) | Phone sign-in codes: `msg91`, `twilio`, or `console` (dev only, works only with `ALLOW_DEV_AUTH=true`, logs the code). Unset / incomplete keys → phone sign-in answers 503 `phone_not_configured` and `/v1/auth/config` reports `phone_enabled: false`. No paid service is used until keys are set. |
| `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, `MSG91_SENDER_ID` | for `SMS_PROVIDER=msg91` | MSG91 OTP flow API. The template must be DLT-approved with an OTP variable. Sender id optional. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` or `TWILIO_MESSAGING_SERVICE_SID` | for `SMS_PROVIDER=twilio` | Twilio Messages API. |
| `PRODUCT_LOOKUP_PER_MIN` | no (default `30`) | Per-user barcode lookups per minute before 429 `rate_limited`. |

With no email provider configured, signup, resend and password reset return 503 `email_send_failed`; `GET /v1/auth/config` reports `email_enabled: false`.

On first access for a user, the backend creates a profile and seeds 16 system categories.

## Authentication

The backend owns accounts (see the Authentication section of `API_CONTRACT.md`). `users.id` is the `owner_id` of every user-owned row.

- Email + password: `POST /v1/auth/signup` emails a 6-digit code; `POST /v1/auth/verify-email` returns a token pair. Passwords are hashed with argon2id.
- Google: the app gets an ID token on-device and posts it to `/v1/auth/google`. The token's signature, expiry, issuer, `aud` (must be in `GOOGLE_CLIENT_IDS`) and `email_verified` are checked. Accounts are matched by Google subject, then by email (linking), else created.
- Access tokens: HS256 JWT, `iss=moneytrack`, `aud=moneytrack-app`, 15 minutes. Refresh tokens: random, stored as sha256, 60 days, rotated on every use. Reusing a rotated token revokes its whole family. Password reset revokes all refresh tokens.
- Codes: stored as HMAC-SHA256 (peppered with a key derived from `JWT_SECRET`), valid 10 minutes, 5 wrong tries, one per 60 s per email and purpose. Forgot/resend answer the same for unknown emails.
- Login lockout: 10 consecutive wrong passwords lock the account for 15 minutes (429 `rate_limited`).
- Linked sign-in ways (Phase 1B): `auth_identities` holds every Google account / email / phone of a profile, globally unique. Google sign-in finds the profile by Google `sub`, then by a verified email, else creates a new profile. Profiles are never merged. Phone codes use the same code machinery (HMAC, 10 min, 5 tries, 60 s resend, plus 5 per hour per number). A phone code alone does not open a profile that also has a verified Google account / email (second factor, or a 7-day cooling-off recovery).
- Recent auth: sign-ins stamp `rat` in the access token; unlink / make primary / link / remove phone / capture switch / account deletion / full export need it within 5 minutes (`POST /v1/auth/reauth`). With `X-Dev-User`, requests count as recent unless `X-Dev-Stale-Auth: true`.
- Phones: `X-Device-Install-Id` on sign-in authorizes the phone and ties the session to it; `DELETE /v1/devices/{id}` signs it out. Payment capture on a phone belongs to one profile.
- `current_user` accepts `X-Dev-User` when `ALLOW_DEV_AUTH=true`, otherwise a bearer token: ours first, then legacy Supabase tokens.

## Migrations

```bash
myenv/bin/alembic upgrade head        # apply
myenv/bin/alembic downgrade base      # drop everything
myenv/bin/alembic revision --autogenerate -m "message"   # after model changes; review the file
```

The initial migration also enables Row Level Security on every table and creates no policies. This stops Supabase's public Data API from reading them. The backend connects as the table owner, so RLS does not apply to it.

The Render start command is `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`.

## Running two servers (failover)

The app talks to two identical Render services that share ONE database:
`https://moneybin.onrender.com` (usual) and `https://moneybin-d56a.onrender.com` (standby). The app tries the
one that worked last and switches to the other when it is down (`moneybin/src/api/serverPool.ts`); either
one alone is enough. To keep them interchangeable:

1. **Same environment variables on both services** (copy them all, byte for byte):
   `DATABASE_URL`, `JWT_SECRET`, `ATTACHMENTS_KEY`, `GOOGLE_CLIENT_IDS`, `BREVO_API_KEY`, `EMAIL_FROM`,
   `GEMINI_API_KEY` (+ `GEMINI_MODEL`, `AI_DAILY_LIMIT`), `PUBLIC_BASE_URL`, and anything else you set.
   - A different `JWT_SECRET` makes tokens from one server fail on the other (people get signed out).
   - A different `ATTACHMENTS_KEY` makes receipts / voice notes unreadable from the other server.
2. **Same start command** on both: `alembic upgrade head && uvicorn main:app --host 0.0.0.0 --port $PORT`.
   Migrations take a Postgres advisory lock (`alembic/env.py`), so if both start together one migrates and
   the other waits, then finds nothing to do.
3. **Database connections:** each server keeps up to 10 connections (`pool_size=5` + `max_overflow=5`), so two
   use up to 20 of the Supabase pooler's limit.
4. Some things are per server, not shared: the in-memory rate limiter (each server counts separately, so the
   effective limit is doubled) and the startup clean-up job (it only deletes expired rows, so running it on
   both is harmless).
5. Group invite links use `PUBLIC_BASE_URL` (keep it the same on both). The Android app opens invite links
   from either host.
6. Render's free plan sleeps idle services (~50 s to wake). The app pings both when it opens so the standby is
   warm. Fail-over happens on a connection failure or the hosting layer's 502/503/504 (a stopped or waking
   service); never on the API's own errors, so a request is not run twice.

## Tests

```bash
myenv/bin/python -m pytest -q
```

- `tests/test_finance.py` contains pure unit tests for the money rules, the CSV parser and UPI masking.
- `tests/test_auth.py` covers the auth flows with real tokens. Outgoing email is monkeypatched to capture codes, Google verification is faked, and created users, codes and tokens are deleted afterwards.
- `tests/test_cart_math.py` runs the shared Smart Cart vectors (`tests/fixtures/cart_vectors.json`, also used by the app's jest suite). `tests/test_carts.py` covers carts, sync, payment linking and duplicate prevention; Open Food Facts is replaced by an `httpx.MockTransport` (no network).
- `tests/test_api.py` contains API tests. They use FastAPI's TestClient and run against the database in `DATABASE_URL` with `ALLOW_DEV_AUTH=true`. Each test uses fresh random owner UUIDs. All rows for those owners are deleted at teardown.
- Run the migrations before running the tests. Use a database dedicated to this app.

## Key rules (see `app/services/finance.py`)

- Only transactions with `status == success` and `merged_into_id IS NULL` count toward totals.
- A person's `net_outgoing` is sent minus received. It is not a debt figure.
- `loan_given` creates a receivable obligation and `loan_taken` creates a payable one. Repayments are allocated FIFO to that person's oldest open obligation. Any excess stays unallocated.
- Expense excludes self transfers, loans, repayments, investments and card payments. A refund (kind `refund`, direction `in`) reduces expense in the period it arrives.
- Notification events are idempotent per `event_key`. An event whose reference matches an existing transaction is added as a source of that transaction. An event with the same amount, direction and counterparty within ±10 minutes of another becomes a `needs_review` duplicate candidate. It is never merged automatically.
- CSV import accepts files of up to 5 MB and recognises common column names from Indian banks. Preview flags rows that duplicate an existing transaction, matched by reference or by IST date, amount and direction. Confirm skips those rows, so importing the same file twice creates nothing new.
