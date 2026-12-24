> **Status update:** this was the original docs-only plan. The product itself has since been built, with docs, in `RealEstateProject/ocean9-platform/` (start at its `README.md`). Where this plan and that folder differ, the folder is correct. The stack differs from the plan: React + Vite, Express and SQLite instead of Next.js, NestJS and PostgreSQL (reasons and migration path in `docs/01-architecture.md` and `docs/09-change-guide.md`).


# Ocean@9 Real Estate Platform — End-to-End Documentation and Build Plan

## Top-Level Overview

**Goal:** Produce a complete, documented path from idea to a live public site for the Ocean@9 curated real estate platform: planning, requirements, frontend, backend, middleware, deployment, hosting and public domain. Also create a reusable Bob skill that keeps this documentation consistent and guides future work.

**Source documents** (all in `RealEstateProject/`):
- `Real Estate Platform End-to-End Product Requirements.pdf` — roles, journeys, modules (IDs such as AC-1, LD-1, PR-1, WF-1, DL-1, TX-1), data entities, NFRs, integrations, P1/P2/P3 phasing, decisions needed before build.
- `Real Estate Platform MVP Scope and Build Plan.pdf` — Phase 1 MVP scope, "handle manually" list, "design in from day one" list, suggested stack, team split, pre-coding checklist.
- `Real Estate Platform Screen Designs (1).pdf` — public screens (home, results, listing detail, plot layout detail, post property, OTP login, signup) and internal console screens (leads list, property verification detail).

**Product shape (from the PDFs):** a curated, verified and mediated platform, not an open marketplace. One responsive PWA with three surfaces: public site, internal console, and the API behind both. No native apps yet.

**Scope:** Phase 1 (MVP) only for build and deployment documentation. Phase 2 and 3 are listed as a roadmap and are not detailed.

**Approach:** Documentation-first. Each sub-task produces a markdown document under `docs/realestate/`. Sub-task 1 creates the skill, which then drives and validates the rest. Implementation code is out of scope for this plan. The docs are the blueprint that implementation sub-tasks follow later.

### Proposed documentation layout

```
docs/realestate/
  00-overview-and-roadmap.md
  01-requirements-and-scope.md
  02-decisions-and-open-questions.md
  03-architecture-and-tech-stack.md
  04-data-model.md
  05-backend-api.md
  06-middleware-and-security.md
  07-frontend-public-site.md
  08-internal-console.md
  09-environments-and-devops.md
  10-deployment-and-hosting.md
  11-domain-dns-ssl.md
  12-testing-and-go-live-checklist.md
  13-operations-runbook.md
.bob/skills/realestate-platform-docs/SKILL.md
```

### Proposed technology stack (from the MVP PDF; items marked *proposed* are my recommendation and need your confirmation)

| Layer | Choice | Source / status |
|---|---|---|
| Frontend (public) | Next.js + TypeScript + Tailwind, built as a PWA | MVP PDF |
| Internal console | Refine or React-Admin | MVP PDF |
| Backend | NestJS (Node) or Django, whichever the team knows best | MVP PDF — **decision needed** |
| Database | PostgreSQL (PostGIS later) | MVP PDF |
| Search | Postgres full-text first, Meilisearch later | MVP PDF |
| File storage | S3-compatible storage + CDN, private buckets, signed URLs for digilocker | MVP PDF |
| OTP / SMS | MSG91 or similar | MVP PDF |
| Maps | Google Maps or Mapbox | MVP PDF |
| Email | Transactional email provider | Requirements PDF (provider *proposed*) |
| Containers / CI | Docker + GitHub Actions | *proposed* |
| Hosting | India-region cloud (for example AWS Mumbai, or a VPS in Bangalore/Mumbai) | *proposed*; PDFs do not name a host |
| Domain / TLS | Registrar + DNS provider + Let's Encrypt or managed certificate | *proposed* |
| Monitoring | Uptime monitor + error tracking (for example Sentry) | Requirements PDF requires both; tools *proposed* |

### Architecture (reference diagram for chat; not to be pasted into the plan file)

```mermaid
flowchart LR
  U[Buyer or Seller on phone] --> CDN[CDN and Edge]
  S[Staff: CRM Agent Legal Media Mgmt] --> CDN
  CDN --> PUB[Next.js public PWA]
  CDN --> CON[Internal console]
  PUB --> API[Backend API]
  CON --> API
  API --> MW[Middleware: auth RBAC audit rate limit]
  MW --> DB[(PostgreSQL)]
  MW --> OBJ[(Private object storage)]
  API --> SMS[OTP SMS provider]
  API --> MAP[Maps]
  API --> MAIL[Email]
```

---

## Sub-Tasks

Each sub-task is independent and processed one at a time. Each gets user review before the next starts.

### Sub-Task 1 — Create the `realestate-platform-docs` skill

- **Intent:** Provide a repeatable, self-activating procedure so any future request such as "document or extend the real estate platform" follows the same structure, reads the three PDFs, and keeps IDs (P1/P2/P3, module IDs) consistent.
- **Expected Outcomes:**
  - A workspace skill that activates on requests about the real estate platform docs, requirements, stack, or deployment.
  - The skill tells Bob to read the PDFs in `RealEstateProject/`, use the `docs/realestate/` layout above, tag every item P1/P2/P3, and never add facts not in the PDFs without labelling them *proposed*.
- **Todo List:**
  1. Confirm skill name and scope with the user (proposed name: `realestate-platform-docs`, workspace scope, auto-invocable).
  2. Write the frontmatter (`name`, `description` with trigger phrases).
  3. Write the body: steps to read sources, map to doc files, apply the P1-only scope rule, label *proposed* items, and list the "do not build now" items.
  4. Save to `.bob/skills/realestate-platform-docs/SKILL.md`.
  5. Tell the user to start a new task for the skill to appear.
- **Relevant Context:** `RealEstateProject/*.pdf`. Skill authoring rules: the directory name must match `^[a-z0-9]+(-[a-z0-9]+)*$`, and an invalid name is silently skipped. No supporting script is needed because the work is open-ended prose.
- **Status:** `[ ] pending`

### Sub-Task 2 — Planning, requirements and decisions docs

- **Intent:** Turn the three PDFs into one authoritative, phase-tagged requirements baseline and surface the decisions that block coding.
- **Expected Outcomes:**
  - `00-overview-and-roadmap.md`: product summary, differentiators, P1/P2/P3 roadmap, "Done when" criteria, out-of-scope list.
  - `01-requirements-and-scope.md`: roles (10 roles in the PDF), journeys (seller lists, buyer buys), and P1 modules (AC, LD, CU, PR, WF, DL, MD, SD, TX, CM, MG, RP, AD) with IDs.
  - `02-decisions-and-open-questions.md`: the PDF's "decisions before building" table (document checklist per property type, verification steps/owners/deadlines, token amount and refund rules, cities and localities, who can approve and waive, legal opinion template, terms and privacy) plus the stack decision (NestJS vs Django). Each has an owner and a status.
- **Todo List:**
  1. Extract P1 requirements per module into tables, keeping original IDs.
  2. List the "handle manually in Phase 1" items (buyer vetting, token advance, document release, deal stage).
  3. List the "design in from day one" items (`city` on every record, permanent property records with ownership history, `tier` and `visibility` fields).
  4. Record the decisions table with owner and status.
  5. Record Phase 2 and 3 as a roadmap only.
- **Relevant Context:** Requirements PDF sections 1–4, 9–11. MVP PDF "Phase 1", "Do these before coding".
- **Status:** `[ ] pending`

### Sub-Task 3 — Architecture and technology stack doc

- **Intent:** Fix the system shape and technology choices so frontend, backend and ops work from one reference.
- **Expected Outcomes:**
  - `03-architecture-and-tech-stack.md`: three surfaces (public, console, API), component diagram, tech-stack table with rationale, integrations list (SMS/OTP, maps, storage/CDN, email for P1), repository layout (one shared codebase, pinned versions), and the team split from the PDF (Dev 1 public site, Dev 2 backend core, Owner CRM logic and workflow content).
  - Explicit "not now" list: payments and escrow, AI, telephony, social posting, custom workflow builder, native apps.
- **Todo List:**
  1. Document the architecture and data flow.
  2. Document stack choices and mark each as PDF-sourced or *proposed*.
  3. Document the monorepo vs multi-repo decision and recommend one.
  4. Document the NestJS vs Django decision criteria.
- **Relevant Context:** MVP PDF "Suggested stack" and "How to split the three of you". Requirements PDF sections 7–8.
- **Status:** `[ ] pending`

### Sub-Task 4 — Data model doc

- **Intent:** Define the core entities before any code, as the MVP PDF requires.
- **Expected Outcomes:** `04-data-model.md` covering City/Locality, User, Customer, Lead, Property, Ownership record (history), Workflow template and step, Task, Document, Legal opinion, Media, Interaction, Enquiry/interest, Deal, Token payment, Audit log (append-only), plus Subscription/Tier and Project as placeholders. It also includes a relationship overview, status enums (lead: New → Contacted → Qualified → Converted/Dropped; listing: Submitted → Being verified → Approved → Live → Sold/Rented/Withdrawn; deal: Interest → Token advance → Agreement → Registration → Title transfer → Done), and rules (city on every record, properties never deleted, one current legal opinion per property).
- **Todo List:**
  1. Define each entity, its key fields and relationships.
  2. Define the customer–property relationship as a relationship record, not a fixed user type.
  3. Define the fixed P1 workflow steps, including the parallel group (field visit, legal check, media capture) that gates management approval.
  4. Define audit log scope.
- **Relevant Context:** Requirements PDF section 6 and 2; screen design "Properties / [PROPERTY]" verification screen.
- **Status:** `[ ] pending`

### Sub-Task 5 — Backend and API doc

- **Intent:** Specify the backend modules and API surface that serve both frontends.
- **Expected Outcomes:** `05-backend-api.md` with module breakdown (auth, users/roles, leads, customers, properties, workflow/tasks, digilocker, media, search, enquiries/shortlist, deals/tokens, interactions/follow-ups, dashboards/reports, admin/masters), endpoint groups per module with role access, the workflow/task engine rules (completing a task starts the next, parallel tasks gate approval, stuck-task escalation), file upload flow (signed URLs), and error and pagination conventions. Each module maps back to requirement IDs.
- **Todo List:**
  1. List modules and map to requirement IDs.
  2. List endpoint groups with allowed roles.
  3. Describe the task engine and escalation behaviour.
  4. Describe document upload and gated download flow.
  5. Describe the search approach (Postgres full-text for P1).
- **Relevant Context:** Requirements PDF section 4; MVP PDF "Internal side".
- **Status:** `[ ] pending`

### Sub-Task 6 — Middleware and security doc

- **Intent:** Document the cross-cutting layer that enforces security and audit on every request. The PDF requires "role-based access on every request" and an append-only audit log.
- **Expected Outcomes:** `06-middleware-and-security.md` covering the request pipeline (request ID/logging → rate limiting → authentication → role/permission check → city scoping → validation → handler → audit interceptor → error handling), phone-OTP auth with rate limiting (AC-1), internal login with a second factor (AC-2), RBAC matrix for the 10 roles (AC-3), document-access gating and logging (DL-4, DL-5), signed expiring URLs, encryption at rest, consent records, and the privacy and RERA/data-protection lawyer review the PDF requires before launch.
- **Todo List:**
  1. Define the middleware order and responsibility of each layer.
  2. Build the role × resource permission matrix (needs Sub-Task 2 decision on who approves and waives).
  3. Define the audit log events and format.
  4. Define OTP, session/token and rate-limit policy.
  5. List security and compliance checks before launch.
- **Relevant Context:** Requirements PDF sections 4.1, 4.6, 4.12, 7. Depends on Sub-Tasks 2 and 4.
- **Status:** `[ ] pending`

### Sub-Task 7 — Frontend docs (public site and internal console)

- **Intent:** Specify every screen and the PWA behaviour so the frontend can be built against the supplied designs.
- **Expected Outcomes:**
  - `07-frontend-public-site.md`: screen inventory mapped to the designs (home, results with list/map and filters, listing detail, plot layout detail with available-plots table, shortlist, post your property 3-step flow, tell us what you want, OTP login, signup, my enquiries and profile), mobile-first and PWA rules, SEO for listings, performance (compressed images, CDN), "Unlock documents" and "I'm interested" behaviour (P1: staff-toggled, not paid online).
  - `08-internal-console.md`: console screens (dashboard, leads, customers and timeline, properties with verification tab, my tasks mobile-first, legal queue, media queue, approval queue, digilocker, deals board, reports, users/roles/masters), mapped to the leads and property-verification designs, and an admin-framework decision (Refine vs React-Admin).
- **Todo List:**
  1. Table each screen with route, role, data source, and P-phase.
  2. Note design placeholders (`[PRICE]`, `[LOCALITY]`) and the Mysore city default.
  3. Document the PWA and SEO requirements.
  4. Document the internal console framework choice.
- **Relevant Context:** `Real Estate Platform Screen Designs (1).pdf`; Requirements PDF section 5. Depends on Sub-Tasks 3 and 5.
- **Status:** `[ ] pending`

### Sub-Task 8 — Environments and DevOps doc

- **Intent:** Define how code moves from a laptop to production safely.
- **Expected Outcomes:** `09-environments-and-devops.md` covering local, staging and production environments, Docker-based local setup, environment variable and secrets handling, branching and CI/CD pipeline (lint, test, build, deploy), database migrations, seed data for cities/localities/masters, daily database backups with a tested restore, and a README standard so any teammate can run the project (from the PDF's maintainability requirement).
- **Todo List:**
  1. Define the environments and their differences.
  2. Define the CI/CD stages and triggers.
  3. Define secrets and config management.
  4. Define backup, restore and migration procedures.
- **Relevant Context:** Requirements PDF section 7 (reliability, maintainability). Depends on Sub-Task 3.
- **Status:** `[ ] pending`

### Sub-Task 9 — Deployment and hosting doc

- **Intent:** Describe exactly how to put the platform on a server and make it publicly reachable.
- **Expected Outcomes:** `10-deployment-and-hosting.md`: hosting options compared (managed platform vs cloud VM/containers vs PaaS) with a recommendation, region choice for Indian users, deployment topology (frontend, API, database, object storage and CDN), step-by-step first deployment, zero-downtime release and rollback approach, scaling notes for multi-city, and cost drivers.
- **Todo List:**
  1. Compare hosting options against the team size (three people) and needs (India latency, private buckets, CDN).
  2. Recommend one option and document why.
  3. Write the first-deployment procedure.
  4. Write the release and rollback procedure.
- **Relevant Context:** MVP PDF stack and the "three-person team" constraint; Requirements PDF performance and scale NFRs. Depends on Sub-Task 8. **Hosting provider choice needs user confirmation.**
- **Status:** `[ ] pending`

### Sub-Task 10 — Domain, DNS and SSL doc

- **Intent:** Make the platform reachable on a public domain securely.
- **Expected Outcomes:** `11-domain-dns-ssl.md`: domain registration and ownership notes, subdomain plan (for example the public site, the internal console and the API on separate hostnames — *proposed*), DNS records and how to set them, HTTPS and certificate setup and renewal, redirects (www/non-www, HTTP to HTTPS), email DNS records (SPF/DKIM/DMARC) for transactional email, and verification steps.
- **Todo List:**
  1. Document the domain and subdomain plan.
  2. Document DNS record types and setup steps.
  3. Document certificate issuance and auto-renewal.
  4. Document the email authentication records.
  5. Document verification commands/checks.
- **Relevant Context:** Depends on Sub-Task 9. **Final domain name needs user input.**
- **Status:** `[ ] pending`

### Sub-Task 11 — Testing, go-live and operations docs

- **Intent:** Define when the system is ready to launch and how to run it afterwards.
- **Expected Outcomes:**
  - `12-testing-and-go-live-checklist.md`: test strategy, the "Done when" end-to-end acceptance scenario from the PDFs (lead in → assigned → property verified through all steps → live → buyer enquires → CRM closes deal with a full record), pre-launch checklist (terms of use, privacy policy, lawyer review, seed masters, backups tested, monitoring on).
  - `13-operations-runbook.md`: uptime monitoring, error tracking, backup/restore, incident response, user support, and the post-launch period of internal use before any Phase 2 work.
- **Todo List:**
  1. Write the acceptance scenario with explicit pass criteria.
  2. Write the pre-launch checklist.
  3. Write the operations runbook.
  4. Add the Phase 2 intake rule (only after real usage).
- **Relevant Context:** Requirements PDF sections 7, 9, 10; MVP PDF "Done when". Depends on all earlier sub-tasks.
- **Status:** `[ ] pending`

---

## Open Items Requiring User Decisions

1. Backend framework: NestJS or Django (the PDF says "whichever your team already knows best").
2. Hosting provider and region.
3. Domain name and registrar.
4. Internal console framework: Refine or React-Admin.
5. Whether the skill is workspace-scoped (proposed) or global.
6. Business inputs in the PDF's decisions table (token amount and refund rules, document checklists, workflow owners and deadlines, starting localities in Mysore, approver and waiver permissions).
