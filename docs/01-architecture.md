# 01 Architecture

## The three surfaces

```
 Phone / laptop browser
        │  HTTPS
        ▼
 ┌──────────────┐     ┌────────────────────────────────────────────┐
 │ Caddy        │────▶│ Node process (one container)               │
 │ HTTPS, gzip  │     │  Express API  (/api/*)                     │
 └──────────────┘     │  Static website  (frontend/dist, PWA)      │
                      │  Public photos   (/uploads/*)              │
                      └───────┬───────────────────┬────────────────┘
                              │                   │
                     ┌────────▼───────┐   ┌───────▼─────────────────┐
                     │ PostgreSQL     │   │ uploads/public (photos) │
                     │ (db container) │   │ uploads/private (docs)  │
                     └────────────────┘   └─────────────────────────┘
                              ▲
                  SMS provider (OTP) ── called by services/sms.ts
```

1. **Public website**: React single-page app, mobile first, installable (PWA).
2. **Internal console**: the same React app under `/console`, desktop first, readable on phones. Agents' "My tasks" is built for phones.
3. **API**: Express + TypeScript under `/api`. The built website is served by the same process, so there is one thing to run and one address to point the domain at.

In development they run separately (website on 5173 forwards `/api` to the API on 4000).

## Technology choices

| Layer | Used | Why | PDF said |
|---|---|---|---|
| Frontend | React 18 + TypeScript + Vite, React Router | Fast to build, one codebase for public and console, easy PWA | Next.js + Tailwind (suggested) |
| Styling | Hand-written `styles.css` with CSS variables | No build plugin, brand colours change in one place | Tailwind (suggested) |
| Maps | Leaflet. Street tiles from CARTO (OpenStreetMap data), satellite tiles from Esri | Free, no API key to start | Google Maps or Mapbox |
| Backend | Node 20+, Express, TypeScript, zod validation | Mainstream, small, easy for two developers | NestJS or Django, "whichever your team knows" |
| Database | PostgreSQL 16 (`pg` driver, async) | Matches the PDF, concurrent writers, several app servers, managed backups | Managed PostgreSQL in an Indian region |
| Auth | Phone OTP (customers), email + password (staff), signed JWT | Matches AC-1, AC-2 | OTP via MSG91 or similar |
| Files | Local disk, `uploads/public` and `uploads/private` | Simple. Private folder is never served by a URL | S3-compatible + CDN |
| Hosting | Docker + Caddy on one VM | Auto HTTPS, one command deploy | Not specified |

### Where this build differs from the PDF's suggestion, and what to do about it

The PDF suggested Next.js, PostgreSQL and S3. The database is now PostgreSQL. The website is still a Vite single-page app and uploads are still on local disk. Each substitution is isolated:

| Swap | Effort | How |
|---|---|---|
| Local disk to S3 | Small | Uploads are written in `routes/console/properties.ts` (multer) and read in `routes/account.ts` and the console download route. Replace those three spots with an S3 client and signed URLs. |
| Vite SPA to Next.js | Large | Only needed if search-engine ranking of listing pages matters. The listing pages are client-rendered today, which search engines index less reliably. See "SEO" in [05](05-frontend.md). |
| Leaflet to Google Maps | Small | Isolated in `ListingMap` in `components/common.tsx`. |

**Storage limit to know:** uploads sit on one server's disk, so run one app server until you move them to object storage.

## Request flow (one example: "I'm interested")

1. Browser calls `POST /api/account/enquiries` with the login token.
2. Middleware runs in order (see [04](04-middleware-security.md)): security headers, CORS, JSON parse, request id and log, rate limit, authenticate.
3. The handler validates the body, then in **one database transaction**: finds or creates the CRM lead (blocking duplicates), creates the enquiry, records a prospective-buyer relationship, creates the deal, logs an interaction.
4. The audit log gets a row. The CRM person sees the lead and deal on their console.

## Key design rules (keep these when changing things)

- **Every business record has `city_id`.** Staff with a city only see that city. Admin and management see all (`middleware/roles.ts`).
- **Properties are permanent.** A trigger blocks deleting them. Only status changes. Ownership changes add rows to `ownership_records`.
- **The audit log is append-only.** Triggers block update and delete.
- **No property goes live without verification and approval.** Enforced in code (`routes/console/properties.ts`, approve) and in public queries (`status = 'live'` only).
- **Private documents are never served by URL.** They live in `uploads/private` and are streamed only through authorised routes that log the access.
- **Business rules live in one place.** Roles, statuses and the 60-day rule are in `config/constants.ts`. Workflow steps, document checklists and cities are data in the database, not code.

## Changing the stack later

Because all browser traffic goes through `frontend/src/lib/api.ts` and all data access through `backend/src/db/connection.ts`, the two most likely future changes (hosting the API separately, moving the database to a managed service such as AWS RDS) each touch one file. Moving to RDS only needs `DATABASE_URL` and `DATABASE_SSL=true`. To host the API on a different address, set `VITE_API_URL` at build time and `CORS_ORIGIN` on the server.
