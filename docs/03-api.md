# 03 API reference

Base path `/api`. JSON in, JSON out. Send the login token as `Authorization: Bearer <token>` (tokens in URLs are deliberately not accepted). Errors look like `{ "error": "message", "requestId": "..." }`, and validation errors add `"fields": [{ "field", "message" }]`.

Status codes used: `400` bad input, `401` not signed in, `403` wrong role or locked, `404` not found, `409` rule violated or duplicate, `413` file too large, `429` rate limited.

"Roles" below are the roles allowed to call the endpoint. **city** means staff with a city only see that city (admin and management see all).

## Health

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/health` | public | Uptime check |

## Auth: `routes/auth.ts`

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/auth/otp/request` `{phone}` | public | Send a 6-digit OTP. Max 5 per phone per hour, 10 per IP per 15 min. In dev mode the code is also returned as `devCode` |
| POST | `/auth/otp/verify` `{phone, code, name?, email?, role?, consent?}` | public | Sign in. A new number must send `name` and `consent: true` (role: buyer, seller, broker or developer; optional email sends a welcome email). Code valid 5 min, 5 wrong tries |
| POST | `/auth/login` `{email, password}` | staff | Staff sign in. 10 tries per IP per 15 min |
| GET | `/auth/me` | any signed in | Current user |

## Public website data: `routes/public.ts` (no sign in needed)

| Method | Path | Purpose |
|---|---|---|
| GET | `/public/meta` | Cities, localities, property types |
| GET | `/public/properties` | Search **live** listings. Filters: `city`, `type`, `purpose`, `locality`, `minPrice`, `maxPrice`, `minArea`, `maxArea`, `q`, `sort` (`newest`, `price_asc`, `price_desc`, `area_desc`), `page`, `pageSize` (max 50) |
| GET | `/public/properties/:id` | Listing detail: media, verification ticks, project and plot table, vault status. Non-live listings return 404 unless the caller is staff. Address is hidden until the vault is unlocked |
| GET | `/public/stats` | Counts for the home page |

## Signed-in customers: `routes/account.ts`

| Method | Path | Purpose |
|---|---|---|
| GET | `/account/shortlist` | My shortlist |
| PUT / DELETE | `/account/shortlist/:propertyId` | Save / remove |
| POST | `/account/enquiries` `{propertyId, message?}` | "I'm interested". Creates enquiry, CRM lead (reuses an open lead for the same phone), prospective-buyer relationship, deal at `interest`, and an interaction. Idempotent per customer and property |
| GET | `/account/enquiries` | My enquiries with deal stage and whether documents are unlocked |
| POST | `/account/requirements` | "Tell us what you want". Creates a requirement and a lead |
| GET | `/account/requirements` | The signed-in user's own requirements, newest first |
| POST | `/account/properties` | "Post your property". Creates the property (`submitted`), ownership record, CRM lead, and the verification workflow |
| GET | `/account/my-properties` | Properties I submitted or own |
| GET | `/account/properties/:id/vault` | Document list and legal opinion text. **403 until staff unlock** this buyer's deal (staff roles always allowed) |
| GET | `/account/documents/:id/download` | Stream a document. Same gate. Logs the access |

## Console: leads, `routes/console/leads.ts` (roles: crm, admin, management; city)

| Method | Path | Purpose |
|---|---|---|
| GET | `/console/leads` | List. Filters `status`, `source`, `assignedTo`, `type`, `mine=1` |
| POST | `/console/leads` | Create. 409 if an open lead with the same phone or email exists |
| GET | `/console/leads/:id` | Lead + interaction history + the `requirements` the customer sent from the website |
| PATCH | `/console/leads/:id` | Change status, assignee, next follow-up, notes. `dropped` needs `dropReason` |
| POST | `/console/leads/:id/convert` | Make a customer from the lead |
| POST | `/console/leads/:id/interactions` | Log call/message/etc. and set the next follow-up |
| GET | `/console/leads/meta/assignees` | Staff for dropdowns |

## Console: customers, `routes/console/customers.ts` (crm, admin, management; city)

| Method | Path | Purpose |
|---|---|---|
| GET | `/console/customers?q=` | List and search |
| GET | `/console/customers/:id` | Timeline: relationships, leads, interactions, deals |
| PATCH | `/console/customers/:id/vetting` | Identity, seriousness, financial ticks (AC-5) |
| POST | `/console/customers/:id/interactions` | Add a note or log |

## Console: properties and digilocker, `routes/console/properties.ts` (internal roles; city)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/console/properties` | all internal | List with verification progress. Filters `status`, `q` |
| GET | `/console/properties/:id` | all internal | Detail: tasks, checklist, documents, legal opinion, media, owners, activity |
| PATCH | `/console/properties/:id` | crm, admin, management | Edit listing fields |
| POST | `/console/properties/:id/approve` | management, admin | Go live. 409 unless all tasks done, legal opinion exists and at least one photo exists |
| POST | `/console/properties/:id/reject` `{comment}` | management, admin | Send back to front office |
| POST | `/console/properties/:id/comment` | all internal | Add a logged comment |
| POST | `/console/properties/:id/flag-investment` `{flag}` | management, admin | Mark for company investment |
| POST | `/console/properties/:id/status` | management, admin | `sold`, `rented`, `withdrawn`, `live` |
| POST | `/console/properties/:id/documents` (multipart `file`, `category`) | crm, agent, legal, admin, management | Upload to vault. PDF/JPG/PNG/WebP, max 15 MB, versioned per category |
| GET | `/console/properties/documents/:docId/download` | vault roles | Download. Logged |
| GET | `/console/properties/:id/access-log` | admin, management, legal | Who opened which document |
| PUT | `/console/properties/:id/legal-opinion` | legal, admin | Save the one current opinion |
| POST | `/console/properties/:id/media` (multipart `file`) | media, agent, admin, management | Photo (JPG/PNG/WebP) or MP4/MOV video, max 80 MB. First photo becomes the cover |
| DELETE | `/console/properties/:id/media/:mediaId` | media, admin, management | Remove |

## Console: tasks, `routes/console/tasks.ts`

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/console/tasks` | internal | My open tasks. Management/admin default to escalated tasks. `?all=1` for admin, management, crm shows all open in their city |
| POST | `/console/tasks/:id/complete` `{findings}` | assignee, admin, management | Mark done. Opens the next step. Legal needs an opinion, media needs a photo |
| POST | `/console/tasks/:id/reassign` `{assigneeId}` | admin, management, crm | Move to another person |
| POST | `/console/tasks/:id/skip` | admin, management | Skip an optional step |

## Console: deals, `routes/console/deals.ts` (crm, admin, management; city)

| Method | Path | Purpose |
|---|---|---|
| GET | `/console/deals` | Board data |
| GET | `/console/deals/:id` | Deal, token records, retention percent |
| PATCH | `/console/deals/:id` | Change stage, agreed price, dates. Setting `registrationDate` sets `title_transfer_due` = +60 days. Stage `done` moves ownership and marks the property sold |
| POST | `/console/deals/:id/tokens` | Record a token received |
| POST | `/console/deals/:id/tokens/:tokenId/refund` `{waiveRetention}` | Buyer declined: refund minus retention, cancel deal, re-lock documents. Waiving retention is management/admin only |
| POST | `/console/deals/:id/waive-token` | management, admin. Waive the token and unlock |
| POST | `/console/deals/:id/documents-access` `{unlocked}` | Unlock or lock. 409 unless a token is recorded or waived. CRM also needs all three vetting ticks |

## Console: dashboard and admin

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/console/dashboard` | management, admin, crm | Totals, lead and listing pipelines, sources, deal stages, stuck tasks, approval queue, team performance, recent activity. Also flags overdue tasks |
| GET | `/console/admin/users` | admin, management | Users |
| POST | `/console/admin/users` | admin | Create a user. Staff need email + password (8+), customers need a mobile |
| PATCH | `/console/admin/users/:id` | admin | Change role, active, tier, city, password. You cannot demote or disable yourself |
| GET | `/console/admin/masters` | admin, management, crm | Cities, localities, checklists, workflow |
| POST | `/console/admin/cities` · `/localities` · `/checklists` | admin | Add masters |
| DELETE | `/console/admin/checklists/:id` | admin | Remove a checklist item |
| GET | `/console/admin/audit?entity=` | admin, management | Last 200 audit entries |
| GET | `/console/admin/import/properties/template` | admin | Download the CSV template (header row plus two example rows) |
| POST | `/console/admin/import/properties?dryRun=1` | admin | Body is the CSV text, `Content-Type: text/csv`, up to 2 MB and 500 rows. `dryRun=1` checks everything and saves nothing. Without it the rows are saved |

### CSV import of properties

Columns (header names are not case sensitive, spaces become underscores, unknown columns are ignored and listed):
`external_ref`, `title`, `property_type`, `purpose`, `city`, `locality`, `address`, `area_sqft`, `width_ft`, `length_ft`, `price`, `facing`, `khata`, `approval`, `layout_name`, `description`, `lat`, `lng`, `owner_name`, `owner_phone`, `owner_relationship`.

- **Required in every row:** `external_ref`, `property_type`, `price`, and either `area_sqft` or both `width_ft` and `length_ft` (area is then width x length).
- **Defaults:** `purpose` = sale, `city` = `DEFAULT_CITY`, `title` is built from type and locality, `owner_relationship` = owner.
- **Forgiving input:** `5,40,000` and `₹` in numbers, `+91` in phone numbers, `site`/`villa`/`apartment` for property type.
- **Cities and localities must already exist** (Admin > Masters). A name that does not match is an error on that row. `layout_name` finds or creates the layout.
- **Owner:** `owner_name` and `owner_phone` come together. The customer is found by phone or created, then linked as owner with the note "Imported from CSV".
- **Pairs:** `width_ft` with `length_ft`, `lat` with `lng`.
- **Re-runs:** a row whose `external_ref` already exists is skipped, so the same file can be sent twice safely.
- **All or nothing:** if any row has an error, nothing is saved. The response lists every row with `status` `create`, `skip` or `error` and its messages.
- **Result:** properties are created as `submitted` with the verification tasks, so they go through the normal workflow. Photos and documents are added per property afterwards.
- **Audit:** one `property.import` entry per property, and one `property.import.preview`, `property.import.run` or `property.import.rejected` entry per call.

## Static files

| Path | What |
|---|---|
| `/uploads/<file>` | Public photos and videos only |
| `uploads/private/*` | Not reachable by any URL |
| everything else | The website (single-page app fallback) |
