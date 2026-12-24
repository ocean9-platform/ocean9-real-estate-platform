# Ocean@9 Real Estate Platform

A curated, verified property platform for Mysore (built for many cities). One codebase holds everything:

| Part | What it is | Folder |
|---|---|---|
| **Public website** | Mobile-first PWA for buyers and sellers (search, map, listing pages, OTP login, post property) | `frontend/src/pages/public` |
| **Internal console** | CRM, verification workflow, digilocker, deals, dashboard, admin | `frontend/src/pages/console` |
| **API** | Express + TypeScript, role-based, audited | `backend/src` |
| **Database** | PostgreSQL with versioned SQL migrations | `backend/src/db` |
| **Deployment** | Dockerfile, Docker Compose, Caddy (auto HTTPS), CI | `deploy/`, `.github/` |
| **Documentation** | Everything below | `docs/` |

Built from the three requirement PDFs in the parent folder (`RealEstateProject/`). Phase 1 (MVP) is implemented. Phase 2 and 3 are listed in [docs/00-overview.md](docs/00-overview.md).

---

## Quick start (local, about 2 minutes)

Requirements: **Node.js 20 or newer** and npm. No Docker and no PostgreSQL install are needed: `npm run dev:db` starts a local PostgreSQL for you (or point `DATABASE_URL` at one you already have).

```bash
cd RealEstateProject/ocean9-platform
cp backend/.env.example backend/.env     # settings (defaults work for local)
npm run setup                            # installs packages
npm run dev:db                           # terminal 1: local PostgreSQL on port 5432 (leave running)
npm run db:reset                         # terminal 2, first time only: create tables and load demo data
npm run dev                              # terminal 2: API (4000) and website (5173) together
```

Open **http://localhost:5173**.

| To try | Do this |
|---|---|
| Buyer | Sign in with mobile **9845000002**. The OTP is shown on screen in development mode. |
| Seller | Mobile **9845000001** |
| Staff console | Go to **/staff** and use any of the accounts below |

Staff demo accounts, password `Ocean@9demo`:

| Email | Role | Sees |
|---|---|---|
| `admin@ocean9.in` | Admin | Everything, users, masters |
| `manager@ocean9.in` | Management | Dashboard, approvals, waivers |
| `crm@ocean9.in` | CRM / front office | Leads, customers, deals |
| `agent@ocean9.in` | Field agent | My tasks (phone friendly) |
| `legal@ocean9.in` | Legal | Legal opinions |
| `media@ocean9.in` | Media | Photo and video upload |

Demo data is for development only. Production uses `npm run bootstrap` instead (see [deployment](docs/06-deployment-hosting.md)).

## Commands

Run from the `ocean9-platform` folder.

| Command | What it does |
|---|---| 
| `npm run setup` | Install packages |
| `npm run dev:db` | Start a local PostgreSQL (embedded, data in `backend/data/pg`). Leave it running |
| `npm run dev` | API and website together with auto reload |
| `npm run dev:api` / `npm run dev:web` | Run only one of them |
| `npm run db:migrate` | Apply new migrations |
| `npm run db:reset` | **Development only.** Wipe the database and reload demo data (refuses to run in production) |
| `npm run typecheck` | Check types in backend and frontend |
| `npm test` | End-to-end tests of the whole lifecycle |
| `npm run build` | Production build of both |
| `npm start` | Run the built server (serves API and website on one port) |
| `npm run bootstrap -w backend -- admin@you.in "Password123!" "Your Name"` | Create masters and the first admin (production) |
| `npm run backup -w backend` | Database backup with `pg_dump` (needs the PostgreSQL client tools) |

## Folder map

```
ocean9-platform/
├── backend/
│   ├── src/
│   │   ├── config/          env.ts (settings), constants.ts (roles, statuses, business rules)
│   │   ├── db/              connection, migrations/*.sql, seed.ts, bootstrap.ts, reset.ts
│   │   ├── middleware/      requestLogger, rateLimit, auth, roles (+city scope), validate, errorHandler
│   │   ├── services/        workflow engine, OTP, SMS adapter, audit log
│   │   ├── routes/          auth, public, account, console/{leads,customers,properties,tasks,deals,dashboard,admin}
│   │   ├── tests/           lifecycle, smoke and writes tests (real PostgreSQL)
│   │   ├── app.ts           builds the Express app (middleware order lives here)
│   │   └── server.ts        starts the server
│   ├── scripts/             backup.mjs, copy-sql.mjs
│   ├── uploads/             photos (public/) and documents (private/). Not committed.
│   └── data/                local development PostgreSQL files. Not committed.
├── frontend/
│   ├── src/
│   │   ├── lib/             api client, auth, helpers, formatting
│   │   ├── components/      layouts and shared pieces
│   │   ├── pages/public/    website screens
│   │   ├── pages/console/   internal screens
│   │   ├── styles.css       the whole design system (colours are CSS variables at the top)
│   │   └── main.tsx         all routes
│   └── public/              manifest, icon, service worker (PWA)
├── deploy/                  Dockerfile, docker-compose.yml, Caddyfile, deploy.sh, .env.production.example
├── docs/                    full documentation (start at the table below)
└── .github/workflows/       CI
```

## Documentation

| Doc | Read it to learn |
|---|---|
| [00 Overview](docs/00-overview.md) | Product, users, journeys, phases, what is built and what is not |
| [01 Architecture](docs/01-architecture.md) | Technology choices, how the pieces fit, why |
| [02 Data model](docs/02-data-model.md) | Every table, status flow, rules |
| [03 API](docs/03-api.md) | Every endpoint and who may call it |
| [04 Middleware and security](docs/04-middleware-security.md) | The request pipeline, roles, OTP, audit |
| [05 Frontend](docs/05-frontend.md) | Screens, routing, design system, PWA |
| [06 Deployment and hosting](docs/06-deployment-hosting.md) | Server setup to live site |
| [07 Domain, DNS, SSL](docs/07-domain-dns-ssl.md) | Public domain and HTTPS |
| [08 Operations runbook](docs/08-operations-runbook.md) | Backups, monitoring, incidents |
| [09 How to change things](docs/09-change-guide.md) | Recipes for common future changes |
| [10 Go-live checklist and open decisions](docs/10-go-live-checklist.md) | What to decide and verify before launch |
