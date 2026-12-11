# MoneyTrack API contract (v1)

Base URL: `https://moneybin.onrender.com` (prod). All endpoints under `/v1` except `/`, `/health`, `/db-check`.

## Conventions
- JSON, snake_case keys.
- Money is ALWAYS integer paise: field names end in `_paise` (e.g. `amount_paise: 500000` = ₹5,000). Currency field `currency` = `"INR"`.
- IDs are UUID strings. Timestamps are ISO-8601 UTC strings (`occurred_at`, `created_at`, `updated_at`). Clients display in Asia/Kolkata.
- Auth: `Authorization: Bearer <access_token from /v1/auth>`. The backend verifies its own JWT (see Authentication section) and uses `sub` as `owner_id`. Owner is never taken from the request body.
- Lists: `?limit=50&offset=0` → `{ "items": [...], "total": int, "limit": int, "offset": int }`.
- Errors: `{ "error": { "code": "not_found" | "validation_error" | "unauthorized" | "forbidden" | "conflict" | "bad_request", "message": str, "details": any } }` with matching HTTP status.
- Health: `GET /health` → `{status:"ok"}`; `GET /v1/ready` → `{status:"ready", database:"ok"}`.

## Enums
- `direction`: `out` | `in`
- `status`: `pending` | `success` | `failed` | `reversed` | `refunded`
- `kind`: `expense` | `income` | `self_transfer` | `loan_given` | `loan_taken` | `repayment_received` | `repayment_made` | `gift_given` | `gift_received` | `shared_expense` | `purchase` | `refund` | `investment` | `card_payment` | `fee` | `unclassified`
- `source`: `manual` | `notification` | `csv_import` | `pdf_import` | `sms`
- `app_source` (optional): `phonepe` | `gpay` | `paytm` | `bank` | `cash` | `other`
- `account.type`: `bank` | `wallet` | `cash` | `credit_card`
- `obligation.direction`: `receivable` (they owe me) | `payable` (I owe them)
- `obligation.state`: `open` | `settled` | `written_off` | `disputed`
- `budget.period`: `monthly` | `weekly`
- `alias_type`: `upi_id` | `name` | `phone` | `account`

## Resources (response shapes)

Account: `{id, type, label, masked_number|null, currency, opening_balance_paise, created_at}`

Category: `{id, name, icon|null, color|null, is_system: bool}`

Person: `{id, display_name, contact_ref|null, note|null, aliases: [Alias], created_at}`
Alias: `{id, alias_type, value, confirmed: bool}`

Transaction:
```
{id, account_id|null, person_id|null, person_name|null,
 amount_paise, currency, direction, kind, status,
 occurred_at, reference|null, counterparty_raw|null,
 note|null, source_memo|null, category_id|null, category_name|null,
 tags: [str], source, app_source|null, needs_review: bool,
 merged_into_id|null, splits: [{id, category_id, amount_paise, note}],
 created_at, updated_at}
```

PersonSummary (`GET /v1/persons/{id}/summary?from=&to=`):
```
{person: Person,
 total_sent_paise, total_received_paise, net_outgoing_paise,
 transaction_count,
 receivable_outstanding_paise,   // confirmed loans given - allocated repayments - write-offs
 payable_outstanding_paise,
 unclassified_count, unclassified_paise,
 by_kind: [{kind, direction, total_paise, count}],
 obligations: [Obligation]}
```
Only `status=success` transactions count. Net outgoing is NOT debt.

Obligation: `{id, person_id, person_name, direction, principal_paise, allocated_paise, outstanding_paise, due_date|null, state, note|null, origin_transaction_id|null, created_at}`

Dashboard (`GET /v1/dashboard?month=YYYY-MM`):
```
{period:{from,to}, income_paise, expense_paise, cash_flow_paise,
 budget_total_paise|null, budget_spent_paise, budget_remaining_paise|null,
 receivable_paise, payable_paise,
 top_categories:[{category_id, name, total_paise}],
 recent:[Transaction] (8),
 review_count, last_sync_at|null,
 daily_spend:[{date, total_paise}]}
```

Report (`GET /v1/reports?from=&to=&group_by=category|merchant|day|week|month`):
`{from, to, income_paise, expense_paise, rows:[{key, label, total_paise, count}]}`

Budget: `{id, name, period, category_id|null, category_name|null, limit_paise, spent_paise, alert_percent, created_at}`
Goal: `{id, name, target_paise, saved_paise, target_date|null, created_at}`

SafeToSpend (`GET /v1/safe-to-spend?available_paise=&essentials_paise=&savings_paise=&buffer_paise=`):
```
{available_paise, essentials_paise, obligations_paise, savings_paise, buffer_paise,
 remaining_days, safe_daily_paise, assumptions:[str]}
```
`safe_daily = max(0, available - essentials - obligations - savings - buffer) / max(1, remaining_days)` (integer division). `obligations_paise` = upcoming recurring items due this month not already paid + open payables due this month.

Recurring: `{id, name, amount_paise, cadence:"monthly"|"weekly"|"yearly", next_due, category_id|null, active}`
Refund: `{id, original_transaction_id, expected_paise, matched_transaction_id|null, state:"expected"|"received"|"partial"|"lost", note}`

ReviewInbox (`GET /v1/reconciliation`):
```
{missing_purpose:[Transaction], uncertain_person:[Transaction],
 duplicate_candidates:[{a:Transaction, b:Transaction, reason}],
 unmatched_refunds:[Refund], pending_too_long:[Transaction]}
```

Import: `{id, filename, status:"preview"|"confirmed"|"failed", row_count, error_count, duplicate_count, created_at, rows:[{row_number, data:{occurred_at, amount_paise, direction, counterparty_raw, reference, note}, error|null, duplicate_of_id|null}]}`

## Endpoints
| Method | Path | Body / notes |
|---|---|---|
| GET | /v1/me | `{user_id, email, profile:{locale, timezone, display_name, preferences}}` |
| PATCH | /v1/me | profile fields |
| GET/POST | /v1/accounts | POST `{type,label,masked_number?,opening_balance_paise?}` |
| PATCH/DELETE | /v1/accounts/{id} | |
| GET/POST | /v1/categories | system categories seeded per user on first access |
| GET | /v1/transactions | filters: `q, person_id, category_id, kind, direction, status, source, app_source, from, to, min_paise, max_paise, needs_review` sorted occurred_at desc |
| POST | /v1/transactions | `{amount_paise, direction, kind?, status?='success', occurred_at, account_id?, person_id?, person_name?, note?, category_id?, tags?, reference?, app_source?}` — if `person_name` given without `person_id`, create/find person by exact display_name. If kind is loan_given/loan_taken, auto-create obligation. If repayment_*, auto-allocate to oldest open obligation of that person (FIFO). |
| GET/PATCH/DELETE | /v1/transactions/{id} | PATCH any editable field; writes audit_event |
| PUT | /v1/transactions/{id}/splits | `[{category_id, amount_paise, note?}]` sum must equal amount |
| POST | /v1/transactions/merge | `{keep_id, merge_id}` → merge_id.merged_into_id = keep_id, sources moved |
| POST | /v1/transactions/{id}/unmerge | |
| POST | /v1/events/batch | `{events:[{event_key, source:"notification", app_source, package_name?, amount_paise, direction, counterparty_raw?, reference?, occurred_at, status?, parser_version}]}` → `{accepted:int, duplicates:int, transactions:[Transaction]}`; idempotent by (owner, event_key); dedup by reference, else same amount+direction+counterparty within 10 min creates `needs_review` duplicate candidate (not auto-merged) |
| GET/POST | /v1/persons | GET `?q=` |
| GET/PATCH/DELETE | /v1/persons/{id} | |
| POST | /v1/persons/{id}/aliases | `{alias_type, value, confirmed}` |
| POST | /v1/persons/{id}/merge | `{other_id}` moves transactions/aliases/obligations |
| GET | /v1/persons/{id}/summary | |
| GET | /v1/persons/{id}/transactions | paginated |
| GET/POST | /v1/obligations | POST `{person_id, direction, principal_paise, due_date?, note?, origin_transaction_id?}` filter `?person_id=&state=` |
| PATCH | /v1/obligations/{id} | state (write_off, dispute), due_date, note |
| POST | /v1/obligations/{id}/settlements | `{transaction_id, amount_paise}`; cannot exceed outstanding or transaction amount remaining |
| POST | /v1/imports | multipart `file` (CSV) + optional `mapping` JSON `{date, amount, debit, credit, description, reference}`; returns Import preview |
| GET | /v1/imports/{id} | |
| POST | /v1/imports/{id}/confirm | `{skip_rows:[int]}` creates transactions (source csv_import) |
| GET | /v1/reconciliation | ReviewInbox |
| GET | /v1/dashboard | |
| GET | /v1/reports | |
| GET/POST | /v1/budgets ; PATCH/DELETE /v1/budgets/{id} | |
| GET/POST | /v1/goals ; PATCH/DELETE /v1/goals/{id} | goals: POST /v1/goals/{id}/contribute `{amount_paise}` |
| GET | /v1/safe-to-spend | |
| GET/POST | /v1/refunds ; PATCH /v1/refunds/{id} | |
| GET/POST | /v1/recurring ; PATCH/DELETE /v1/recurring/{id} | |
| POST | /v1/exports | `{type:"person"|"transactions", person_id?, from?, to?, format:"csv"}` → `text/csv` response; UPI IDs masked |
| GET/POST | /v1/consents | `{scope:"notification_capture"|"analytics"|"ai", granted: bool, version}` |
| POST | /v1/devices | `{token, platform}` |
| POST | /v1/support | `{type:"missing_payment"|"bug"|"feedback"|"other", message, transaction_id?}` |
| DELETE | /v1/account | creates deletion_request, returns `{status:"scheduled"}` |

---

# Authentication (v1) — backend-owned (replaces Supabase Auth)

The backend issues its own tokens. Emails (verification / password reset codes) are sent via Brevo. Google SSO uses a Google ID token obtained on-device (Android Credential Manager) and verified server-side.

## Env vars (Render)
| Var | Use |
|---|---|
| `JWT_SECRET` | HS256 signing key for access tokens (≥32 random chars). If missing, server derives one from DATABASE_URL and logs a warning. |
| `GOOGLE_CLIENT_IDS` | Comma-separated Google OAuth client IDs accepted as ID-token audience. Optional `GOOGLE_WEB_CLIENT_ID` = the Web client ID the app passes to Google as serverClientId (defaults to first entry of GOOGLE_CLIENT_IDS). |
| `BREVO_API_KEY` | Brevo transactional email HTTP API (primary). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | SMTP fallback if Brevo API fails/missing. |
| `EMAIL_FROM` | Sender, `email@x.com` or `Name <email@x.com>` (must be a verified Brevo sender). |
| `SUPPORT_EMAIL` (optional) | Reply-to / shown in emails. |

## Tokens
- Access token: JWT HS256, `iss="moneytrack"`, `aud="moneytrack-app"`, `sub=<user uuid>`, `email`, `exp` = 15 min.
- Refresh token: opaque random (≥32 bytes, urlsafe), stored hashed (sha256) server-side, 60-day expiry, **rotated** on every refresh (old one revoked; reuse of a revoked token revokes the whole family).
- Token response (`TokenPair`): `{access_token, refresh_token, token_type:"bearer", expires_in: 900, user: AuthUser}`
- `AuthUser`: `{id, email, name|null, email_verified: bool, providers: ["password"|"google"], avatar_url|null}`

## Endpoints (all under /v1/auth, no bearer needed except /me and /logout-all)
| Method | Path | Body | Response |
|---|---|---|---|
| GET | /config | — | `{google_web_client_id: str|null, email_enabled: bool, password_min_length: 8}` |
| POST | /signup | `{email, password, name?}` | 201 `{status:"verification_sent", email}` (if email exists and verified → 409 conflict `email_taken`; if exists unverified → resend code, same 201) |
| POST | /verify-email | `{email, code}` | `TokenPair` (marks email verified) |
| POST | /resend-code | `{email, purpose:"verify_email"|"reset_password"}` | `{status:"sent"}` always (no user enumeration); 429 `rate_limited` if <60 s since last code |
| POST | /login | `{email, password}` | `TokenPair`; wrong creds → 401 `invalid_credentials`; unverified → 403 code `email_not_verified` (and a fresh code is sent); locked → 429 `rate_limited` |
| POST | /google | `{id_token}` | `TokenPair`; creates user or links to existing account with same verified email |
| POST | /password/forgot | `{email}` | `{status:"sent"}` always |
| POST | /password/reset | `{email, code, new_password}` | `TokenPair`; revokes all other refresh tokens |
| POST | /refresh | `{refresh_token}` | `TokenPair` (rotated) ; invalid → 401 |
| POST | /logout | `{refresh_token}` | `{status:"ok"}` |
| GET | /me | bearer | `AuthUser` |
| PATCH | /me | bearer `{name}` | `AuthUser` |
| POST | /password/change | bearer `{current_password, new_password}` | `{status:"ok"}` |

Rules: email normalized lowercase/trimmed; password ≥ 8 chars; codes are 6 digits, valid 10 min, max 5 wrong attempts then invalid; at most 1 code per 60 s per email+purpose; login lockout 15 min after 10 consecutive failures; passwords hashed with argon2id. Error codes add: `email_taken`, `email_not_verified`, `invalid_credentials`, `invalid_code`, `rate_limited`, `email_send_failed`.

Implementation notes (add-only, backend v1):
- HTTP statuses: `invalid_code` → 400; `email_taken` → 409; `email_not_verified` → 403; `invalid_credentials` → 401 (also for a rejected Google token); `rate_limited` → 429 with `details: {retry_after: seconds}`; `email_send_failed` → 503; bad/expired/reused refresh token → 401 `unauthorized`; password shorter than 8 → 422 `validation_error`.
- `POST /v1/auth/logout-all` (bearer) → `{status:"ok"}`, revokes every refresh token of the user.
- `POST /v1/auth/password/change`: for a Google-only account (no password yet) omit `current_password` to set one.
- `GET /v1/me` additionally returns `name` (users.name, else profile.display_name).
- Signup on an existing *unverified* email replaces its password (the latest signup wins; verification proves ownership). Google sign-in on an unverified email account clears that unverified password.

---

# AI assistant — "Ask MoneyTrack" (F12 / C08), Google Gemini

Architecture: deterministic + tool-calling. Gemini only picks read-only tools and phrases the answer; **all money is computed server-side** by the finance/analytics services and handed to the model as `*_paise` plus a preformatted `₹` string (Indian grouping). The answer is post-checked: sentences with ₹ amounts not present in tool data are removed; "paid … for <purpose>" claims whose purpose is not in tool data are cut; for purpose questions, payments without a recorded purpose are stated as **unknown** with an offer to add a note.

Tools (owner-scoped, read-only): `get_period_summary(from,to)`, `get_category_spend(category,from,to)`, `get_person_summary(name,from?,to?)` (fuzzy; returns `candidates` if ambiguous), `search_transactions(query,from,to,min_rupees,max_rupees,direction,limit≤20)`, `get_obligations(state)`, `get_budgets()`, `get_safe_to_spend()`, `get_recurring()`. Max 5 tool rounds, then one final call without tools.

Privacy: `/ai/ask` needs the latest consent with `scope:"ai"` to be `granted:true`. Sent to Gemini: the question (masked), up to 6 previous messages of the conversation, and tool results. Never sent: email, user id, transaction/person UUIDs (short refs `T1`/`P1` instead), references/UTRs, account numbers. UPI IDs (`sa****@okaxis`), phone numbers and long digit runs are masked. Free-text notes are sent only when the question is about purpose ("what for", "why", "purpose", …). History keeps at most 40 messages / 30 days per user and is deletable.

## Env vars (Render)
| Var | Use |
|---|---|
| `GEMINI_API_KEY` | Required for `/ai/ask`; missing → 503 `ai_unavailable`. |
| `GEMINI_MODEL` (optional) | Default `gemini-3.5-flash-lite`. REST `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, header `x-goog-api-key`. |
| `GEMINI_TIMEOUT` (optional) | Seconds per model request, default 20. |
| `AI_DAILY_LIMIT` (optional) | Questions per user per IST day, default 50. |

## Endpoints
| Method | Path | Body | Response |
|---|---|---|---|
| POST | /v1/ai/ask | `{question (1-500 chars), conversation_id?}` | `{conversation_id, message_id, answer, citations:[{type:"transaction"|"person"|"summary", id?, label, amount_paise?}], tools_used:[str], disclaimer, created_at}` |
| GET | /v1/ai/history | `?conversation_id=&limit=40` | `{items:[{id, conversation_id, role:"user"|"assistant", content, citations, tools_used, created_at}]}` oldest first |
| DELETE | /v1/ai/history | — | `{status:"ok", deleted:int}` (all of the user's AI messages) |
| GET | /v1/ai/suggestions | — | `{items:[str], consent_granted: bool, available: bool}` (contextual example questions; no model call) |
| GET | /v1/ai/insights | — | `{items:[{id, kind:"spend_change"|"top_category"|"upcoming_dues"|"owed_to_you"|"missing_purpose", title, body, amount_paise?, tone:"positive"|"neutral"|"warning", action?:{type:"reports"|"category"|"plan"|"person"|"review", id?}}], generated_at}` 3–5 deterministic cards, no model call, no consent needed |

Errors: 403 `consent_required` (`details:{scope:"ai"}`); 429 `rate_limited` (`details:{retry_after, limit}`); 503 `ai_unavailable` (no key, timeout, upstream error). Tables: `ai_messages`, `ai_usage` (counts only) — migration `c41a7e2d9f10`, RLS on.
