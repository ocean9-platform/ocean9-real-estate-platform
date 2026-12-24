# 04 Middleware and security

"Middleware" is the code every request passes through before it reaches a route. All of it is in `backend/src/middleware/`, and the order is set in one place: `backend/src/app.ts`.

## The pipeline, in order

| # | Step | File | What it does |
|---|---|---|---|
| 1 | Security headers | `helmet` in `app.ts` | `X-Content-Type-Options`, `X-Frame-Options`, referrer policy and more |
| 2 | CORS | `cors` in `app.ts` | Only origins in `CORS_ORIGIN` may call the API from a browser |
| 3 | JSON body | `express.json` | Max 1 MB |
| 4 | Request id and log | `requestLogger.ts` | Gives each request an id (returned as `X-Request-Id`) and logs method, path, status, time and who |
| 5 | Rate limit | `rateLimit.ts` | 300 requests per minute per IP for `/api`. Stricter limits are added on OTP and login routes |
| 6 | Authenticate | `auth.ts` | Reads the Bearer token, **re-loads the user from the database** (so a disabled user or changed role takes effect immediately), sets `req.user` |
| 7 | Role check | `roles.ts` `requireRole(...)` | 403 if the role isn't allowed. Used per route |
| 8 | City scope | `roles.ts` `cityScope()` | Adds `city_id = ?` to list queries for staff tied to one city |
| 9 | Validate | `validate.ts` | zod schema on body or query. Bad input gets a 400 with field messages |
| 10 | Handler | `routes/*` | Business logic, then `audit()` for important actions |
| 11 | Not found / error | `errorHandler.ts` | Clean JSON errors. Database constraint errors become 409. In production the internal error text is hidden |

Adding a new protected route looks like this:

```ts
router.post("/thing", requireAuth, requireRole("crm", "admin"), validate(schema), wrap(async (req, res) => { ... }));
```

## Authentication

| Who | How | Details |
|---|---|---|
| Buyers, sellers, brokers, developers | Phone OTP | 6-digit code, **stored hashed**, valid 5 minutes, 5 wrong attempts then it stops working, max 5 codes per phone per hour. New numbers must give name, role and consent |
| Staff | Email + password | bcrypt hashed. 10 attempts per IP per 15 minutes |
| After login | Signed JWT, 7 days by default | `JWT_SECRET` must be a long random value. The server **refuses to start in production** with a weak secret or with `OTP_DEV_MODE=true` |

### Known gaps (be aware before going live)

| Gap | Risk | Recommended fix |
|---|---|---|
| No second login step for staff (requirement AC-2 asks for one) | A stolen staff password gives console access | Add TOTP (authenticator app) on `/auth/login`. A new `totp_secret` column on `users` and a second step in `routes/auth.ts` |
| Token is kept in browser `localStorage` | A script injected into the page could read it | The site renders no raw HTML from users. For stronger protection move to an HttpOnly cookie plus CSRF protection |
| Rate limiter is in memory | Resets on restart and does not work across several servers | Move to Redis if you run more than one server |
| No log-out-everywhere | A leaked token works until it expires (7 days) | Shorten `JWT_EXPIRES_IN` or add a token version column to `users` |
| Photos are public files | Anyone with the link can view | Intended: listing photos are public. Documents are not |

## Roles and what they can reach

| Capability | buyer / seller / broker / developer | crm | agent | legal | media | management | admin |
|---|---|---|---|---|---|---|---|
| Public site, shortlist, enquire, post property | yes | | | | | | |
| Console dashboard | | yes | | | | yes | yes |
| Leads, customers, deals | | yes | | | | yes | yes |
| Properties list and detail | | yes | yes | yes | yes | yes | yes |
| My tasks, complete own tasks | | yes | yes | yes | yes | yes | yes |
| Edit listing fields | | yes | | | | yes | yes |
| Upload to digilocker | | yes | yes | yes | | yes | yes |
| Write legal opinion | | | | yes | | | yes |
| Upload photos and video | | | yes | | yes | yes | yes |
| Approve, send back, withdraw, flag investment | | | | | | yes | yes |
| Waive token or retention | | | | | | yes | yes |
| Unlock documents for a buyer | | yes (after vetting) | | | | yes | yes |
| Reassign tasks | | yes | | | | yes | yes |
| Create users, change roles, masters | | | | | | view only | yes |
| Read audit log | | | | | | yes | yes |

The authoritative version is the `requireRole(...)` call on each route. The test `lifecycle.test.ts` checks the most important of these.

## Document protection (the "digilocker")

1. Files are saved with a random name in `uploads/private/`. The original name is kept only in the database.
2. No URL maps to that folder. A route streams the file only after checking the caller is a vault-allowed staff role **or** is the buyer on a deal whose `documents_unlocked = 1`.
3. Every download is written to `document_access_log` (who, which document, when, IP).
4. Unlocking requires a recorded or waived token. CRM staff also need all three buyer-vetting ticks. Management can override.
5. If a buyer declines and the token is refunded, documents are locked again automatically.

The legal opinion text is treated the same way: the public listing shows only the verdict (clear / with conditions / not clear), and the full text appears only in the unlocked vault.

## Audit log

`services/audit.ts` writes one row for each important action: sign up, staff login, lead create/update/convert, property submit/edit/approve/reject/status, task complete/reassign/skip, document upload, legal opinion, media upload, token record/refund/waive, document lock/unlock, user and master changes. Database triggers make `audit_log` impossible to update or delete. Admin and management read it under Console > Admin > Audit log, and each property has an Activity tab.

## Uploads

Allowed types are checked by MIME type: documents are PDF, JPG, PNG, WebP (15 MB). Media is JPG, PNG, WebP, MP4, MOV (80 MB). **MIME types come from the browser and can be faked.** For a stricter check add a file-signature check (for example the `file-type` package) before saving, and virus scanning if documents come from the public.

## Privacy and compliance

The PDF asks you to confirm obligations under India's data protection law and RERA rules for brokers and developers with a lawyer before launch. In this build: consent is recorded at signup (`users.consent_at`), only needed fields are collected, documents are private, and access is logged. The Terms and Privacy pages in the site are **drafts** and must be replaced with lawyer-approved text.
