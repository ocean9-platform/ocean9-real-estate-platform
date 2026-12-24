# 10 Go-live checklist and open decisions

Use this as the single list of what must be decided and done before real customers use the site.

## A. Business decisions still open

The requirements PDF has a "decisions before building" table. The build uses **placeholder defaults** for each one so the software works. They must be replaced by your real answers.

| Decision | Placeholder in this build | Who decides | Where to change it |
|---|---|---|---|
| Document checklist per property type | Common list plus extras per type (`masters()` in `seed.ts`) | Legal team | Console > Admin > Checklists |
| Workflow steps, owners and deadlines | Submission, front office (2 days), field visit (4), legal (5), media (4), management approval (2). Field, legal and media run in parallel | Operations head | `masters()` in `seed.ts`, or a migration ([09](09-change-guide.md)) |
| Token amount and refund rules | Any amount recorded by staff. 5% retained on decline. Management may waive | Management | `TOKEN_RETENTION_PERCENT`, `routes/console/deals.ts` |
| Customer tier names, prices, time windows | Names only (Platinum, Gold, Silver, Regular). No prices, no release windows | Management | Phase 2 |
| Broker and developer fee model | Not built | Management | Phase 2 |
| Cities and localities to launch with | Mysore (6 localities) and Bengaluru (2) | Management | Console > Admin > Masters |
| Who can approve, waive, edit | Management and admin approve. Only they waive. CRM edits listings | Management | `requireRole(...)` in `backend/src/routes/` |
| Legal opinion template | Verdict (clear, clear with conditions, not clear) and a written summary. One current opinion per property. No attached file | Legal team | `legal_opinions` table, Properties page |
| Terms of use and privacy text | **Draft placeholders** in `pages/public/Account.tsx` | **A lawyer** | Same file |

## B. Technical and hosting decisions

| Decision | Recommendation | Status |
|---|---|---|
| Domain name | A short `.in` or `.com` name matching the brand. See [07](07-domain-dns-ssl.md) | Open |
| Hosting provider and region | A VPS in an Indian data centre ([06](06-deployment-hosting.md)) | Open |
| SMS provider and DLT registration | MSG91 or similar. Register sender ID and templates early. It takes days | Open. Adapter **untested** |
| Off-server backup destination | Object storage or provider snapshots ([08](08-operations-runbook.md)) | Open |
| Managed PostgreSQL provider and region | Mumbai or another Indian region. Bundled `db` container is an option for the first server | Open. Code runs on PostgreSQL |
| Error tracking and uptime monitoring | Sentry and an external uptime check | Open |
| Email for staff and support | Needed for `ACME_EMAIL`, support, and legal contact | Open |

## C. Known gaps to close or accept

Be honest with yourself about each one before launch.

| Gap | Risk | Suggested action |
|---|---|---|
| No staff second factor (requirement AC-2 asks for it) | A stolen staff password exposes private documents | Add TOTP before launch ([09](09-change-guide.md)) |
| Login token stored in the browser (`localStorage`) | A script injection bug could steal it | Keep dependencies updated. Consider cookie sessions later |
| In-memory rate limiter | Resets on restart. Does not work across several servers | Fine for one server. Redis later |
| No image compression or CDN | Slow pages on mobile with large photos | Resize before upload for now. Add processing and a CDN later |
| Single-page app | Weaker search engine indexing than server-rendered pages | Add server rendering or pre-rendering if SEO matters |
| No staff password-reset button | Admin must call the API | Add the button ([09](09-change-guide.md)) |
| No self-service data deletion | DPDP data-principal rights | Define a manual process with your lawyer |
| `npm audit` reports 3 issues (2 high, 1 moderate) | **zod 3** (backend): memory exhaustion on oversized arrays, so cap array sizes in schemas. **react-router 6** (frontend): open redirect and ReDoS in route matching; the SSR items do not apply because this is a client-only app. Fixes need major upgrades (zod 4, react-router 7) | Schedule the upgrades and rerun the tests. Until then never pass user-supplied URLs to `<Link>` or `navigate()` |
| Docker, Caddy and `deploy.sh` never executed | May need small fixes | Deploy to staging first |
| MSG91 adapter never run against a live account | OTP may fail | Test with real numbers on staging |
| Not tested in a real browser or on a real phone | Layout or interaction bugs | Do section E |

## D. Pre-launch technical checklist

- [ ] `npm run typecheck && npm test && npm run build` pass on the commit you will deploy
- [ ] Deployed to a **staging** server first and the whole acceptance scenario (section F) passed there
- [ ] `JWT_SECRET` is a fresh random value (`openssl rand -hex 48`), not reused anywhere
- [ ] `OTP_DEV_MODE=false` and a real OTP arrives on a real phone
- [ ] `CORS_ORIGIN` is exactly `https://<your domain>`
- [ ] No demo data: nothing was loaded with `npm run db:seed`. Only `bootstrap` was run. No `Ocean@9demo` accounts exist
- [ ] First admin created with a long unique password. Real staff created. Demo logins do not work
- [ ] HTTPS valid on the domain, and `http://` redirects to `https://`
- [ ] `https://<domain>/api/health` returns ok
- [ ] Private documents are not reachable by URL when signed out (try a known upload path)
- [ ] Database backup runs daily, **a copy is stored off the server**, and a **restore was practised** ([08](08-operations-runbook.md))
- [ ] Uploads are backed up too
- [ ] Uptime monitor and disk alert are on
- [ ] Server firewall allows only 22, 80, 443. SSH uses keys only
- [ ] Staff second factor added, or the risk accepted in writing
- [ ] Docker log size limit set
- [ ] A release tag exists (`git tag v1.0.0`) for rollback

## E. Pre-launch quality checklist

- [ ] Opened every public and console page on a real Android phone and an iPhone, including search, property detail, sign in, post property, shortlist
- [ ] Checked at 360, 768 and 1280 pixel widths in a desktop browser
- [ ] Lighthouse run on the home, search and property pages. Fix large problems (target: performance and accessibility above 80)
- [ ] Install-to-home-screen works (PWA). The service worker only caches the app shell and viewed listing images; there is no dedicated offline page
- [ ] Real photos and real property text replace any demo content
- [ ] Terms and Privacy replaced with lawyer-approved text
- [ ] Contact details, address and company name are correct in the footer
- [ ] A lawyer reviewed the product against **DPDP Act** (consent, purpose, data principal rights, breach notice) and **RERA** (what you may advertise and say about properties)
- [ ] The team has been trained and each person signed in with their own account

## F. Acceptance scenario ("done when")

The PDFs define the first version as done when one real property can go through the whole path and the team stops using WhatsApp and spreadsheets for it. Run this on staging, then once on the live site with a real property:

1. A seller signs up with a mobile OTP and posts a property with photos and consent.
2. A CRM user sees the lead and the property, assigns it, and records a call.
3. The workflow tasks appear for front office, field agent, legal and media. Field, legal and media can be worked in parallel.
4. Legal records an opinion (summary and verdict). Media uploads photos. Documents go into the **private** vault and every view is logged.
5. Management approves. The property goes live, and appears on the public search with a map and the verified badge.
6. A buyer signs up, shortlists it, and enquires. CRM gets the lead with the property attached.
7. Staff create a deal, record a token, and unlock documents for the buyer according to your rules.
8. The deal moves through agreement, registration and title transfer. Ownership changes only after the waiting period (60 days by default, `TITLE_TRANSFER_DAYS`).
9. An admin opens the audit log and sees every one of those actions, with who and when. Nothing can be edited or deleted.
10. The management dashboard shows the counts correctly.

## G. After launch

Follow the internal-use period in [08](08-operations-runbook.md). Review this checklist every time a new city or a Phase 2 item is added.

## H. Planned work, not started (agreed with the PM; build order)

The database is on PostgreSQL (`001_init.sql` is the baseline). Items below are not built yet. Follow [09](09-change-guide.md): new migration files only, `requireRole` + `validate` + `audit` on every endpoint, update the matching doc.

| # | Item | Notes | Blocked by |
|---|---|---|---|
| 1 | `004` migration (`002` is plot width and length, `003` is the CSV import reference) | Add plot status `hold`; layout plan image reference on `projects`; site-visit request tracking; Digilocker document statuses | Hold duration and who may place one |
| 2 | Business settings | `settings` table, admin screen, public read endpoint, audited. WhatsApp number and display payment details editable without a deploy | Which payment details are shown publicly |
| 3 | CSV import for properties | **Built.** Admin > Import, dry run first, `external_ref` per row so re-runs do not duplicate. Imported rows start as `submitted`. See [03](03-api.md) | None |
| 4 | Object storage | Public photos and videos in S3 behind CloudFront. Legal documents in a private bucket with expiring links, every access written to `document_access_log`. Compress images on upload | Company AWS account |
| 5 | Staff 2FA | TOTP with recovery codes, secret stored encrypted. Required for every role that can open the vault | PM confirms authenticator app is acceptable |
| 6 | Secrets | Secrets Manager (or equivalent) in staging and production, separate per environment. Keys: `JWT_SECRET`, `SMS_API_KEY`, database credentials | Company AWS account |
| 7 | Staging | Dedicated staging instance on AWS (set up by Pavan), RDS PostgreSQL with `DATABASE_SSL=true`. Run a backup and restore drill | Company AWS account |

Open questions for the review call: who owns and pays for the cloud account (preferred: AWS, Mumbai, RDS PostgreSQL, company billing); whose Git repository this goes to (no Git history exists in the folder yet); Hold duration; public payment details; staff 2FA method; P1 launch date.

Until the AWS account exists, develop locally with `npm run dev:db` or a Docker PostgreSQL 16 container (`DATABASE_URL` defaults match `ocean9`/`ocean9`/`ocean9` on port 5432). A one-page summary for the call is in `RealEstateProject/Ocean9-Call-Plan.docx`.
