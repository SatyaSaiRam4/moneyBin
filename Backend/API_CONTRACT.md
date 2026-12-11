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

# Accuracy, data integrity & privacy (v1 additions)

Migration `bb3c01971c4b` (down_revision `b6865b828bba`): `transactions.client_id` (unique per owner when set) + `transactions.transfer_review`; `settlement_allocations.manual`; `imports.error_message|source_type|account_id`; `obligations.counterparty_status|counterparty_note|counterparty_responded_at`; new tables `person_merges`, `share_links` (RLS on).

## Changes to existing endpoints (additive)
- `POST /v1/transactions` accepts optional `client_id` (8–100 chars, offline idempotency key). A retry with the same `client_id` returns the original transaction with **200** instead of creating another (first create = 201). Transaction gains `client_id|null` and `warnings: [str]`.
- `PATCH /v1/transactions/{id}`: manual settlements (made with `POST /obligations/{id}/settlements`) are **kept** when the edit leaves them valid (payment still successful, right direction, total ≤ amount); only automatic FIFO allocations are recomputed (with the amount left after manual ones). Invalid manual settlements are removed and explained in `warnings`.
- `POST /v1/imports`: multipart `file` may be `.csv` **or `.pdf`** (text-based statement; tables or text lines). Optional form fields `password` (protected PDFs; used in memory only, never stored) and `account_id` (statement account; used by reconciliation and set on created transactions). Missing/wrong PDF password → 400 `bad_request` with `details.reason` = `password_required` | `password_incorrect`. A file that cannot be parsed now returns **201** with `status:"failed"`, `error_message`, `rows: []` (confirm → 409). Import gains `error_message|null`, `source_type: "csv"|"pdf"`, `account_id|null`. PDF rows create transactions with `source:"pdf_import"`.
- Obligation gains `counterparty_status: null|"confirmed"|"disputed"` and `counterparty_note|null` (answers from a share link).
- `POST /v1/exports` also accepts `format:"pdf"` (type `person`) and `type:"all", format:"json"`; options `hide_notes`, `hide_gift_amounts` (pdf), `delivery: "inline"|"link"` (json).

## Statement reconciliation (A09)
| Method | Path | Notes |
|---|---|---|
| GET | /v1/reconciliation/statement/{import_id} | StatementReconciliation (below) |
| POST | /v1/reconciliation/statement/{import_id}/add | `{row_numbers:[int]}` (empty = all missing) → creates the missing rows as transactions; returns the new report + `created_count`. Rows not currently missing → 422. Import must be confirmed (409). |
| POST | /v1/reconciliation/flag | `{transaction_ids:[uuid]}` → sets `needs_review` → `{flagged:int}` |
| GET | /v1/reconciliation/statements | `?limit=10` → `{items:[{import_id, filename, status, account_id, created_at, period, summary, gap_count}]}` (confirmed imports, newest first) |

StatementReconciliation:
```
{import_id, filename, status, account_id|null, created_at,
 period: {from:"YYYY-MM-DD", to:"YYYY-MM-DD"} | null,
 summary: {statement_rows, matched, missing_in_app, missing_in_statement, amount_mismatches,
           statement_in_paise, statement_out_paise, app_in_paise, app_out_paise},
 matched: [{row_number, transaction_id}],
 missing_in_app: [{row_number, data: ImportRowData}],
 missing_in_statement: [Transaction],
 amount_mismatches: [{row_number, data, transaction: Transaction, difference_paise}]}   // statement − app
```
Ledger compared = successful, non-merged transactions in the statement's IST date range; with `account_id` only that account's (plus rows created by the import), otherwise all except cash / wallet accounts. Match order: row's created transaction → same reference → duplicate link → same amount+direction ±1 day → similar counterparty ±1 day with a different amount (= mismatch).

## Transfer detection (A17) — suggestions only, user confirms
| Method | Path | Notes |
|---|---|---|
| GET | /v1/transfers/suggestions | `{items:[TransferSuggestion], total}` |
| POST | /v1/transfers/suggestions/confirm | `{transaction_ids:[uuid], kind:"self_transfer"|"card_payment"}` → `{transactions:[Transaction]}` |
| POST | /v1/transfers/suggestions/dismiss | `{transaction_ids:[uuid]}` → `{dismissed:int}` (not suggested again) |

TransferSuggestion: `{id, rule:"pair"|"own_account"|"wallet_topup"|"card_bill", suggested_kind, reason, confidence:"high"|"medium", transactions:[Transaction]}`. Rules: same amount out/in within 2 days between two different own accounts (or two different apps, no person); counterparty names an own account (label or last 4 digits); Paytm/PhonePe/Amazon Pay/MobiKwik wallet top-up; credit-card bill (CC / credit card / BillDesk / CRED + a credit-card account or "credit card" in the text). Last 365 days.

## Transaction health (A18)
`GET /v1/accuracy/health` →
```
{score: 0..100, grade:"excellent"|"good"|"fair"|"needs_attention", total_transactions,
 items:[{key, label, count, penalty, description, link:{screen:"Review", tab}}],
 explanation:[str], generated_at}
```
keys: `duplicates`, `reconciliation_gaps` (last 5 confirmed imports), `unknown_person`, `uncategorized`, `missing_notes`, `unmatched_refunds`, `transfer_suggestions`, `pending_too_long`. Score = 100 − Σ penalty (count-based penalties capped; uncategorised / missing notes scale with their share of all payments). `tab` values: `duplicates|statements|person|missing|refunds|transfers|pending`.

## Balances (A15)
`GET /v1/accounts/{id}/balance-history?from=YYYY-MM-DD&to=YYYY-MM-DD` (default last 90 days, max 2 years) →
`{account_id, label, type, opening_balance_paise, start_balance_paise, current_balance_paise, from, to, points:[{date, balance_paise, in_paise, out_paise}], note}`; balance = opening balance + successful non-merged transactions with this `account_id` (credit cards: out raises the balance owed).

## Person unmerge (B05)
- `POST /v1/persons/{id}/merge` now records the merge.
- `GET /v1/persons/{id}/merges` → `{items:[{id, kept_person_id, merged_person_id, merged_name, moved_transaction_count, moved_obligation_count, alias_count, created_at, undone_at, can_undo}]}` (not undone)
- `POST /v1/persons/{id}/unmerge` `{merge_id}` → `{kept_person_id, restored_person_id, moved_back_transactions}`: re-creates the merged person (same id, name, note, aliases), moves back its transactions/obligations that still point at the kept person, removes the aliases the merge added, re-runs automatic loan allocations. Twice → 409.

## Exports: person PDF (B10) and full JSON (F06)
- `POST /v1/exports {type:"person", person_id, format:"pdf", from?, to?, hide_notes?, hide_gift_amounts?}` → `{token, path:"/v1/exports/{token}", expires_at, filename, content_type:"application/pdf", includes:[str]}`.
- `POST /v1/exports {type:"all", format:"json"}` → the export document directly (`application/json`, attachment). With `delivery:"link"` → same link shape as above.
- `GET /v1/exports/{token}` — **no bearer** (the signed token is the credential, valid 10 min) → `application/pdf` / `application/json`; invalid/expired → 410 `gone`.
- PDF: header, totals (sent, received, net outgoing, outstanding both ways), loans & dues, history; UPI IDs masked, references never printed; `hide_notes` removes notes; `hide_gift_amounts` hides gift amounts and leaves them out of totals.
- Export document: `{format:"moneytrack-export", version:1, exported_at, owner_id, account:{id,email,name,email_verified,created_at,sign_in_methods}|null, counts:{table:int}, tables:{<table>:[row]}}` — every owned table; password/token/code hashes are never included.

## Restore (F07)
`POST /v1/account/restore` body = export document (≤ 25 MB) → `{status:"restored", counts:{table:int}}`. Only into an **empty** account (seeded system categories allowed), else 409 with `details.reason:"account_not_empty"`; wrong format → 422. All ids are re-generated; system categories map by name. Restored: accounts, categories, persons, aliases, imports(+rows), transactions(+splits, sources), obligations, allocations, budgets, goals, recurring, refunds, consents, profile preferences.

## Account deletion
- `DELETE /v1/account` → `{status:"scheduled"}` (unchanged); purge after 7 days.
- `GET /v1/account/deletion` → `{status:"none"|"scheduled", scheduled_for|null}`
- `POST /v1/account/cancel-deletion` → `{status:"cancelled"|"none", scheduled_for:null}`
- `POST /v1/account/delete-now {confirm:"DELETE"}` → `{status:"deleted"}` (anything else → 422)
- Purge deletes every owned row in every table plus `users`, `user_identities`, `refresh_tokens`, `auth_codes` (by email). Runs on backend startup (lifespan; idempotent, batches of 50). An unexpired access token of a deleted account gets 401 and never re-creates a profile.

## Settlement share links (B11)
- `POST /v1/persons/{id}/share-links` `{days?: 1..7}` → 201 `{id, person_id, state:"active", expires_at, created_at, response|null, response_note|null, responded_at|null, token, path:"/s/{token}", url}` (token shown once; only its hash is stored)
- `GET /v1/persons/{id}/share-links` → `{items:[ShareLink without token]}` with `state: "active"|"expired"|"revoked"`
- `DELETE /v1/share-links/{id}` → 204 (revoke)
- Public (no login, outside /v1): `GET /s/{token}` → read-only HTML: the person's open loans/dues with the owner and the net balance (no notes, references or UPI IDs). `POST /s/{token}/respond` form `action=confirm|dispute`, `note?` (≤500) → sets `response` on the link and `counterparty_status/note` on that person's open obligations (state is not changed). Expired/revoked/unknown → 410 page.

## Security
- Rate limits (in-memory token buckets, per process): `/v1/auth/*` 10/min per IP and per user; other `/v1/*` and `/s/*` 120/min per IP and per user → 429 `rate_limited`, `details.retry_after`, `Retry-After` header. IP = last `X-Forwarded-For` hop. `RATE_LIMIT_ENABLED=false` disables (tests).
- Body size: 6 MB (25 MB for `/v1/account/restore`) → 413 `payload_too_large`.
- Headers on every response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Strict-Transport-Security`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; `/v1/*` also `Cache-Control: no-store`; share pages send a strict `Content-Security-Policy`.
- New error codes: `rate_limited` (now general), `payload_too_large`, `gone`.
