# 02 Data model

All tables are created by `backend/src/db/migrations/001_init.sql`. Dates are ISO text, money is whole rupees (integer). Every business table has `city_id`.

## Overview

```
cities ─┬─ localities
        ├─ users ──── customers ─┬─ leads ── interactions
        │                        ├─ ownership_records ──┐
        │                        ├─ enquiries           │
        │                        └─ requirements        │
        ├─ projects ────────────────────┐               │
        └─ properties ◀─────────────────┴───────────────┘
              ├─ tasks  (made from workflow_steps)
              ├─ documents ── document_access_log   (checklist: document_checklists)
              ├─ legal_opinions   (one per property)
              ├─ media
              └─ deals ── token_payments
 audit_log (append-only)   shortlists   otp_codes   subscriptions (P2)
```

## Tables

| Table | Holds | Notes |
|---|---|---|
| `cities`, `localities` | Masters. City has lat/lng, locality belongs to a city | Seeded: Mysore (6 localities), Bengaluru (2). Managed in Console > Admin > Masters |
| `users` | Login account: name, phone (customers) or email + password hash (staff), `role`, `tier`, `city_id`, `active`, `consent_at` | `tier` is stored but not yet used (P2). `consent_at` is the consent record |
| `otp_codes` | Hashed one-time codes, expiry, attempt count | Codes are bcrypt-hashed, never stored plain |
| `customers` | Person record: contact, preferences, vetting checklist (3 booleans + notes) | One per phone. Linked to `users` after signup. A lead becomes a customer on conversion |
| `leads` | Contact, type (buyer/seller), source, budget, status, `assigned_to`, `next_follow_up`, `drop_reason` | **Unique index** on phone and on email among open leads blocks duplicates (LD-2) |
| `projects` | A layout or building: developer, approval authority, RERA number | Drives the plot-layout screen. The CSV import creates one from `layout_name`. No Console screen for layouts yet |
| `properties` | The listing: type, purpose, locality, area, `width_ft` and `length_ft` (optional, added in `002`), `external_ref` (your own id for the row, unique, added in `003`, used by the CSV import), price, facing, khata, approval, lat/lng, `status`, `visibility`, `company_investment` | **Never deleted** (trigger). `visibility` is for P2 tier release. `area_sqft` is what search and price per sq ft use. Width and length only draw the plot on the map |
| `ownership_records` | property + customer + relationship + from/to dates | Gives the ownership history (PR-3). Relationship: owner, seller, prospective_buyer, buyer, broker, developer, builder, reseller, gpa_holder, tenant, landlord |
| `workflow_steps` | Template per property type: step, order, parallel group, owner role, optional, deadline days | Seeded the same for all 6 types. Fixed in P1 (no builder UI) |
| `tasks` | One per step per property: assignee, deadline, status, findings, `escalated` | Created by the workflow engine |
| `document_checklists` | Required document names per property type | Editable in Console > Admin > Checklists |
| `documents` | Vault files: category, original name, **stored name (never sent to clients)**, version | Files are in `uploads/private` |
| `legal_opinions` | One current opinion per property: summary, verdict, author | `property_id` is unique |
| `media` | Photos and videos, cover flag, URL | Files in `uploads/public` |
| `interactions` | Calls, messages, notes linked to customer, lead and/or property | The manual communication log (CM-1) |
| `enquiries` | "I'm interested": customer + property, unique pair | Also creates a lead and a deal |
| `requirements` | "Tell us what you want" | Also creates a lead |
| `shortlists` | user + property | |
| `deals` | property + buyer + seller + `stage`, agreed price, agreement/registration dates, `title_transfer_due`, `documents_unlocked` | Unique per property + buyer |
| `token_payments` | amount, mode, reference, `status`, refund/retained amounts, waived-by | Recorded manually in P1 |
| `document_access_log` | document + user + action + ip + time | DL-5 |
| `audit_log` | user, role, action, entity, before/after JSON, ip, time | **Append-only** (triggers). WF-8, MG-9 |
| `subscriptions` | user + plan + validity | P2 placeholder, unused |
| `schema_migrations` | Which migration files have run | Managed automatically |

## Status flows

| Thing | Flow |
|---|---|
| Lead | `new` → `contacted` → `qualified` → `converted`, or `dropped` (reason required). Logging an interaction moves `new` to `contacted` |
| Property | `submitted` → `being_verified` → `approved`/`live` → `sold` / `rented` / `withdrawn`. "Sent back" returns to `submitted` |
| Task | `not_started` → `in_progress` → `done` (or `skipped` for optional steps) |
| Deal | `interest` → `token_advance` → `agreement` → `registration` → `title_transfer` → `done`, or `cancelled` |
| Token | `received` → `refunded` or `partially_refunded`, or `waived` |
| Legal verdict | `clear`, `clear_with_conditions`, `not_clear` |

## The verification workflow

Seeded in `workflow_steps` (same for every property type):

| Order | Step | Owner role | Deadline |
|---|---|---|---|
| 1 | Submission | seller | done on submit |
| 2 | Front office: details and documents | crm | 2 days |
| 3 | Field visit and findings | agent | 4 days |
| 3 | Ownership check and legal opinion | legal | 5 days |
| 3 | Photos and videos | media | 4 days |
| 4 | Management approval | management | 2 days |

Same order number = runs in parallel. A step opens when every non-optional task of the previous order is done. The assignee is the least-loaded active user of that role in the property's city. A task past its deadline is flagged `escalated` (checked when the dashboard or tasks list loads).

Extra completion rules enforced in code: the legal check needs a saved legal opinion, media capture needs at least one photo, and approval needs both plus all other tasks done.

## Business rules in code

| Rule | Where |
|---|---|
| Token retention percentage (default 5%) | `TOKEN_RETENTION_PERCENT` in `.env` |
| Title transfer 60 days after registration | `TITLE_TRANSFER_DAYS` in `config/constants.ts` |
| Documents unlock only after a token is recorded (or waived) and, for CRM, after all three vetting ticks | `routes/console/deals.ts` |
| Only management/admin can waive a token or the retention | `routes/console/deals.ts` |
| Property can't be approved without legal opinion + photo + finished tasks | `routes/console/properties.ts` |

## Changing the schema

Never edit `001_init.sql` once any real data exists. Add a new file, for example `002_add_broker_fee.sql`. It runs automatically on next start (`migrate.ts` runs each file in a transaction and records it). For local development, `npm run db:reset` drops the schema and rebuilds from scratch.

## PostgreSQL conventions

The database is PostgreSQL (`001_init.sql` is the frozen baseline).

| Topic | Rule |
|---|---|
| Ids | `INTEGER GENERATED BY DEFAULT AS IDENTITY`. Insert with `insert()` from `connection.ts`, which appends `RETURNING id` |
| Timestamps | `TIMESTAMPTZ`, default `now()`. The API returns ISO strings (`2025-01-31T09:30:00.000Z`) |
| Calendar dates | `DATE` (deadlines, follow-ups, ownership from/to, deal dates). The API returns `YYYY-MM-DD` |
| Money | Integer rupees |
| Flags | `INTEGER` 0/1, kept on purpose so code such as `t.optional === 1` and `Number(req.body.flag)` is unchanged |
| Append-only audit log, permanent properties | Triggers call `ocean9_block()`; the error handler turns them into a 409 |
| Duplicate open leads | Partial unique indexes `uq_lead_phone`, `uq_lead_email` |

Writing queries: use `?` placeholders (translated to `$1, $2` by `toPg()`), `ILIKE` for case-insensitive search, `ON CONFLICT DO NOTHING` instead of `INSERT OR IGNORE`, and `now()`, `CURRENT_DATE + 2` instead of SQLite date functions. camelCase aliases (`AS createdAt`) are quoted automatically. When a parameter is only used inside `CASE WHEN ? ...` or `? IS NULL`, add a cast (`?::int`, `?::date`, `?::text`) so Postgres can infer its type. All helpers (`all`, `get`, `run`, `insert`, `tx`) are async: always `await` them. A missing `await` on a check such as `canOpenVault()` silently passes it.

`legacy/sqlite-001_init.sql` is the original SQLite schema, kept only for reference and for migrating old data.
