# 05 Frontend

React 18 + TypeScript + Vite. One app, two areas: the public website (`/`) and the internal console (`/console`). Source is in `frontend/src`.

## Routes (all defined in `src/main.tsx`)

### Public website (layout: `components/PublicLayout.tsx`)

| Path | Screen | File | Requirement / design |
|---|---|---|---|
| `/` | Home: hero, search box, "three checks", verified listings, post-property banner | `pages/public/Home.tsx` | Home design |
| `/search` | Results with filters, sort, **list and map** views, pagination | `Search.tsx` | SD-1, SD-2, "Plots in Mysore" design |
| `/property/:id` | Listing detail: gallery, key facts, **how Ocean@9 verified this**, plot table for layouts, "Unlock documents", "I'm interested", share, WhatsApp | `PropertyDetail.tsx` | PR-6, SD-4, detail and layout designs |
| `/login`, `/signup` | Mobile OTP sign in and account creation (role cards, consent) | `PhoneAuth.tsx` | AC-1, login/signup designs |
| `/staff` | Staff email + password sign in | `StaffLogin.tsx` | AC-2 |
| `/post` | Post your property, 3 steps | `Forms.tsx` | PR-1, post-property design |
| `/requirement` | Tell us what you want | `Forms.tsx` | SD-5 |
| `/shortlist` | Saved listings | `Account.tsx` | SD-3 |
| `/account` | My enquiries (with deal stage and lock state) and my properties | `Account.tsx` | |
| `/legal/terms`, `/legal/privacy` | **Draft** legal pages | `Account.tsx` | Replace before launch |

### Internal console (layout: `components/ConsoleLayout.tsx`, needs an internal role)

| Path | Screen | Roles |
|---|---|---|
| `/console` | Dashboard (agents, legal and media are sent to tasks instead) | management, admin, crm |
| `/console/tasks` | **My tasks**: card list built for phones, record findings, overdue marker | all internal |
| `/console/leads`, `/leads/:id` | Leads list with filters, add lead, detail with log, qualify, convert, drop | crm, admin, management |
| `/console/customers`, `/customers/:id` | Customers, timeline, vetting checklist, relationships | crm, admin, management |
| `/console/properties`, `/properties/:id` | List, and detail with the **verification stepper**, tasks, legal opinion, digilocker tab, media tab, ownership history, activity, approve / send back / comment | all internal (actions depend on role) |
| `/console/deals`, `/deals/:id` | Kanban board by stage; deal page with token record, refund, waive, unlock documents, agreement and registration | crm, admin, management |
| `/console/admin` | Users, masters, checklists, workflow view, audit log | admin (edit), management (view) |

The sidebar only shows links the signed-in role can use. The server enforces roles regardless of what the screen shows.

## Design system

Everything visual is in `src/styles.css`. The brand colours are CSS variables at the top of that file:

```css
--brand: #0b5d6b;   /* deep teal */   --accent: #e8a33d; /* amber button */
--brand-dark, --brand-light, --ink, --muted, --line, --bg, --good, --warn, --bad
```

Change those and the whole site and console re-colour. Fonts are Inter (text) and Playfair Display (headings), loaded from Google Fonts in `index.html`.

Responsive behaviour:

| Width | Behaviour |
|---|---|
| Phones (under 760px) | Bottom tab bar (Home, Search, Shortlist, Account), sticky "I'm interested" bar on listing pages, single-column forms, slide-in console menu, bigger touch targets (44px) |
| Tablets (under 960px) | Filters wrap to 3 columns, detail page stacks, dashboard cards stack |
| Desktop | Sticky price card, 6-column filter row, console sidebar |

Reduced-motion preferences are respected. Controls have visible keyboard focus. Images use `loading="lazy"`.

## PWA

`public/manifest.webmanifest`, `public/icon.svg` and `public/sw.js`. The service worker is registered only in production builds. It caches the app shell and viewed images, falls back to the home page when offline, and **never caches `/api` calls**. Chrome and Safari then offer "Install" / "Add to Home Screen". For App Store style PNG icons, add 192 and 512 px PNG versions to the manifest.

## How the frontend talks to the server

All calls go through `src/lib/api.ts` (adds the token, turns errors into `ApiError`, handles 401 by signing out). Screens load data with the `useLoad` hook and show a spinner, an error with retry, or an empty state. Toast messages come from `useUi().toast()`. The signed-in user comes from `useAuth()`. The shortlist heart state comes from `useShortlist()`.

In development Vite forwards `/api` and `/uploads` to port 4000 (`vite.config.ts`). In production the API serves the built website itself. If you host the website and API on different addresses, build with `VITE_API_URL=https://api.example.in` and set `CORS_ORIGIN` on the server.

## Known limitations

| Item | Detail | Fix |
|---|---|---|
| SEO | Listing pages are rendered in the browser. Google can index them but less reliably than server-rendered pages. The PDF flagged SEO as important for listings | Move the public site to Next.js (the API stays as is), or add pre-rendering for listing pages. Also add a sitemap and per-page titles and meta tags |
| Per-page title | The page title is the same everywhere | Set `document.title` per page, or use a head library |
| Images | Served at original size | Compress on upload (for example with `sharp`) and serve through a CDN |
| Maps | Leaflet with free CARTO street tiles and Esri satellite tiles. Both have fair-use limits and terms. Satellite imagery in Mysore can be old or low resolution at the highest zoom | Move to a paid tile provider or Mapbox/Google before high traffic, and check the tile terms for commercial use |
| Plot outline accuracy | The plot rectangle is drawn from width and length around the saved map point. It shows size and orientation (north up), **not the legal boundary**. Pins for seeded demo listings are random points near the locality | Staff set the real point (`lat`, `lng`) on each listing. Use the survey sketch for boundaries. Say so in the terms |
| Offline | Only the shell works offline | Expected |
| Browser testing | Built and typechecked but **not visually reviewed in a browser or on a real phone in this build** | Do a manual pass on phone and desktop. See the go-live checklist |
| Accessibility | Labels, focus styles, dialog roles are in place. No automated audit has been run | Run Lighthouse and axe |
| Placeholder images | Demo listings use 6 stock photos stored in `frontend/public/demo/` and shared by many listings | Real listings use uploaded photos. Remove the seed data in production |
