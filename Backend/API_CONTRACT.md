# MoneyTrack API contract (v1)

Base URL: `https://moneybin.onrender.com` (prod). All endpoints under `/v1` except `/`, `/health`, `/db-check`.

## Conventions
- JSON, snake_case keys.
- Money is ALWAYS integer paise: field names end in `_paise` (e.g. `amount_paise: 500000` = ₹5,000). Currency field `currency` = `"INR"`.
- IDs are UUID strings. Timestamps are ISO-8601 UTC strings (`occurred_at`, `created_at`, `updated_at`). Clients display in Asia/Kolkata.
- Auth: `Authorization: Bearer <supabase access_token>`. The backend verifies the Supabase JWT and uses `sub` as `owner_id`. Owner is never taken from the request body.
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
