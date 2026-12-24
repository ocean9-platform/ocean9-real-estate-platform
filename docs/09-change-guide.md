# 09 Change guide

Recipes for the changes you are most likely to make. After any change run:

```bash
npm run typecheck && npm test && npm run build
```

and update the matching document in `docs/` (see the table in [README](../README.md)).

## Where things live

| I want to change | Look in |
|---|---|
| Roles, statuses, deal stages, property types, tier names | `backend/src/config/constants.ts` **and** the matching `CHECK (...)` in `backend/src/db/migrations/001_init.sql` |
| Settings from environment | `backend/src/config/env.ts`, `backend/.env.example`, `deploy/.env.production.example` |
| Workflow steps, deadlines, document checklists, cities, localities (first load) | `masters()` in `backend/src/db/seed.ts` |
| Who can call an API | `requireRole(...)` in the file under `backend/src/routes/` |
| Who sees which menu item | the `roles` list in `frontend/src/components/ConsoleLayout.tsx` |
| Colours, fonts, spacing | CSS variables at the top of `frontend/src/styles.css` |
| Page content | `frontend/src/pages/` |
| Routes (URLs) | `frontend/src/main.tsx` |

## Database changes

Never edit `001_init.sql` after a real database exists. Add a **new** file. Migrations run in file name order, once each, automatically on start (`backend/src/db/migrate.ts`).

### Add a column or table

1. Create `backend/src/db/migrations/002_add_something.sql`:
   ```sql
   ALTER TABLE properties ADD COLUMN corner_plot INTEGER NOT NULL DEFAULT 0;
   ```
2. If a list of allowed values changes (a `CHECK`), drop and re-add the constraint in the migration: `ALTER TABLE x DROP CONSTRAINT x_col_check; ALTER TABLE x ADD CONSTRAINT x_col_check CHECK (col IN (...));`.
3. Run `npm run db:migrate`. For a clean demo database: `npm run db:reset` (**this deletes data; it refuses to run in production**).
4. Add the field to the `zod` schema in the route, to the SQL in the route, to `frontend/src/lib/types.ts`, and to the form or page.
5. Update [02-data-model.md](02-data-model.md).

The build copies `.sql` files to `dist` through `backend/scripts/copy-sql.mjs`. No extra step.

## Backend changes

### Add an endpoint

Open the right file in `backend/src/routes/console/` (or create one and mount it in `backend/src/app.ts` with `requireAuth`):

```ts
propertiesRouter.post(
  "/:id/flag-urgent",
  requireRole("management", "admin"),          // who may call it
  validate(z.object({ reason: z.string().max(200) })),   // checks the body
  wrap((req, res) => {
    const id = Number(req.params.id);
    run("UPDATE properties SET urgent = 1 WHERE id = ?", id);
    audit({ req, action: "property.urgent", entity: "property", entityId: id, after: req.body });
    res.json({ ok: true });
  }),
);
```

Rules: always `requireRole`, always `validate`, always `audit` for anything that changes business data, always parameterised SQL (`?`), never string-built SQL. Add a test in `backend/src/tests/` (`lifecycle.test.ts` for flows, `writes.test.ts` for single endpoints, `smoke.test.ts` for read endpoints; each starts its own PostgreSQL through `testDb.ts`). Remember that every database helper is async: always `await`. Add the endpoint to [03-api.md](03-api.md).

### Change the workflow (steps, owners, deadlines)

The workflow is **data**, not code. Phase 1 uses one fixed workflow per property type (requirement WF-1).

- First load: edit `steps` in `masters()` in `seed.ts`. Position is the order, the same position runs in parallel, `deadline_days` is the allowed time, `assignee_role` is who gets the task.
- Existing database: add a migration that `UPDATE`s or `INSERT`s into `workflow_steps`. Properties already in progress keep their existing tasks. Only new properties get new steps.
- A configurable workflow builder is a deliberate "don't build now" item.

### Change document checklists

Admin can add and remove categories in **Console > Admin > Checklists**. For the first-load defaults edit `common` and `extra` in `masters()`. The PDF says the final lists per property type must be confirmed with the legal team ([10](10-go-live-checklist.md)).

### Change the token retention percentage

Set `TOKEN_RETENTION_PERCENT` in the environment (default 5) and restart. The rule is applied in `backend/src/routes/console/deals.ts` when a token is declined; only management or admin can waive it. The percentage, the amount and the refund rules are **open business decisions**.

### Add a city

Admin screen: **Console > Admin > Cities** and **Localities** (admin only), or add them to `masters()`. New cities need no code change. Staff can be tied to a city (they then only see that city's data); admin and management always see all cities (`cityScope` in `backend/src/middleware/roles.ts`).

### Add a role

1. Add it to `ROLES` in `constants.ts`, and to `INTERNAL_ROLES` or `EXTERNAL_ROLES`.
2. Add it to the `CHECK (role IN (...))` on `users` through a new migration (`ALTER TABLE users DROP CONSTRAINT users_role_check`, then add it again with the new list).
3. Add it to the `requireRole(...)` calls that should allow it.
4. Add menu entries in `ConsoleLayout.tsx`.
5. Update [04-middleware-security.md](04-middleware-security.md).

### Swap the SMS provider

Only `backend/src/services/sms.ts` knows about the provider. Replace the `fetch` call with your provider's API and keep the `sendSms(phone, message)` signature. Add the keys to `.env.production`. Test with a real number before launch. The existing MSG91 call was written from the documented API shape and has **not** been tested with a live account.

### Add a reset-password button (known gap)

The API already accepts `PATCH /api/console/admin/users/:id` with `password`. Add a button in `frontend/src/pages/console/Admin.tsx` next to Enable/Disable that prompts for a new password and calls it.

## Frontend changes

### Change the look

Edit the variables at the top of `frontend/src/styles.css`:

```css
--brand: #0b5d6b;     /* main colour */
--accent: #e8a33d;    /* highlight */
```

Also update `theme_color` in `frontend/public/manifest.webmanifest`, the `<meta name="theme-color">` in `frontend/index.html`, and `frontend/public/icon.svg`.

### Add a public page

1. Create `frontend/src/pages/public/MyPage.tsx`.
2. Add `<Route path="my-page" element={<MyPage />} />` inside the `PublicLayout` group in `frontend/src/main.tsx`.
3. Link to it from `PublicLayout.tsx`.

### Add a console page

Same, inside the `console` group, plus an entry with `roles` in `ConsoleLayout.tsx`. Hiding a menu item is not security. The API's `requireRole` is.

### Change wording, terms, privacy

The Terms and Privacy pages in `frontend/src/pages/public/Account.tsx` (`Legal`) are **drafts**. Have a lawyer replace them before launch.

## Infrastructure changes

### Move existing SQLite data to PostgreSQL (only if a real SQLite database exists)

The code already runs on PostgreSQL. If you have a SQLite file with real data (not just the demo seed), load it once: run the migrations on the empty Postgres database, then copy table by table in foreign-key order from the SQLite file (`legacy/sqlite-001_init.sql` shows the old shape). Convert text dates to `timestamptz` / `date`, and after copying run `SELECT setval(pg_get_serial_sequence('<table>','id'), (SELECT MAX(id) FROM <table>))` for every table so new rows do not reuse ids. Run the tests against the target database, and keep the SQLite file as a backup.

### Move uploads to S3

Replace the `multer` disk storage and the file-serving routes in `routes/console/properties.ts` and `routes/public.ts`. Public photos can go behind a CDN. **Private documents must stay private**: a private bucket, short-lived signed URLs, and still log every access in `document_access_log`.

### Add a staff second factor (known gap, requirement AC-2)

Add a TOTP step to `POST /api/auth/staff-login` after the password check (library such as `otplib`), store the secret per user in a new migration, and add a setup screen. Do this before launch if staff handle private documents.

## Phase 2 hooks already in place

| Phase 2 item | What exists | What is missing |
|---|---|---|
| Customer tiers (Platinum, Gold, Silver, Regular) | `users.tier`, `properties.visibility`, and the tier names in `constants.ts` | Rules for who sees what and when; prices and time windows (open decisions) |
| Subscriptions | `subscriptions` table | Payment provider, billing screens |
| Broker and developer portals | Roles `broker` and `developer`, `projects` table, `ownership_records` relationships | Their own screens, fee model |
| More cities | Cities and localities are data | Staff per city, local content |
| Payments / escrow | Token is only **recorded** by staff | Deliberately out of scope: "don't build now" |

## Things the PDFs say not to build now

Online payments and escrow, AI features, telephony integration, a custom workflow builder, and native mobile apps. Keep them out until the internal-use period shows they are needed ([08](08-operations-runbook.md)).
