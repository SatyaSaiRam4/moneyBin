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
