# MoneyTrack API contract (v1)

Health for uptime monitors: `GET` or `HEAD` `/health` -> `{"status":"ok"}`; `/db-check` -> `{"database":"connected"}` (503 `{"database":"unavailable"}`).

Base URL: `https://moneybin.onrender.com` (prod) and the identical standby `https://moneybin-d56a.onrender.com` (same database; the app fails over between them, see README "Running two servers"). All endpoints under `/v1` except `/`, `/health`, `/db-check`.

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
| POST | /v1/events/batch | `{events:[{event_key, source:"notification"|"sms"|"email"|"receipt", app_source, package_name?, amount_paise, direction, counterparty_raw?, reference?, occurred_at, status?, parser_version}]}` → `{accepted:int, duplicates:int, transactions:[Transaction]}`; idempotent by (owner, event_key); dedup by reference, else same amount+direction+counterparty within 10 min creates `needs_review` duplicate candidate (not auto-merged) |
| GET/POST | /v1/persons | GET `?q=` |
| GET/PATCH/DELETE | /v1/persons/{id} | |
| POST | /v1/persons/{id}/aliases | `{alias_type, value, confirmed}` |
| POST | /v1/persons/{id}/merge | `{other_id}` moves transactions/aliases/obligations |
| GET | /v1/persons/{id}/summary | |
| GET | /v1/persons/{id}/transactions | the full history with that person, see "Person timeline" below |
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

---

# Groups, shared expenses & household (E01–E07, B12)

Migration `a4d972aff975` (tables `groups`, `group_members`, `group_expenses`, `group_expense_parts`, `group_settlements`, `group_invites`, `group_activity`, `group_shared_transactions`; RLS on, no policies).

## Authorization
- A group is visible only to callers with an **active** `group_members` row (`user_id` = caller). Everyone else gets **404 `not_found`** on every group endpoint (no existence leak).
- Roles: `owner` (creator) | `admin` | `member`. Any member: view, add expenses, confirm/dispute their share, record payments they are part of, share their own transactions (family). Expense creator or owner/admin: edit/delete an expense. Owner/admin: edit/archive the group, add/remove members, create invites, record payments between others. Owner only: change roles, invite admins. Violations → **403 `forbidden`**.
- Archived groups are read-only: writes → 409 `conflict`.
- Members are either registered users (`is_registered: true`) or placeholders (name only, optional `person_id` = the creator's Person; `person_id` is only returned to the creator).

## Shapes
Group: `{id, name, type: "roommates"|"trip"|"event"|"family"|"other", icon_letter, currency:"INR", simplify_debts, monthly_budget_paise|null, person_id|null, archived, archived_at|null, my_member_id, my_role, my_balance_paise, member_count, expense_count, total_spend_paise, pending_confirmation_count, members:[Member], created_at, updated_at}`

Member: `{id, display_name, role, status:"active"|"removed", is_registered, is_me, person_id|null, joined_at|null, balance_paise}` — balance > 0: is owed; < 0: owes.

GroupExpense: `{id, group_id, description, category_name|null, amount_paise, currency, occurred_at, split_method:"equal"|"exact"|"percent"|"shares", note|null, transaction_id|null (creator only), created_by_member_id, created_by_name, status:"confirmed"|"pending"|"disputed", my_confirmation|null, my_owed_paise, my_paid_paise, can_edit, deleted, parts:[{member_id, member_name, paid_paise, owed_paise, split_value|null, confirmation:"pending"|"confirmed"|"disputed"|null, dispute_reason|null}], created_at, updated_at}`

Settlement: `{id, group_id, from_member_id, from_name, to_member_id, to_name, amount_paise, occurred_at, note|null, created_by_member_id, created_at}`

Balances: `{group_id, simplified, my_net_paise, members:[{member_id, display_name, is_me, paid_paise, owed_paise, settled_paid_paise, settled_received_paise, net_paise}], transfers:[{from_member_id, from_name, to_member_id, to_name, amount_paise}]}`

Invite: `{id, group_id, token, url:"moneytrack://join/{token}", web_url:"{PUBLIC_BASE_URL}/j/{token}", member_id|null, member_name|null, role:"admin"|"member", expires_at}`

## Split rules
- `splits: [{member_id, value?}]` — `equal`: value ignored (default: every active member); `exact`: paise, must sum to `amount_paise`; `percent`: basis points (100% = 10000), must sum to 10000; `shares`: non-negative integers, not all 0.
- Owed amounts always sum exactly to `amount_paise`: floor of the proportional share, then leftover paise one each by largest fractional remainder, ties by member order in the group (deterministic). Equal ₹100 / 3 → 33.34, 33.33, 33.33.
- `payers: [{member_id, amount_paise}]` (default: caller paid all) must sum to `amount_paise`. Multiple payers allowed.
- Confirmation: parts of registered members other than the author with `owed_paise > 0` start `pending`; the author's and placeholders' parts are `null`. Any edit resets those parts to `pending` (correction workflow). Disputed expenses still count in balances until corrected or deleted.

## E03 — personal share of group-linked transactions
`POST /groups/{id}/expenses` with `transaction_id` links one of the caller's outgoing, unmerged transactions (409 if already linked). Amount defaults to the transaction amount (must be ≤ it); the caller is the only payer. In `/dashboard`, `/reports`, budgets and safe-to-spend the transaction then counts as `T − A + S` (T transaction amount, A group expense amount, S caller's owed share) instead of T. Deleting the group expense restores T.

## Balances
Net per member = paid − owed + settlements paid − settlements received. `simplify=true` → greedy minimum transfers (largest debtor pays largest creditor, ≤ n−1 transfers); `false` → per-pair netted debts. Default = group's `simplify_debts`.

## Endpoints (all under /v1, bearer)
| Method | Path | Body / notes |
|---|---|---|
| GET | /groups | `?include_archived=false` → `[Group]` (not paginated) |
| POST | /groups | `{name, type?='other', icon_letter? (1–2 alnum, default first letter), simplify_debts?=true, monthly_budget_paise?, members?:[{display_name, person_id?}]}` → 201 Group (caller = owner) |
| GET/PATCH | /groups/{id} | PATCH (owner/admin) `{name?, type?, icon_letter?, simplify_debts?, monthly_budget_paise?|null, archived?: bool}` |
| POST | /groups/{id}/members | owner/admin `{display_name, person_id?}` → 201 Member (placeholder) |
| PATCH | /groups/{id}/members/{mid} | `{display_name?}` (self or admin), `{role?: "admin"|"member"}` (owner, registered members only) → Group |
| DELETE | /groups/{id}/members/{mid} | owner/admin removes (only owner removes admins), or self = leave (204). Owner can't be removed (400). Non-zero balance → 409 `details:{balance_paise}` |
| GET | /groups/{id}/expenses | `?limit&offset&include_deleted` → Page[GroupExpense] newest first |
| POST | /groups/{id}/expenses | `{description, amount_paise?, occurred_at?, category_name?, note?, split_method?='equal', splits?, payers?, transaction_id?}` → 201 |
| GET/PATCH/DELETE | /groups/{id}/expenses/{eid} | PATCH any of the create fields except transaction_id; DELETE soft-deletes (204) |
| POST | /groups/{id}/expenses/{eid}/confirm | → GroupExpense; 400 if your part needs no confirmation |
| POST | /groups/{id}/expenses/{eid}/dispute | `{reason}` → GroupExpense |
| GET | /groups/{id}/balances | `?simplify=true|false` → Balances |
| GET/POST | /groups/{id}/settlements | POST `{from_member_id, to_member_id, amount_paise, occurred_at?, note?}` (partial payments fine) → 201 |
| DELETE | /groups/{id}/settlements/{sid} | creator or owner/admin, soft delete (204) |
| POST | /groups/{id}/invites | owner/admin `{member_id?: placeholder to bind, role?='member'}` → 201 Invite. Token = signed (HMAC-SHA256 with JWT_SECRET) invite id, valid 14 days; bound invites are single-use |
| GET | /groups/invites/{token} | preview `{group_id, group_name, group_type, icon_letter, invited_by, member_name|null, member_count, expires_at, already_member}`; bad/revoked → 404, expired → 410 `invite_expired`, used → 409 |
| POST | /groups/join | `{token}` → Group (idempotent for existing members). Binds the caller to the invite's placeholder (keeps its history) or adds a new member |
| POST | /groups/shared-ledger | B12 `{person_id}` → 201 `{group, invite, created}`: 2-member group "Ledger with {name}" + invite bound to the person's placeholder; re-calling reuses the group with a fresh invite; 409 once they joined |
| GET | /groups/{id}/activity | Page[`{id, action, entity_type, entity_id, summary, actor_member_id, actor_name, details, created_at}`] newest first. Actions: group_created/updated/archived/unarchived, member_added/joined/removed/left/renamed, role_changed, invite_created, expense_added/updated (details.before/after)/deleted/confirmed/disputed, settlement_added/deleted, transaction_shared/unshared |
| GET | /groups/{id}/report | `?from&to` → `{group_id, from, to, total_spend_paise, expense_count, settlement_paise, disputed_count, by_member:[{member_id, display_name, paid_paise, owed_paise}], by_category:[{label, total_paise, count}]}` |
| GET | /groups/{id}/export | `?from&to` → `text/csv`: date,type,description,category,amount_inr,amount_paise,status, "<name> paid"…, "<name> share"…; then summary + balance rows. UPI IDs masked |
| GET | /groups/{id}/household | family only (else 400) `?month=YYYY-MM` → `{group_id, month, period_from, period_to, budget_paise|null, spent_paise, remaining_paise|null, group_expense_paise, shared_paise, by_member:[{member_id, display_name, total_paise}], items:[{id, transaction_id|null (own only), member_id, member_name, is_mine, amount_paise, direction, category_name|null, occurred_at, note|null (only if shared with note)}]}`. spent = group expenses in month + shared transactions' expense (not double-counting ones linked to a group expense) |
| POST | /groups/{id}/shared-transactions | family only `{transaction_id (own), include_note?=false}` → 201 item (re-post updates include_note). Transactions are private until shared |
| DELETE | /groups/{id}/shared-transactions/{transaction_id} | own rows only → 204 |

Public (no auth, outside /v1): `GET /j/{token}` → HTML page explaining how to install MoneyTrack with an "Open in MoneyTrack" (`moneytrack://join/{token}`) button; never shows group details; invalid signature → 404 page. Env `PUBLIC_BASE_URL` (default `https://moneybin.onrender.com`) builds `web_url`.

---

# Insights & planning (v1) — C05, D04, D05, D07, D09, D10, D12, D14–D18

Migration `811ee61edeea` (down_revision `b6865b828bba`): new tables `category_rules`, `planning_settings`, `insight_marks` (RLS on); new columns `accounts.current_balance_paise|balance_as_of`, `budgets.rollover`, `goals.goal_type|monthly_contribution_paise`, `recurring_items.type|principal_paise|tenure_months|start_date|counterparty_key`.

Rules: only `status=success`, non-merged transactions count; spending excludes self transfers, loans/repayments, investments and card payments. Every projection/inferred figure carries `is_estimate: true` and/or an `assumptions:[str]` list and must be shown as an estimate. Dates are Asia/Kolkata `YYYY-MM-DD`; ranges are `{from, to}` with `to` exclusive.

## Additions to existing shapes (add-only)
- Account: `current_balance_paise|null` (user-entered; credit card = amount owed), `balance_as_of|null`.
- Budget: `rollover: bool`, `carried_over_paise` (unused amount of the previous period when rollover is on; overspend never carries; 0 if the budget did not exist then), `effective_limit_paise = limit + carried_over`. POST/PATCH accept `rollover`. Budgets repeat every period (recurring by design).
- Goal: `goal_type: "savings"|"emergency"|"sinking_fund"`, `monthly_contribution_paise|null` (sinking-fund plan). POST/PATCH accept both.
- Recurring: `type: "bill"|"emi"|"card_bill"|"subscription"` (default `bill`), `principal_paise|null`, `tenure_months|null` (1–600), `start_date|null` (first EMI), `counterparty_key|null` (set when confirmed from a suggestion). POST/PATCH accept all but `counterparty_key`.
- `GET /v1/dashboard?period=month|salary_cycle` — `salary_cycle` uses the cycle containing today (or, with `month`, the cycle starting on that month's salary day); 422 if no `salary_day`.
- `POST/PATCH /v1/transactions` — when a category is set, the counterparty→category rule gets one confirmation (C05).

## Endpoints
| Method | Path | Notes / response |
|---|---|---|
| GET | /v1/category-rules | Page of `{id, counterparty_key, label, category_id, category_name, confirmations, last_confirmed_at}` |
| DELETE | /v1/category-rules/{id} | 204 |
| GET | /v1/transactions/{id}/category-suggestion | `CategorySuggestion {transaction_id, category_id|null, category_name|null, confidence 0–1, confirmations, total_confirmations, counterparty_key|null, basis|null}`; key = `person:<id>` if linked else normalized counterparty; confidence = top/total × n/(n+1) |
| GET | /v1/category-suggestions?limit= | `{items:[{transaction: Transaction, suggestion: CategorySuggestion}]}` uncategorized payments with a suggestion (one-tap accept = PATCH the transaction) |
| GET / PATCH | /v1/planning/settings | `{salary_day|null (1–31), use_salary_cycle, income_mode:"regular"|"irregular", emergency_months (1–24, default 6), current_period:{from,to}, period_type:"month"|"salary_cycle", detected_salary|null:{counterparty_key, label, typical_amount_paise, typical_day, months_seen, last_credit_on, confidence, note}}`. PATCH any of the 4 settings; `use_salary_cycle` needs `salary_day` (422). Salary detection = largest credit (income/unclassified) recurring in ≥2 months within ±20%, last ~6 months; labelled "Detected, not confirmed". |
| GET | /v1/forecast?available_paise=&period=month|salary_cycle | `{is_estimate, period, period_type, starting_balance_paise, balance_source:"user_entered"|"accounts"|"none", needs_balance, avg_daily_spend_paise (last 60 days, excl. recurring payees), scheduled_out_paise, scheduled:[{date, name, amount_paise (negative), source}], ending_balance_paise, lowest_balance_paise, runout_date|null, lasts_period, days:[{date, balance_paise, spend_paise, scheduled_paise, labels}], assumptions}` from today to end of period. Income is not projected. |
| GET | /v1/leaks | `{window_days:90, items:[{key, merchant, reason:"frequent_small"|"subscription"|"marked_avoidable", count, per_month_count, avg_amount_paise, monthly_cost_paise, yearly_cost_paise, last_at|null, verdict:"avoidable"|"fine"|null, note}], avoidable_monthly_paise, avoidable_yearly_paise, potential_monthly_paise, potential_yearly_paise, assumptions}`. Frequent small = same payee ≥4 times in a 30-day stretch, median ≤ ₹500; active `subscription` recurring items are listed for review. |
| POST | /v1/leaks/mark | `{key, verdict:"avoidable"|"fine"|null}` → 204 (null clears) |
| GET | /v1/recurring-suggestions | `{items:[{key, name, amount_paise, cadence, type, occurrences, last_paid_on, next_due, confidence, category_id|null, basis, cancellation_tip}]}` — same payee, amount ±10% of median, ≥3 times, weekly/monthly/yearly interval; excludes existing recurring items, dismissed keys and stale series |
| POST | /v1/recurring-suggestions/confirm | `{key, name?, amount_paise?, cadence?, type?, next_due?, category_id?}` → 201 Recurring; 404 if the key is not a current suggestion (unless name, amount and next_due are all given) |
| POST | /v1/recurring-suggestions/dismiss | `{key}` → 204 |
| GET | /v1/upcoming-dues?days=30 | `{days, items:[{source:"recurring"|"obligation", id, name, type:"bill"|"emi"|"card_bill"|"subscription"|"payable", amount_paise, due_date, days_left, overdue, cadence|null, remaining_installments|null, outstanding_estimate_paise|null}], total_paise, overdue_count}` — active recurring occurrences (EMIs stop after the last instalment) + open payables with a due date; overdue items included |
| GET | /v1/compare?period=month|salary_cycle|custom&month=&from=&to= | `{period_type, current:{from,to,income_paise,expense_paise}, previous:{…}, expense_change_paise, expense_change_percent|null, in_progress, rows:[{category_id|null, name, current_paise, previous_paise, change_paise, change_percent|null, top_merchant|null, sentence}], increases (top 3), decreases (top 3), sentences:[str]}` e.g. "Food up ₹2,300 (+38%), mainly Swiggy." |
| GET | /v1/emergency-fund | `{is_estimate, months, suggested_months:6, essential_monthly_paise, essential_basis:"essential_categories"|"all_spending"|"none", essential_categories, history:[{month, amount_paise}] (last 3 full months), target_paise, saved_paise, goal_id|null, progress, months_covered|null, assumptions}` |
| POST | /v1/emergency-fund | `{months?, saved_paise?}` → creates/updates the `emergency` goal (target = months × essentials); returns EmergencyFund |
| GET | /v1/income-baseline | `{is_estimate, income_mode, months:[{month, amount_paise}], lowest_income_paise, average_income_paise, commitments_monthly_paise, commitments:[{name, monthly_paise}], suggested_spending_budget_paise (= lowest − commitments), assumptions}` |
| PUT | /v1/accounts/{id}/balance | `{current_balance_paise|null, balance_as_of?}` → Account (null clears; as_of defaults to today) |
| GET | /v1/net-worth | `{assets:[Line], liabilities:[Line], total_assets_paise, total_liabilities_paise, net_worth_paise, assumptions}`; Line = `{label, kind:"account"|"goal"|"receivable"|"credit_card"|"payable"|"emi", amount_paise, basis:"manual"|"calculated", as_of|null, note|null, ref_id|null}`. Calculated account balance = opening + recorded flows on that account. No live balances. |
| GET | /v1/annual-summary?year= | `{year, income_paise, expense_paise, savings_paise, savings_rate|null, transaction_count, top_categories:[{id|null, name, total_paise, share, count}], top_merchants:[…], top_people:[{person_id, name, sent_paise, received_paise, count}], months:[{month, income_paise, expense_paise}] (12), biggest_month|null, lowest_month|null, biggest_expense|null:{transaction_id, label, amount_paise, occurred_at}, highlights:[str]}` |
| GET | /v1/budgets/alerts | `{items:[{budget_id, name, period, level:"near"|"exceeded", spent_paise, limit_paise (effective), percent, alert_percent, message}]}` — near = spent ≥ alert_percent of limit; exceeded = spent > limit. For in-app banners / local notifications. |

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
- Compression: answers of 1 KB or more are gzipped when the client sends `Accept-Encoding: gzip` (Android's HTTP stack does this by itself); photos, audio and PDFs are never re-compressed. List pages are capped at `limit` ≤ 200 (categories / category rules ≤ 500).

---

# Receipts & voice notes (v1 additions) — A16, C06, F14

Files are encrypted at rest (AES-256-GCM, random 96-bit nonce per file, AAD = `owner_id:attachment_id`). Key: `ATTACHMENTS_KEY` (base64, 32 bytes; `key_version` 2) or, if unset, HKDF-SHA256 from `JWT_SECRET` (`key_version` 1, warning logged). OCR and speech-to-text run **on the phone**; the server stores only the file plus the parsed fields/transcript the user kept. Migration `736136cd0b18` (table `attachments`, RLS on).

## Shape
`Attachment = {id, transaction_id|null, kind:"receipt"|"voice", mime_type, size_bytes, sha256, ocr_json|null, transcript|null, duration_ms|null, retention_months|null, retention_until|null, created_at}` (bytes are never in JSON).

`ocr_json` (set by the app, receipts only, ≤ 32 KB): `{total_paise|null, date:"YYYY-MM-DD"|null, merchant|null, gstin|null, items:[{name, amount_paise}], confidence:{total, date, merchant, items: 0..1}}` — the server reads `total_paise`, `date`, `merchant`.

## Limits & validation
- receipt: `image/jpeg|png|webp`, ≤ 2 MB uploaded. Stored shrunk: JPEG ≤ 1600 px (busy photos down to 1024 px), quality 70→50, ≤ ~250 KB, all EXIF/metadata removed (a small clean JPEG is kept byte for byte), plus an encrypted 320 px thumbnail. Images over 40 megapixels → 413 `file_too_large`; unreadable → 415. The returned `size_bytes`/`sha256`/`mime_type` describe the stored file. voice: `audio/mp4|m4a|aac`, ≤ 640 KB, ≤ 60 s (duration read from the MP4 `mvhd` box when present, else `duration_ms` is required). The app records 16 kHz / 32 kbps mono AAC (~240 KB a minute).
- Magic bytes must match the declared type → 415 `unsupported_media_type`. Too big → 413 `file_too_large` (`details.max_bytes`).
- Per-user quota `ATTACHMENTS_QUOTA_MB` (default 200 MB; 50 recommended on Supabase FREE) of stored bytes → 413 `quota_exceeded` `{used_bytes, quota_bytes, incoming_bytes}`.

## Endpoints
- `POST /v1/attachments` multipart: `file`, `kind`, `transaction_id?`, `transcript?` (voice), `duration_ms?`, `ocr_json?` (JSON string, receipt) → 201 Attachment. New files inherit the vault retention setting.
- `GET /v1/attachments?transaction_id=&kind=&limit=&offset=` → `[Attachment]` newest first (metadata only; `limit` ≤ 200).
- `GET /v1/attachments/{id}` → Attachment. Another user's id → 404 (everywhere).
- `POST /v1/attachments/{id}/link?variant=full|thumb` → `{url:"/v1/attachments/file/{token}", expires_in:300, mime_type, variant}`. `thumb` (receipts only) links the 320 px JPEG thumbnail for lists; voice notes always get the file.
- `GET /v1/attachments/file/{token}` — **no bearer** (signed token, 5 min) → decrypted bytes with the stored content type (thumbnail: `image/jpeg`; a row without a thumbnail yet serves the full photo), `Cache-Control: no-store`, `ETag` (content hash; `If-None-Match` → 304 without reading the file), `Content-Disposition: inline`. Invalid/expired → 410 `gone`; deleted file → 404.
- `PATCH /v1/attachments/{id}` `{transaction_id?, transcript?, ocr_json?, retention_months?: 3|6|12|24|null}` → Attachment.
- `DELETE /v1/attachments/{id}` → 204. `DELETE /v1/attachments?confirm=DELETE&kind=?` → `{deleted}` (delete all).
- `GET /v1/attachments/usage` → `{used_bytes, quota_bytes, count, by_kind:{receipt:{count,bytes}, voice:{count,bytes}}, retention_months|null, limits:{receipt_max_bytes, voice_max_bytes, voice_max_ms}}`.
- `PUT /v1/attachments/retention` `{retention_months: 3|6|12|24|null}` → `{retention_months, updated, deleted}` — vault-wide auto-delete: applied to every existing file (anything already past it is deleted) and to new uploads.
- Expired files (`retention_until` passed) are deleted at backend startup and lazily when the owner lists files.
- Deleting a transaction keeps its attachments (unlinked, `transaction_id` → null). Account purge deletes them. The JSON export includes attachment metadata/OCR/transcripts, not the file bytes; restore does not re-create attachments.

## Apply a receipt (A16)
`POST /v1/transactions/{id}/apply-receipt {attachment_id, use_amount?, use_date?, use_merchant?, amount_paise?, date?, merchant?, items?:[{name, amount_paise, category_id?}]}` → TransactionOut.
- Values default to the receipt's `ocr_json`; the optional fields carry user-corrected values. A requested value that is missing → 422 (nothing is invented).
- `use_amount` sets the amount; `use_date` sets the IST calendar day (time of day kept); `use_merchant` fills `counterparty_raw` and `note` only where empty.
- `items` replace the splits (one per item, `note` = item name). They must add up exactly to the (new) amount, else **400** `bad_request` with `details {amount_paise, items_total_paise, difference_paise}`. Changing the amount while splits exist without `items` → 422.
- The receipt gets linked to the transaction; a receipt linked to another transaction → 409. Audited as `apply_receipt`.

---

# Smart Cart / Shopping — REMOVED

Removed on the owner's request, 19 Dec 2026. The `/v1/carts*` and `/v1/products*` endpoints no longer exist (calls return 404), and the Open Food Facts lookup and its environment variables (`PRODUCT_LOOKUP_ENABLED`, `OFF_BASE_URL`, `PRODUCT_LOOKUP_PER_MIN`) are gone.

**Data is kept.** The tables `carts`, `cart_items`, `products`, `user_products`, `price_history` and the Alembic history that created them are untouched, so nobody's earlier rows are lost. The full export (F06) still includes any rows in those tables, restore re-creates them, and account purge deletes them.

---

# Phase 1A — bank SMS capture, bank accounts, merge/enrich, self-transfers

Migration `bf87171b1f0f` (revises `5e1f0b7c9a21`). Additive only. See `docs/CAPTURE.md` for the device pipeline.

## Events
- `POST /events/batch` — `EventIn` gains optional fields (old clients unchanged):
  `source: "notification"|"sms"`, `direction: "in"|"out"|"unknown"`, `sender_header` (DLT header, e.g. `AD-UNIONB`), `upi_id`, `bank_code` (`UNION SBI HDFC ICICI AXIS CANARA BOB KOTAK PNB IDFC FEDERAL YES INDUSIND PAYTM PHONEPE BHIM`), `bank_name`, `account_suffix` (3–6 digits), `balance_paise` (balance as reported in the SMS), `txn_at`, `channel` (`upi imps neft rtgs card atm netbanking cheque`), `kind_hint` (`salary refund reversal atm_withdrawal card_purchase interest`), `device`.
  `package_name` is the app that posted the notification (e.g. the SMS app); `app_source` stays the payment platform.
  Response adds `needs_review`, `skipped`, `new_accounts` (counts). Merged events count as `duplicates`.
- Ingest rules (in order):
  1. `event_key` idempotent per user.
  2. Account: matched on **(bank_code, account_suffix)** only. One confirmed match → assigned. Two or more confirmed → unassigned + `needs_review`. No match → one **pending** account is created (`prompt_state:"new"`, asked once). Rejected account or `tracking_enabled:false` → the event is kept (`skipped`) and no transaction is made; confirming / turning tracking on replays it.
  3. `direction:"unknown"` → kept as an *unsure* event (no transaction) until the user decides.
  4. Merge into an existing transaction only when: same normalized reference + same direction + same amount; **or** same direction + amount within **3 min**, compatible accounts, no conflicting reference, and a different capture channel (source + package). Never on amount alone; more than one candidate → new transaction flagged for review. Same reference with opposite direction = reversal/refund, a separate transaction.
  5. Merged sources enrich empty fields (counterparty, reference, upi_id, channel, account, pending→final status) and record what they filled (`transaction_sources.enriched_fields`).
  6. Cross-device: `transactions.ref_key = "<direction>:<REF>"` is unique per user (partial unique index `uq_transactions_owner_ref_key`).
  7. `kind_hint` refund/reversal on a credit → `kind:"refund"` (reduces spending). Failed / pending never count (unchanged `finance.counts`).
  8. Self-transfer: a debit on a confirmed own account + a credit of the same amount on a *different* confirmed own account within 30 min, exactly one candidate (a shared reference narrows candidates) → both legs `kind:"self_transfer"`, `transfer_review:"auto"`; both kept, excluded from income/expense. Weaker evidence stays a suggestion in `/transfers/suggestions`.
- **Multi-source capture** (`POST /events/batch`): `source` is one of `notification` (payment / bank app alert), `sms` (bank SMS), `email` (a bank transaction e-mail shown as a notification on the phone, parsed there) or `receipt` (text the user shared to the app). Every source is kept on the transaction (`sources[].source`, `package_name`); `transactions.source` follows the first capture. Only parsed fields are ever sent (no subject, body or raw text; extra keys are ignored and never stored). One payment seen through several sources is ONE transaction: same normalised reference first; otherwise same direction + amount inside the merge window on a different channel, with no conflicting reference, compatible account, **and no conflicting bank / account suffix**. Never on the amount alone. A new account is auto-confirmed only for `sms`; `email` / `receipt` / bank-app alerts leave a new account "pending" (asked once).
- **Review items**: `review_only:true` (`direction:"unknown"`, `amount_paise` optional) = a bank alert / shared receipt that was clearly about a transaction but too thin to read. Never a transaction. Without an amount: `source_events.state = "review"`, one `tracking_problem` notification (`evt:<id>:email_review`, keys `notif.email_review.title/body`, `entity_type:"source_event"`), counted in `needs_review`. With the amount printed: the normal *unsure* flow below (the answer in/out creates the transaction).
- `GET /events/unsure` → `{items:[{id, occurred_at, amount_paise, bank_name, account_suffix, counterparty_raw, reference, sender_header, created_at}]}`.
- `POST /events/unsure/{id}/resolve {direction:"in"|"out"}` → Transaction (409 if already handled). `POST /events/unsure/{id}/ignore` → 204.

## Accounts
- `Account` adds `bank_code, bank_name, masked_suffix, nickname, tracking_enabled, last_txn_at, reported_balance_paise, reported_balance_at` (as reported in the SMS — **not** a live balance), `confirmation_state: confirmed|pending|rejected`, `prompt_state: new|later|null`, `source_device, detected_at`.
- `GET /accounts?include_all=true` — default lists **confirmed** accounts only (pending / rejected only with `include_all`). Net worth, forecast and transfer suggestions use confirmed accounts only.
- `POST /accounts` and `PATCH /accounts/{id}` accept `bank_code, masked_suffix, nickname`; PATCH also `tracking_enabled`.
- `GET /accounts/detected` → `{items: Account[]}` pending accounts not yet asked about.
- `POST /accounts/{id}/decision {decision:"confirm"|"reject"|"later", nickname?}` → Account. Confirm assigns earlier unassigned captured payments with the same (bank, suffix) (only if unambiguous) and replays skipped events; reject stops future prompts; later hides the prompt (still listed).

## Transactions
- `Transaction` adds `upi_id`, `channel`, and `sources:[{id, source, app_source, reference, package_name, sender_header, created_at}]` (filled on `GET /transactions/{id}` only; `[]` elsewhere).
- `POST /transactions/{id}/sources/{source_id}/split` → `{kept, created}` — "These are different": the merged capture source becomes its own transaction and the fields it filled are cleared from the kept one. 409 if the payment has a single source or the source has no captured event.
# Phase 1B: linked sign-in ways, mobile codes, your phones, capture ownership, recent auth (v1 additions)

The existing `users` row is the **primary profile** (`users.id` = `owner_id` everywhere). Every way to sign in is a row in `auth_identities` (`provider` ∈ `google | email | phone`, `subject` = Google `sub` / lower-case email / E.164 phone, `verified_at`, `is_primary`, `added_at`, `last_used_at`). `(provider, subject)` is globally unique: one identity can never belong to two profiles. Profiles are **never merged** automatically.

## Changed shapes (add-only)
- `AuthUser` adds `phone: str|null` (primary verified phone). `email` may now be `null` (phone-only profile). `providers` lists `password`, `google`, `phone` (verified ones).
- `TokenPair` adds `new_profile: bool` (true when this sign-in created the profile).
- `GET /v1/auth/config` adds `phone_enabled: bool` and `phone_default_country: "+91"`. The app hides / disables phone sign-in when `phone_enabled` is false.
- Every sign-in endpoint (signup verify, login, google, phone, password reset) issues an access token with claim `rat` (recent-auth time). `/refresh` never does.
- Sign-in requests may send header **`X-Device-Install-Id: <uuid>`** (random UUID made on the phone, kept in secure store). The phone then becomes an authorized phone of the profile and the session is tied to it (so "remove phone" signs it out).

## Recent auth (sensitive actions)
Sensitive actions need a sign-in or re-check within **5 minutes**; otherwise **403 `reauth_required`** `details: {max_age_seconds: 300}`. Gated: unlink a sign-in way, make primary, link a new sign-in way (start), remove a phone, move capture from another profile, `DELETE /v1/account`, `POST /v1/account/delete-now`, full export (`POST /v1/exports` with `type:"all"`).

| Method | Path | Body | Response |
|---|---|---|---|
| POST | /v1/auth/reauth/send-code | bearer `{identity_id?}` | `{status:"sent", channel:"email"|"sms", hint}` (code to the given verified email/phone; default primary email, else primary phone) |
| POST | /v1/auth/reauth | bearer, ONE of `{password}` / `{code, identity_id?}` / `{google_id_token}` (a Google account linked to this profile) | `{access_token, token_type, expires_in:900, recent_auth_expires_in:300}` — replace the stored access token (refresh token unchanged) |

On the phone, the existing app lock / fingerprint can be asked first as a local gate; the server still needs the re-check above.

## Mobile number sign-in (6-digit SMS codes)
Numbers are normalised to E.164 (`+91` default for 10-digit numbers). Bad number → 422 `invalid_phone`. No SMS provider configured → **503 `phone_not_configured`** ("phone sign-in is not set up yet").

| Method | Path | Body | Response |
|---|---|---|---|
| POST | /v1/auth/phone/start | `{phone}` | `{status:"sent", phone:"+91…", phone_masked}` |
| POST | /v1/auth/phone/verify | `{phone, code}` | `TokenPair` (new number → new profile, `new_profile:true`), or **403 `second_factor_required`** (see below) |
| POST | /v1/auth/phone/second-factor/send-code | `{challenge}` | `{status:"sent", channel:"email", hint}` |
| POST | /v1/auth/phone/second-factor | `{challenge}` + ONE of `password` / `code` / `google_id_token` | `TokenPair` |
| POST | /v1/auth/phone/recovery | `{challenge}` | 202 `{status:"recovery_pending", available_at}` |

**Recycled-number protection.** Mobile numbers get reassigned. A phone code alone opens a profile only if the phone is that profile's only verified sign-in way. If the profile also has a verified Google account or email, `/phone/verify` answers 403 `second_factor_required` with `details: {challenge (10 min), methods: ["password"|"email_code"|"google"], email_hint, recovery_available_at|null, cooling_off_days: 7}`. The person proves one of those too, or starts a **7-day cooling-off** recovery (`/phone/recovery`; a notice is emailed). Any sign-in with the other identity during those 7 days cancels it. After it, the phone code alone works. A mobile code proves control of the SIM today. **It is not proof of bank-account ownership.**

Limits: 1 code / 60 s per number+purpose, at most 5 codes per number per hour (also for linking / re-check codes and second-factor emails), 5 wrong tries kill a code, codes live 10 min, stored as HMAC (linking / re-check codes are also bound to the profile that asked).

## Your sign-in ways (bearer)
`Identity`: `{id, provider:"google"|"email"|"phone", display, email|null, phone|null, verified, verified_at|null, is_primary, added_at, last_used_at|null, can_remove}`.

| Method | Path | Body | Response |
|---|---|---|---|
| GET | /v1/auth/identities | — | `{items: Identity[], has_password, phone_enabled}` |
| POST | /v1/auth/identities/google | `{id_token}` (recent auth) | 201 same list |
| POST | /v1/auth/identities/email/start | `{email}` (recent auth) | `{status:"sent", channel:"email", hint}` |
| POST | /v1/auth/identities/email/verify | `{email, code}` | 201 same list |
| POST | /v1/auth/identities/phone/start | `{phone}` (recent auth) | `{status, phone, phone_masked}` (503 `phone_not_configured` without a provider) |
| POST | /v1/auth/identities/phone/verify | `{phone, code}` | 201 same list |
| POST | /v1/auth/identities/{id}/primary | — (recent auth) | same list. Primary email becomes `users.email` |
| DELETE | /v1/auth/identities/{id} | — (recent auth) | same list; **409 `last_identity`** for the only verified way |

Errors: **409 `identity_in_use`** when the Google account / email / phone already belongs to another profile (also when a Google account's email is another profile's verified email). Ids of other profiles → 404. Signing in with an unrelated Google account opens that account's own (separate) profile.

## Your phones (authorized devices) and capture ownership (bearer)
`Device`: `{id, install_id|null, platform, model|null, name|null, token|null (push), first_seen_at, last_seen_at, authorized, capture_enabled, revoked_at|null, created_at, this_device, capture_owner:"this_profile"|"other_profile"|"none"}`. Send `X-Device-Install-Id` so `this_device` is set.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | /v1/devices | `{install_id?, platform, model?, name?, token?}` | 201 `Device`. First profile on a phone owns capture (`capture_enabled:true`); others get `capture_owner:"other_profile"`. A removed phone → 403 `device_revoked` unless the token was issued after the removal. Pre-1B `{token, platform}` still works |
| GET | /v1/devices | — | `Device[]` (removed phones last) |
| PATCH | /v1/devices/{id} | `{name}` | `Device` |
| DELETE | /v1/devices/{id} | — (recent auth) | `Device` (revoked: signed out, capture off; the row is kept) |
| POST | /v1/devices/{id}/capture | `{enabled, confirm_switch?}` | `Device`. Turning on while another profile owns capture on that phone → 409 `capture_bound_elsewhere` unless `confirm_switch:true` **and** recent auth |

`POST /v1/events/batch` adds optional `device_install_id` (or header `X-Device-Install-Id`) and `capture_owner_id`. If `capture_owner_id` ≠ the caller → 403 `capture_owner_mismatch`. If an install id is sent and that phone is not an authorized, not-removed phone of the caller → 403 `device_not_authorized`. (Requests without an install id, from older apps, are still accepted.)

**On the phone:** captured events are queued (encrypted) **tagged with the owning profile id**. Logout pauses upload but not capture: events keep queueing under the owner and upload only when that profile signs in again. Another profile on the same phone never uploads them.

Audit rows (`audit_events`): `auth_identity` link / unlink / make_primary / phone_recovery_*, `device` register / revoke / reauthorize / bind_capture / unbind_capture / capture_moved_away.

## Maya (voice assistant) — `/v1/maya/*`
Maya replaces "Ask" in the app. `/v1/ai/*` stays (history, suggestions, insights and the old `/ai/ask`). Maya chat turns are saved in the same short, deletable history (`GET/DELETE /v1/ai/history`). The `ai` consent is needed only when a turn actually goes to Gemini (`route:"llm"`); commands Maya understands herself (`route:"fast"|"local"|"clarify"`), warmup, direct proposals, confirm and cancel never call the model, count no quota and need no consent. See docs/MAYA.md §0.

`MayaProposal`: `{id, kind: "create_cash_transaction"|"correct_transaction"|"link_person"|"create_person"|"add_due"|"delete_transaction"|"record_repayment", summary, fields, expires_at}`. `fields` are structured (e.g. `amount_paise, direction, person_id|null, person_name, new_person, purpose, date, due_date, transaction_id, was_amount_paise, category_name`); the app builds the question in the user's language from them. `MayaAction` = `MayaProposal` + `{status: "proposed"|"done"|"cancelled"|"failed", result|null}` (`result`: `{transaction_id?, person_id?, obligation_id?}`).

| Method | Path | Body | Response |
|---|---|---|---|
| GET | /v1/maya/warmup | — (**no login**) | `{status:"ok", ai_available, provider, model|null, db_ms}`. The app fires it when Maya opens, so a sleeping Render instance wakes before the first question. Never calls the model |
| POST | /v1/maya/chat | `{text (1-500), conversation_id?, lang: "en"|"te"|"hi", context?: {transaction_id?}, client_turn_id? (8-64, new per user turn), stt?: {confidence?: 0..1, alternatives?: [{text, confidence?}]} (spoken messages only), choice?: {slot: "person"|"amount"|"amount_choice"|"direction"|"payment"|"count"|"heard", value}}` | `{conversation_id, message_id|null, reply, lang, citations: AiCitation[], proposals: MayaProposal[], navigate: {screen}|null, tools_used, fallback: {reason: "unavailable"|"unreachable"|"limit"|"timeout", offline_commands[]}|null, clarification: {slot, choices: [{label, value}]}|null, route: "fast"|"local"|"llm"|"clarify", intent, command: {type:"language", lang}|{type:"privacy", on}|{type:"stop"}|null, model|null, session_reset, timings: {backend_ms, total_ms, nlu_ms, tool_ms, llm_ms, llm_calls}, usage: {requests_today, request_limit, tokens_today, token_limit, plan, requests_remaining, tokens_remaining}, disclaimer}`. 403 `consent_required` only on a turn that needs the model; 404 when `context.transaction_id` is not the caller's. When the AI is off, unreachable, over the limit or past the deadline the answer is **200 with `fallback`** (never a 5xx). **`clarification`**: when something is ambiguous (two people, sound-alike amounts, a missing amount, two matching payments, low recognizer confidence on a change) the reply is ONE short question, `proposals` is empty, and nothing is executed; the app shows `choices` as buttons and re-sends the same `text` with `choice` set to the tapped `{slot, value}`. A spoken message must send `stt` so Maya can refuse to act on an uncertain recognition. `command` is for the app itself (apply language / privacy / stop) |
| POST | /v1/maya/actions | `{kind: "create_cash_transaction"|"add_due"|"create_person", args, conversation_id?}` | 201 `MayaAction` (status `proposed`). For commands the phone understood itself (no model). `args` are validated with the same schemas as the model's tools (`create_cash_transaction`: `{amount_rupees, direction: "in"|"out", person_name?, purpose?, date?, kind?, app?}`; `add_due`: `{person_name, direction: "receivable"|"payable", amount_rupees, due_date?, note?}`; `create_person`: `{name}`); 422 on bad args |
| POST | /v1/maya/actions/{id}/confirm | `{idempotency_key (8-100), source: "tap"|"voice" (required), client_turn_id (required, 8-64), maya_speech_ended_ms_ago?: int (voice), stt_confidence?: 0..1 (voice), changes?: {amount_paise?, direction?, person_name?, purpose?, date?, due_date?}}` | `MayaAction` (status `done`, `result`). The ONLY way Maya changes data. Same key again → the same result, nothing written twice. Other key on a done action → 409; cancelled → 409; expired (**10 min**) → 410 `gone`; **voice "yes" refused with 409 `needs_tap`** (nothing changes, `details.reason`: `too_soon` = Maya finished speaking less than `MAYA_VOICE_CONFIRM_GUARD_MS` (1500) ago, `same_turn` = same `client_turn_id` as the turn that made the card, `low_confidence` = `stt_confidence` < 0.8) so Maya's own speech can never confirm; a card replaced by a newer card in the same conversation is `cancelled` → 409; another user's action → 404; a `changes` field not allowed for that kind → 422 |
| POST | /v1/maya/actions/{id}/cancel | — | `MayaAction` (status `cancelled`; a done action is returned unchanged) |
| GET | /v1/maya/usage | — | `{requests_today, request_limit, tokens_today, token_limit, plan: "free"|"premium", requests_remaining, tokens_remaining}`. Commands answered without the model do not count |

Model tools (server-side only, whitelisted and schema-validated; the model never runs SQL or code and never computes money): `query_transactions` (date range, person, account, app, category, direction, needs_review, text, amount range; totals over all matches), `get_totals`, `person_summary`, `who_owes`, `budgets`, `safe_to_spend`, `recurring`, `spend_by_category`, `spend_by_month`, `compare_months`, `split_amount` (exact paise: shares always add up to the total), `open_screen` (screens: Home, Transactions, People, Plan, Budgets, Goals, SafeToSpend, Recurring, Reports, Review, Settings, Vault, Import, Health, AiSettings, UpcomingDues, Money, Accounts, Categories, Help, TrackingCheck, Forecast, Subscriptions, Notifications), and the proposal tools `propose_cash_transaction`, `propose_correct_transaction` (`ref` = `T1`.. from a search, `"last"`, or `"match"` + `match_amount_rupees`), `propose_link_person`, `propose_create_person`, `propose_money_due`, `propose_delete_transaction`, `propose_record_repayment` (settles the person's oldest open money first). `who_owes` takes `direction` (`receivable`|`payable`) and `due` (`this_week`|`overdue`). Two matching people or payments are never guessed: the tool answers `ambiguous` and the direct endpoint answers 409 `ambiguous_person`. Shopping tools were removed with the Shopping feature. There is no payment tool: Maya never initiates real payments.

Env: `MAYA_PROVIDER` (`gemini` default, `off`), `GEMINI_API_KEY`, `MAYA_MODEL` (strong model, default `gemini-3.8-flash`; `GEMINI_MODEL` is the older name), `MAYA_MODEL_FAST` (default `gemini-3.5-flash-lite`), retired ids fall back to the default, `MAYA_FAST_PATH` (`true`; `false` sends everything to the model), `MAYA_STT_MIN_CONFIDENCE` (0.55), `MAYA_VOICE_CONFIRM_GUARD_MS` (1500), `MAYA_DAILY_LIMIT_PREMIUM` / `MAYA_DAILY_TOKEN_LIMIT_PREMIUM`, `GEMINI_TIMEOUT`, `GEMINI_MAX_OUTPUT_TOKENS` (2048), `GEMINI_THINKING_LEVEL` (unset), `AI_DAILY_LIMIT` (requests/day, shared with Ask, default 50), `MAYA_DAILY_TOKEN_LIMIT` (default 200000), `MAYA_HISTORY_TURNS` (6), `MAYA_IDLE_MINUTES` (15), `MAYA_DEADLINE_S` (25). Migrations `d7e3a91c5b20` (table `maya_actions`, token columns on `ai_usage`) and `e5b81c9a3d44` (`users.plan` `free|premium` — no billing yet; `ai_messages.meta` for follow-up context).

---

## Phase 2 — people, "Needs your answer", Money to receive / pay, repayment matching, Notification Centre

All paths are under `/v1`, owner-scoped (another user's id → 404). Money is integer paise. Migration `c2a9d4e7f101` (after `bf87171b1f0f`). Python entry points for Maya tools: `app/services/questions.py` (`list_pending`, `answer`, `skip`, `answer_many`, `view`), `person_identity.py` (`add_identity`, `find_person_id`, `learn_from_transaction`, `similar_persons`, `link_transaction`), `repayments.py` (`suggest_for_transaction`, `confirm`, `reject`, `undo`), `notifications.py` (`notify`, `on_ingest`, `run_checks`).

**Identities.** `person_identities(owner, person, kind upi_id|bank_account|phone|name_alias, value normalised, bank_code, confirmed_at, source)`, unique `(owner, kind, value)`: one identity → one person. Normal forms: UPI lower-case `x@y`; phone last 10 digits; bank account `<bank_code|unknown>:<last ≤6 digits>`; name lower-case, single spaces. Capture links a person automatically **only** through a confirmed identity (UPI id first, then exact name). A similar name is only suggested; a notification with no UPI id / name is never linked to "the previous person". Confirmed `person_aliases` were copied into identities by the migration (aliases kept).

| Method | Path | Notes |
|---|---|---|
| GET | /persons/{id}/identities | `{items:[{id,kind,value,bank_code,confirmed_at,source}]}` |
| POST | /persons/{id}/identities | `{kind,value,bank_code?}` → 201. Already confirmed for another person → 409 `identity_in_use` (`details.person_id`); unusable value → 422 |
| DELETE | /persons/{id}/identities/{iid} | 204 |
| GET | /persons/{id}/similar | `{items:[{person_id,display_name,score}]}` — suggestion only; merging stays the explicit `POST /persons/{id}/merge` (identities move with it; `unmerge` gives them back) |
| GET | /persons/{id}/profile?from&to | `{summary (as /summary), identities, payment_apps, bank_accounts, group_expenses, repayment_history, purposes}`. History: `/persons/{id}/transactions` with the same `from`/`to` |

`PATCH /transactions/{id}` with `person_id` set on a payment that had none saves its UPI id / exact name as confirmed identities. `Transaction.purpose` (string ≤100) is new on `TransactionOut` / `TransactionPatch`.

**Questions.** `pending_questions(kind who|purpose|direction, transaction_id | source_event_id, state pending|answered|skipped, reminders_sent, answer)`. `who` is created for a new captured payment with no person; `purpose` for an outgoing payment with a person but no purpose/note/category (after a `who` answer too); `direction` for an unsure bank SMS (stays out of totals until answered, same as `/events/unsure`). A question answered on another screen closes itself when listed.

| Method | Path | Body → Response |
|---|---|---|
| GET | /questions?kind= | `{items:[Question], purposes:[quick-pick keys]}` |
| GET | /questions/queue | same items, oldest first, each with `position` and its own `transaction_id` |
| POST | /questions/{id}/answer | `{person_id? \| new_person_name?, purpose?, direction?, bank_account?:{bank_code?,suffix}, transaction_id?}` → `{question, result, already_answered}`. `transaction_id` is checked against the question (mismatch → 409). Same answer again → 200 `already_answered:true`; different answer → 409. `who` result lists `learned` identities; a typed name whose UPI id is already confirmed links to that person (no duplicate) |
| POST | /questions/{id}/skip | `{question}` |
| POST | /questions/answers | `{items:[{question_id, transaction_id?, skip?, …answer}]}` → `{results:[{question_id, ok, …}], ok, failed}`; processed in order, one failure does not stop the rest |

`Question`: `{id, kind, state, transaction_id, source_event_id, transaction (TransactionOut)|null, event|null, suggestions:[similar persons], purposes, reminders_sent, created_at}`.

**Money to receive / pay** (over `obligations`; `category` friend|family|business|refund|personal_loan|shared_expense|rent|emi|subscription|card_bill|electricity|internet|group_expense|other, set on `POST/PATCH /obligations`; `ObligationOut` gains `category`, `is_overdue`).

| Method | Path | Response |
|---|---|---|
| GET | /money/receive?category&status=active\|completed\|all | `{items:[ObligationOut + reason, expected_date, received_paise, remaining_paise, status open\|overdue\|completed\|disputed\|written_off, repayment_count], total_outstanding_paise, overdue_paise, count, refunds:[expected/partial refunds]}` |
| GET | /money/pay?… | same + `regular_due_soon:[recurring items due ≤30 days]`, `regular_due_soon_paise` (Regular payments tab uses the existing recurring/subscription endpoints unchanged) |
| GET | /obligations/{id}/repayments | `{obligation, items:[{allocation_id,transaction_id,amount_paise,occurred_at,direction,match_id|null,manual}], remaining_paise}` |

**Repayment matching.** A new payment from/to a person with an open obligation in that direction creates a `repayment_matches` row (`suggested`) for the oldest such obligation, amount = min(payment left, owed). Nothing changes until confirmed. Confirm creates a manual `settlement_allocation` (no second transaction) and turns the payment into `repayment_received/made` so it is not also income/spending; undo removes the allocation and restores the old kind. A rejected/undone pair is never suggested again. Payments of kind `repayment_*` / `loan_*` are left to the existing ledger.

| Method | Path | Notes |
|---|---|---|
| GET | /repayments/suggestions | `{items:[{id,state,amount_paise,transaction,obligation,person_name}]}` |
| POST | /repayments/{id}/confirm | `{amount_paise?}` (≤ owed and ≤ payment left, else 422). Idempotent |
| POST | /repayments/{id}/reject | |
| POST | /repayments/{id}/undo | only after confirm; later confirm → 409 |

**Notification Centre.** `notifications(type, title_key, body_key, params, entity_type/id, dedupe_key unique per user, action_state none|needed|done|rejected, created_at, read_at, resolved_at)`. The server sends keys + params only (the app renders text, masks amounts/names in privacy mode and on the lock screen). Dedupe keys: `txn:<id>:<type>`, `acct:<id>:new_bank_account`, `evt:<id>:unknown_direction`, `ob:<id>:<type>:<due>`, `rec:<id>:<due>`, `q:<id>:remind:<n>`, `dev:<id>:stale:<date>`. Types: incoming/outgoing_transaction, unknown_counterparty, missing_purpose, new_bank_account, possible_repayment, collection_reminder, upcoming/overdue_payment, emi/subscription/bill_reminder, group_suggestion, group_repayment, budget_alert, goal_update, tracking_problem, sync_problem, security_alert. **Generated today:** ingest (`events/batch`), repayment matcher, `POST /notifications/check`; group/budget/goal/sync/security types are accepted but no producer yet.

| Method | Path | Notes |
|---|---|---|
| GET | /notifications?unread&type&limit&offset | `{items:[…, maya_link:"moneytrack://maya?context=<id>"], unread_count}` |
| GET | /notifications/unread-count | `{unread_count}` |
| POST | /notifications/check | due / overdue obligations, recurring items (≤3 days), question reminders (daily, until `purpose_reminder_limit`, default 3), stale capture phone. Idempotent → `{created, unread_count}` |
| POST | /notifications/read-all · /{id}/read | |
| POST | /notifications/{id}/action | `{action: answer\|skip\|confirm\|reject\|dismiss, …answer fields, amount_paise?}` — `answer`/`skip` for question alerts, `confirm`/`reject` for repayment alerts; wrong action for the type → 422 |
| GET/PUT | /notifications/preferences | `{types:{<type>:bool}, purpose_reminder_limit}`; a switched-off type is not created |

**Firebase push: BLOCKED** (needs a Firebase project + service-account key). `/v1/devices` registration and `token` storage are unchanged; no push is sent. Until then the app shows a local Android notification for new alerts when it is opened (and on return to foreground).

## Financial Reports (Savings / Where my money went / download) — `app/routers/reports_v3.py`
All numbers come from `analytics.counting_transactions` + `finance` (same as `/dashboard` and `/reports`): successful, non-merged payments only; self-transfers, loans and repayments never count; group expenses count only your share. Money is integer paise. `account_id` = an account UUID, `cash` (cash accounts + cash payments) or omitted / `all`; bad value → 422. `from` / `to` are `YYYY-MM-DD` IST days (to inclusive). No migration.
- `GET /v1/reports/savings?from&to&account_id` → `{from, to, income_paise, expense_paise, left_over_paise, savings_percent (int | null when no income), months:[{month:"YYYY-MM", income_paise, expense_paise}] (the 6 months ending with the month of "to", same account filter), expected_paise (money still to be received: open receivable loans), bank_balances:[{account_id, label, balance_paise, as_of}] (as reported in a bank SMS — never live)}`.
- `GET /v1/reports/spending?from&to&account_id&group_by=category|person|bank|app` → `{from, to, group_by, income_paise, expense_paise, rows:[{key, label, total_paise, count, percent}] (biggest first; keys: category id / `none`, person id, account id / `none`, app_source), previous:{from, to, expense_paise} (the period of equal length just before), biggest:[{id, label, amount_paise, date}] (top 5 payments)}`.
- `POST /v1/reports/export {from?, to?, scope:"all"|"person"|"account"|"app", scope_id?, format:"csv"|"pdf"}` → `{token, path, expires_at, filename, content_type, note:"MoneyTrack report (not a bank statement)", count, includes:[str]}`. `scope_id`: person id / account id or `cash` / one of `phonepe gpay paytm bank cash other`. Person + pdf reuses the person report (`/v1/exports/{token}`).
- `GET /v1/reports/download/{token}` — **no bearer**, valid 10 min; CSV (same columns as `/v1/exports`, UPI IDs masked) or PDF; invalid → 410 `gone`.


## Bank accounts from SMS are added without asking

- `POST /v1/events/batch`: an event with `source:"sms"`, a known `bank_code` and an `account_suffix` whose (bank, suffix) is unknown creates the account with `confirmation_state:"confirmed"` (`prompt_state: null`) and attaches the transaction in the same batch. `new_accounts` counts it. It is no longer returned by `GET /v1/accounts/detected`.
- A notification of type `new_bank_account` with `title_key:"notif.account_added.title"`, `params.label`, `entity_type:"account"`, `action_state:"needed"` is created once per account. Its "Not mine" action is `POST /v1/accounts/{id}/decision` with `{"decision":"reject"}`: the account becomes `rejected`, its transactions keep existing with `account_id: null`, the notification resolves as `rejected`. `confirm` resolves it as `done`.
- Unchanged: ambiguous matches and events without a suffix stay unassigned/needs-review; `source:"notification"` events never create accounts; rejected accounts skip later events; `confirm` replays skipped ones.

# Payment notes and names — "who was it?" without opening the app

- `EventIn.person_name` (≤100) / `person_phone` (≤30), optional: a name given on the phone's notification (Name / Contact / Maya) before the event was uploaded. After the event is stored or merged, the payment is linked to that person (created when new) unless it already has one. `EventIn.purpose` (≤100) works as before (words for what it was for; fills an empty purpose).
- `POST /v1/events/name` `{event_key | transaction_id, name (≤100), phone?, person_id?}` → `{person_id, person_name, kept}`. `person_id` = the user said Yes to "Is it Gangadhar?": the payment goes to that existing person (another user's person → 404) and `name` (as printed on the alert) is remembered as that person's name identity. Without `person_id`, a name that is the same after normalising (case, spaces, dots, honorifics such as Mr / Sri / garu / bhai, word order: "Mr. Gangadhar Bosetti" = "BOSETTI GANGADHAR") attaches to that person; a merely similar name never does. Links the payment to the person with that name (any letter case), saves the payment's UPI id and the phone as that person's identities, closes the "who" question and centre item. Idempotent; a payment that already has a person keeps it (`kept: true`). `404` while the event has not been uploaded (the phone keeps the name and sends it with the event); another user's event is 404.
- `POST /v1/maya/payment-note` `{event_key | transaction_id, text, lang?, kind?: "purpose" | "name"}` → a Maya `correct_transaction` proposal, `201`, no model call. `kind:"name"`: text is "Munawar" or "Munawar for food" → `fields.person_name`, optional `purpose` / `category_*`; Confirm applies the name (and purpose) through the same code as `/events/name`. Voice-confirm guards apply.
  `kind:"name"` with a name only SIMILAR to existing people ("shekar" vs "Shekar Ad"): `summary` "Is it Shekar Ad?" and `fields.person_choices: [{person_id, person_name}]` (max 3). Confirm with `changes: {person_id}` for a choice, or with no changes for "someone new" (the name as said). An exactly matching person is used as is (`fields.person_id`).
- `GET /v1/persons/names` → `{items:[{id, name, aliases:[…≤10]}]}` (≤2000 people): names only, for the phone's "Is it Gangadhar?" matcher (kept encrypted on the phone; the app refreshes it at most every 10 minutes when it opens).
- Maya chat: a person said that only LOOKS like one of the user's people ("paid shekar 500" when only "Shekar Ad" exists) gets `clarification {slot:"person", choices:[{label:"Shekar Ad", value:"Shekar Ad"}, {label:"Someone new", value:{new:"shekar"}}]}` and the reply "Is it Shekar Ad?" before any card; send the choice back as usual (`choice:{slot:"person", value}`).
- `POST /v1/events/note` `{event_key | transaction_id, text (≤300), lang?}` → `{transaction_id, purpose, quick_pick, category_id, category_name}` (what it was for) is unchanged.
- Capture merge window is 15 minutes (was 3): see `docs/CAPTURE.md` → Duplicate algorithm. Several equally-near candidates are no longer all skipped: the clearly nearest wins, otherwise the event stays its own transaction flagged for review.
- Notification Centre: `unread_count` counts unread AND unresolved items. "unknown_counterparty" items are created only for a payment with no name and no person, younger than 24 h; "missing_purpose" items are no longer created (the purpose stays a `GET /questions` item). `POST /notifications/check` also tidies the user's centre (duplicates, answered, merged, payment items older than 2 days, left read + resolved, never deleted). Migration `c3a9d1e7b5f2` does the same once for every user.
- `EventIn.purpose` (optional, ≤100 chars): words typed on the phone's notification before the event was uploaded. On a new payment it becomes `transactions.purpose` (and the category when the words name one); on a merged duplicate it fills an empty purpose. A payment that arrives with a purpose gets no purpose question and no centre item.
- `POST /v1/events/note` `{event_key | transaction_id, text (≤300), lang?}` → `{transaction_id, purpose, quick_pick, category_id, category_name}`. Free text → quick-pick (Food, Rent … in en/te/hi) → the user's category by name → else the words become `purpose`. Idempotent. `404 not_found` while the event has not been uploaded (the phone keeps the note and sends it with the event); another user's event is also 404. Closes the payment's purpose question and Notification Centre item.
- `POST /v1/maya/payment-note` same body → a Maya `correct_transaction` proposal (`fields.set_purpose`, `purpose`, `quick_pick`, optional `category_*`), `201`, no model call. Confirm/cancel with the normal `/maya/actions/{id}/confirm|cancel` (voice-confirm guards apply).
- Notification Centre: "missing_purpose" items (`dedupe_key txn:<id>:missing_purpose`) are closed (`action_state done`, `resolved_at`) from any place the payment gets its purpose: note, Maya, question answer, edit screen (swept on `GET /notifications` and `/unread-count`). No migration.


## First run, capture watermark and phone ownership (20 Dec 2026)

| Method | Path | Notes |
|---|---|---|
| GET | /v1/events/watermark | `{last_event_at: ISO|null, event_count, transaction_count}`. `last_event_at` = newest **message** time (`payload.occurred_at`) among the caller's captured events, null for a brand-new profile. The phone reads inbox SMS newer than `last_event_at − 2 days` (null → starts from sign-in; no history). Owner-scoped, one aggregate query |
| GET | /v1/devices/capture-owner | header `X-Device-Install-Id` required (422 without). → `{owner:"self"|"other"|"none", masked: string|null}`. Masked = first letter + `***` + domain (`s***@gmail.com`), phones `***42` (last 2 digits). 404 `not_found` unless the caller has registered (and not been removed from) that install id, so it cannot probe other phones |
| POST | /v1/devices/{id}/capture | body gains optional `moved_waiting` (int, audit only: waiting payments the phone re-tagged to this profile with the move). Audit rows: `bind_capture` (with `switched`, `moved_waiting`) for the new owner, `capture_moved_away` for the old one |
| GET | /v1/auth/identities | each item gains `is_first` (the profile's first verified sign-in way → shown as "Primary"; the rest are "Linked"). `is_primary` is unchanged (default per provider) |

No migration (no schema change); head stays `b7d2f4a9c613`.
## Person timeline (People v5)
`GET /v1/persons/{id}/transactions?from=&to=&direction=in|out&q=&cursor=&limit=` (`from`/`to` are IST `YYYY-MM-DD`, `to` inclusive)
→ `{items, total, limit, offset, next_cursor, totals:{got_paise, paid_paise, net_paise, count}, months:[{month:"YYYY-MM", got_paise, paid_paise, count}]}`
- One merged list across PhonePe, Google Pay, Paytm, bank SMS, cash, imports and group settlements, newest first. A payment reported by two apps is one row (merged ones are hidden); `source_labels` lists every app/bank that reported it, `account_label` is e.g. `Union ••8266`.
- A payment belongs to the person when it is linked to them, or is still unlinked and carries an identity the user CONFIRMED for them (UPI id / exact name). Similar names never link.
- Counting rules match the Reports: only `success`, non-merged payments; self-transfers never count. Loans and paid-back payments are real money moved and count as got/paid.
- `months` (IST) and `totals` cover the whole period and ignore `direction`/`q`, so the header does not move while the list is filtered. `q` matches note, purpose, reference or amount (digits).
- Paging: pass the last page's `next_cursor` back as `cursor` (keyset on time + id). `offset` still works when no cursor is given. A bad cursor is 400. Rows are the usual transaction fields plus `source_labels`, `account_label`. Money is integer paise.

# Endpoint index (complete, generated)

Every operation the server exposes. This table is generated from the running app (`python scripts/gen_endpoint_index.py`)
and checked by `tests/test_docs_in_sync.py`, so it can never lag behind the code; the sections above describe shapes and rules.
"public" = no login (sign-in itself, health pings, signed one-time download / settlement / invite pages, Maya warm-up);
everything else needs `Authorization: Bearer <access token>`. Two endpoints that were not described above:

- `POST /v1/notifications/{id}/read` → the notification with `read_at` set (idempotent; 404 for another user's id).
- `GET /v1/questions/{id}/suggestions` → `{suggestions: [...]}` the people the answer may be, same shape as the `suggestions` field of a question (read-only; 404 for another user's id).

## Bank coverage (SMS-alert limits and tracking coverage)

All need login. A bank's limit says when the bank is *expected* to send an SMS; it never decides what is recorded
(a valid payment of any amount is accepted). Money is integer paise; "above" means strictly greater. A policy is
`active` only when its `effective_date` is on or before today (IST); an unconfirmed date is never active.
`status`: `verified` (bank-specific, confirmed), `rbi_fallback` ("RBI rule, not bank-specific": above Rs 500 SMS
required for covered electronic banking transactions from 1 Jan 2027; at or below depends on the bank; not a delivery
guarantee), `unconfirmed` (limit known, start date not confirmed).

- `GET /v1/banks?q=` : `{version, banks: [Bank]}`, searched by name or abbreviation.
- `GET /v1/banks/policy?since_version=N` : the whole current set when newer than N, else
  `{version, changed: false, banks: []}`. The app caches it and falls back to its bundled copy when offline.
- `GET /v1/me/banks` / `PUT /v1/me/banks {bank_ids: []}` : the profile's selected banks (replace; unknown id -> 422).
- `GET /v1/events/coverage` : `{last_capture_at, min_in_paise, min_out_paise, by_source: {sms|notification|email|
  receipt|statement|manual: {count, last_capture_at, min_in_paise, min_out_paise}}}` from the profile's own payments.
  The minimums are "smallest seen", never a bank limit.
- Maya chat accepts an optional `capture_state: {sms|payments|email: {permitted, enabled, last_capture_at}}` (flags and a
  time only; unknown keys -> 422). Policies are updated with `Backend/scripts/import_bank_policies.py` (validates,
  publishes a new `policy_set_version`); there is no public admin endpoint.

Bank = `{id, name, short_names, kind, products: [{product, out_threshold_paise, in_threshold_paise}],
out_threshold_paise, in_threshold_paise, effective_date|null, status, source_note, active}`.

## Legal pages for the Play Store (public, no login, no database) — `app/routers/legal.py`
- `GET /privacy` → HTML privacy policy; `GET /terms` → HTML terms of use; `GET /delete-account` → HTML: how to delete
  the account in the app (Settings → Privacy → Delete my account) or by email, what is deleted and what is kept.
- Env: `SUPPORT_EMAIL` (contact shown on the pages; without it they point to the Play listing's email),
  `LEGAL_DEVELOPER_NAME` (optional). `Cache-Control: public, max-age=3600`. Play Console URLs:
  `https://moneybin-d56a.onrender.com/privacy` and `/delete-account` (same pages on `moneybin.onrender.com`).

<!-- ENDPOINT-INDEX:BEGIN -->
| Method | Path | Login |
|---|---|---|
| GET | `/` | public |
| GET | `/db-check` | public |
| GET | `/delete-account` | public |
| GET | `/health` | public |
| GET | `/privacy` | public |
| GET | `/terms` | public |
| DELETE | `/v1/account` | bearer |
| POST | `/v1/account/cancel-deletion` | bearer |
| POST | `/v1/account/delete-now` | bearer |
| GET | `/v1/account/deletion` | bearer |
| POST | `/v1/account/restore` | bearer |
| GET | `/v1/accounts` | bearer |
| POST | `/v1/accounts` | bearer |
| GET | `/v1/accounts/detected` | bearer |
| PATCH | `/v1/accounts/{aid}` | bearer |
| DELETE | `/v1/accounts/{aid}` | bearer |
| PUT | `/v1/accounts/{aid}/balance` | bearer |
| GET | `/v1/accounts/{aid}/balance-history` | bearer |
| POST | `/v1/accounts/{aid}/decision` | bearer |
| GET | `/v1/accuracy/health` | bearer |
| POST | `/v1/ai/ask` | bearer |
| GET | `/v1/ai/history` | bearer |
| DELETE | `/v1/ai/history` | bearer |
| GET | `/v1/ai/insights` | bearer |
| GET | `/v1/ai/suggestions` | bearer |
| GET | `/v1/annual-summary` | bearer |
| GET | `/v1/attachments` | bearer |
| POST | `/v1/attachments` | bearer |
| DELETE | `/v1/attachments` | bearer |
| GET | `/v1/attachments/file/{token}` | public |
| PUT | `/v1/attachments/retention` | bearer |
| GET | `/v1/attachments/usage` | bearer |
| GET | `/v1/attachments/{att_id}` | bearer |
| PATCH | `/v1/attachments/{att_id}` | bearer |
| DELETE | `/v1/attachments/{att_id}` | bearer |
| POST | `/v1/attachments/{att_id}/link` | bearer |
| GET | `/v1/auth/config` | public |
| POST | `/v1/auth/google` | public |
| GET | `/v1/auth/identities` | bearer |
| POST | `/v1/auth/identities/email/start` | bearer |
| POST | `/v1/auth/identities/email/verify` | bearer |
| POST | `/v1/auth/identities/google` | bearer |
| POST | `/v1/auth/identities/phone/start` | bearer |
| POST | `/v1/auth/identities/phone/verify` | bearer |
| DELETE | `/v1/auth/identities/{iid}` | bearer |
| POST | `/v1/auth/identities/{iid}/primary` | bearer |
| POST | `/v1/auth/login` | public |
| POST | `/v1/auth/logout` | public |
| POST | `/v1/auth/logout-all` | bearer |
| GET | `/v1/auth/me` | bearer |
| PATCH | `/v1/auth/me` | bearer |
| POST | `/v1/auth/password/change` | bearer |
| POST | `/v1/auth/password/forgot` | public |
| POST | `/v1/auth/password/reset` | public |
| POST | `/v1/auth/phone/recovery` | public |
| POST | `/v1/auth/phone/second-factor` | public |
| POST | `/v1/auth/phone/second-factor/send-code` | public |
| POST | `/v1/auth/phone/start` | public |
| POST | `/v1/auth/phone/verify` | public |
| POST | `/v1/auth/reauth` | bearer |
| POST | `/v1/auth/reauth/send-code` | bearer |
| POST | `/v1/auth/refresh` | public |
| POST | `/v1/auth/resend-code` | public |
| POST | `/v1/auth/signup` | public |
| POST | `/v1/auth/verify-email` | public |
| GET | `/v1/banks` | bearer |
| GET | `/v1/banks/policy` | bearer |
| GET | `/v1/budgets` | bearer |
| POST | `/v1/budgets` | bearer |
| GET | `/v1/budgets/alerts` | bearer |
| PATCH | `/v1/budgets/{bid}` | bearer |
| DELETE | `/v1/budgets/{bid}` | bearer |
| GET | `/v1/categories` | bearer |
| POST | `/v1/categories` | bearer |
| GET | `/v1/category-rules` | bearer |
| DELETE | `/v1/category-rules/{rid}` | bearer |
| GET | `/v1/category-suggestions` | bearer |
| GET | `/v1/compare` | bearer |
| GET | `/v1/consents` | bearer |
| POST | `/v1/consents` | bearer |
| GET | `/v1/dashboard` | bearer |
| GET | `/v1/devices` | bearer |
| POST | `/v1/devices` | bearer |
| GET | `/v1/devices/capture-owner` | bearer |
| PATCH | `/v1/devices/{did}` | bearer |
| DELETE | `/v1/devices/{did}` | bearer |
| POST | `/v1/devices/{did}/capture` | bearer |
| GET | `/v1/emergency-fund` | bearer |
| POST | `/v1/emergency-fund` | bearer |
| POST | `/v1/events/batch` | bearer |
| GET | `/v1/events/coverage` | bearer |
| POST | `/v1/events/name` | bearer |
| POST | `/v1/events/note` | bearer |
| GET | `/v1/events/unsure` | bearer |
| POST | `/v1/events/unsure/{eid}/ignore` | bearer |
| POST | `/v1/events/unsure/{eid}/resolve` | bearer |
| GET | `/v1/events/watermark` | bearer |
| POST | `/v1/exports` | bearer |
| GET | `/v1/exports/{token}` | public |
| GET | `/v1/forecast` | bearer |
| GET | `/v1/goals` | bearer |
| POST | `/v1/goals` | bearer |
| PATCH | `/v1/goals/{gid}` | bearer |
| DELETE | `/v1/goals/{gid}` | bearer |
| POST | `/v1/goals/{gid}/contribute` | bearer |
| GET | `/v1/groups` | bearer |
| POST | `/v1/groups` | bearer |
| GET | `/v1/groups/invites/{token}` | bearer |
| POST | `/v1/groups/join` | bearer |
| POST | `/v1/groups/shared-ledger` | bearer |
| GET | `/v1/groups/{gid}` | bearer |
| PATCH | `/v1/groups/{gid}` | bearer |
| GET | `/v1/groups/{gid}/activity` | bearer |
| GET | `/v1/groups/{gid}/balances` | bearer |
| GET | `/v1/groups/{gid}/expenses` | bearer |
| POST | `/v1/groups/{gid}/expenses` | bearer |
| GET | `/v1/groups/{gid}/expenses/{eid}` | bearer |
| PATCH | `/v1/groups/{gid}/expenses/{eid}` | bearer |
| DELETE | `/v1/groups/{gid}/expenses/{eid}` | bearer |
| POST | `/v1/groups/{gid}/expenses/{eid}/confirm` | bearer |
| POST | `/v1/groups/{gid}/expenses/{eid}/dispute` | bearer |
| GET | `/v1/groups/{gid}/export` | bearer |
| GET | `/v1/groups/{gid}/household` | bearer |
| POST | `/v1/groups/{gid}/invites` | bearer |
| POST | `/v1/groups/{gid}/members` | bearer |
| PATCH | `/v1/groups/{gid}/members/{mid}` | bearer |
| DELETE | `/v1/groups/{gid}/members/{mid}` | bearer |
| GET | `/v1/groups/{gid}/report` | bearer |
| GET | `/v1/groups/{gid}/settlements` | bearer |
| POST | `/v1/groups/{gid}/settlements` | bearer |
| DELETE | `/v1/groups/{gid}/settlements/{sid}` | bearer |
| POST | `/v1/groups/{gid}/shared-transactions` | bearer |
| DELETE | `/v1/groups/{gid}/shared-transactions/{tid}` | bearer |
| POST | `/v1/imports` | bearer |
| GET | `/v1/imports/{iid}` | bearer |
| POST | `/v1/imports/{iid}/confirm` | bearer |
| GET | `/v1/income-baseline` | bearer |
| GET | `/v1/leaks` | bearer |
| POST | `/v1/leaks/mark` | bearer |
| POST | `/v1/maya/actions` | bearer |
| POST | `/v1/maya/actions/{aid}/cancel` | bearer |
| POST | `/v1/maya/actions/{aid}/confirm` | bearer |
| POST | `/v1/maya/chat` | bearer |
| POST | `/v1/maya/payment-note` | bearer |
| GET | `/v1/maya/usage` | bearer |
| GET | `/v1/maya/warmup` | public |
| GET | `/v1/me` | bearer |
| PATCH | `/v1/me` | bearer |
| GET | `/v1/me/banks` | bearer |
| PUT | `/v1/me/banks` | bearer |
| GET | `/v1/money/pay` | bearer |
| GET | `/v1/money/receive` | bearer |
| GET | `/v1/net-worth` | bearer |
| GET | `/v1/notifications` | bearer |
| POST | `/v1/notifications/check` | bearer |
| GET | `/v1/notifications/preferences` | bearer |
| PUT | `/v1/notifications/preferences` | bearer |
| POST | `/v1/notifications/read-all` | bearer |
| GET | `/v1/notifications/unread-count` | bearer |
| GET | `/v1/notifications/{nid}` | bearer |
| POST | `/v1/notifications/{nid}/action` | bearer |
| POST | `/v1/notifications/{nid}/read` | bearer |
| GET | `/v1/obligations` | bearer |
| POST | `/v1/obligations` | bearer |
| GET | `/v1/obligations/{oid}` | bearer |
| PATCH | `/v1/obligations/{oid}` | bearer |
| GET | `/v1/obligations/{oid}/repayments` | bearer |
| POST | `/v1/obligations/{oid}/settlements` | bearer |
| GET | `/v1/persons` | bearer |
| POST | `/v1/persons` | bearer |
| GET | `/v1/persons/names` | bearer |
| GET | `/v1/persons/{pid}` | bearer |
| PATCH | `/v1/persons/{pid}` | bearer |
| DELETE | `/v1/persons/{pid}` | bearer |
| POST | `/v1/persons/{pid}/aliases` | bearer |
| GET | `/v1/persons/{pid}/identities` | bearer |
| POST | `/v1/persons/{pid}/identities` | bearer |
| DELETE | `/v1/persons/{pid}/identities/{iid}` | bearer |
| POST | `/v1/persons/{pid}/merge` | bearer |
| GET | `/v1/persons/{pid}/merges` | bearer |
| GET | `/v1/persons/{pid}/profile` | bearer |
| GET | `/v1/persons/{pid}/share-links` | bearer |
| POST | `/v1/persons/{pid}/share-links` | bearer |
| GET | `/v1/persons/{pid}/similar` | bearer |
| GET | `/v1/persons/{pid}/summary` | bearer |
| GET | `/v1/persons/{pid}/transactions` | bearer |
| POST | `/v1/persons/{pid}/unmerge` | bearer |
| GET | `/v1/planning/settings` | bearer |
| PATCH | `/v1/planning/settings` | bearer |
| GET | `/v1/questions` | bearer |
| POST | `/v1/questions/answers` | bearer |
| GET | `/v1/questions/queue` | bearer |
| POST | `/v1/questions/{qid}/answer` | bearer |
| POST | `/v1/questions/{qid}/skip` | bearer |
| GET | `/v1/questions/{qid}/suggestions` | bearer |
| GET | `/v1/ready` | public |
| GET | `/v1/reconciliation` | bearer |
| POST | `/v1/reconciliation/flag` | bearer |
| GET | `/v1/reconciliation/statement/{import_id}` | bearer |
| POST | `/v1/reconciliation/statement/{import_id}/add` | bearer |
| GET | `/v1/reconciliation/statements` | bearer |
| GET | `/v1/recurring` | bearer |
| POST | `/v1/recurring` | bearer |
| GET | `/v1/recurring-suggestions` | bearer |
| POST | `/v1/recurring-suggestions/confirm` | bearer |
| POST | `/v1/recurring-suggestions/dismiss` | bearer |
| PATCH | `/v1/recurring/{rid}` | bearer |
| DELETE | `/v1/recurring/{rid}` | bearer |
| GET | `/v1/refunds` | bearer |
| POST | `/v1/refunds` | bearer |
| PATCH | `/v1/refunds/{rid}` | bearer |
| GET | `/v1/repayments/suggestions` | bearer |
| POST | `/v1/repayments/{mid}/confirm` | bearer |
| POST | `/v1/repayments/{mid}/reject` | bearer |
| POST | `/v1/repayments/{mid}/undo` | bearer |
| GET | `/v1/reports` | bearer |
| GET | `/v1/reports/download/{token}` | public |
| POST | `/v1/reports/export` | bearer |
| GET | `/v1/reports/savings` | bearer |
| GET | `/v1/reports/spending` | bearer |
| GET | `/v1/safe-to-spend` | bearer |
| DELETE | `/v1/share-links/{lid}` | bearer |
| POST | `/v1/support` | bearer |
| GET | `/v1/transactions` | bearer |
| POST | `/v1/transactions` | bearer |
| POST | `/v1/transactions/merge` | bearer |
| GET | `/v1/transactions/{tx_id}` | bearer |
| PATCH | `/v1/transactions/{tx_id}` | bearer |
| DELETE | `/v1/transactions/{tx_id}` | bearer |
| POST | `/v1/transactions/{tx_id}/apply-receipt` | bearer |
| GET | `/v1/transactions/{tx_id}/category-suggestion` | bearer |
| POST | `/v1/transactions/{tx_id}/sources/{source_id}/split` | bearer |
| PUT | `/v1/transactions/{tx_id}/splits` | bearer |
| POST | `/v1/transactions/{tx_id}/unmerge` | bearer |
| GET | `/v1/transfers/suggestions` | bearer |
| POST | `/v1/transfers/suggestions/confirm` | bearer |
| POST | `/v1/transfers/suggestions/dismiss` | bearer |
| GET | `/v1/upcoming-dues` | bearer |
<!-- ENDPOINT-INDEX:END -->
