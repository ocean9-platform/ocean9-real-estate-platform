# 00 Overview

Source: the three PDFs in `RealEstateProject/` (End-to-End Product Requirements, MVP Scope and Build Plan, Screen Designs). Requirement IDs such as `AC-1` or `WF-5` below come from the Requirements PDF.

## What the product is

A **curated, verified, mediated** property platform. It is not an open marketplace like 99acres. Every listing is field-assessed, legally vetted and approved by management before it goes live. Buyers are checked before they are connected with sellers. Documents sit in a private vault that opens only after a token advance is recorded.

Delivered as one responsive web app (PWA) with a public site and an internal console. Every record carries a city from day one. Launch city: Mysore.

## Users and roles

| Role | Who | Where they work | Phase |
|---|---|---|---|
| `buyer` | Registered customer | Public site | P1 |
| `seller` | Property owner (also landowner, GPA holder) | Public site | P1 |
| `broker` | Registered broker | Public site (paid access later) | Signup P1, fee/commission P2 |
| `developer` | Builder | Public site (bulk upload later) | Signup P1, bulk P2 |
| `crm` | Front office | Console: leads, customers, deals | P1 |
| `agent` | Field staff | Console: My tasks (mobile) | P1 |
| `legal` | Legal team | Console: tasks, legal opinion | P1 |
| `media` | Media team | Console: tasks, uploads | P1 |
| `admin` | Admin / support | Console: users, masters | P1 |
| `management` | Management | Console: dashboard, approvals, waivers | P1 |

A customer's link to a property (owner, prospective buyer, broker, reseller, GPA holder and so on) is stored as a **relationship record** (`ownership_records`), not as a fixed user type (requirement CU-2, section 2).

## End-to-end journeys (as built)

**Seller lists a property**

1. Seller signs in by OTP and submits the 3-step "Post your property" form. A CRM lead is created and a verification workflow starts automatically.
2. Front office calls the seller, collects details and documents. Records findings and marks the task done.
3. Three tasks open **in parallel**: field visit (agent), legal check (legal), media capture (media).
4. Legal writes the legal opinion. Media uploads at least one photo. Agent records the site findings.
5. When all three are done, the management approval step opens.
6. Management approves. The property becomes **live** and appears on the public site.

**Buyer finds and buys**

1. Buyer searches and filters, saves to shortlist, taps **I'm interested**. This creates an enquiry, a CRM lead (duplicate-safe) and a deal at stage `interest`.
2. CRM works the vetting checklist (identity, seriousness, financial ability).
3. The token advance is collected offline or by bank transfer and **recorded** in the system. Staff then unlock documents for that buyer.
4. Buyer reads the documents and legal opinion in the vault. Every open is logged.
5. Deal moves through Agreement, Registration (starts the 60-day clock), Title transfer, Done. On Done the ownership history is updated and the property is marked sold.
6. If the buyer declines, most of the token is refunded and a configurable percentage is retained. Management can waive the retention.

## Phase 1 scope: what is built

| Area | Requirement IDs | Where |
|---|---|---|
| Phone OTP signup/login, staff email login, roles, vetting checklist | AC-1 to AC-5 | `routes/auth.ts`, `services/otp.ts`, `middleware/` |
| Lead capture, duplicate block, assign, status flow, source, convert, follow-ups | LD-1 to LD-7 | `routes/console/leads.ts` |
| Customer profile, relationships, timeline | CU-1 to CU-3 | `routes/console/customers.ts` |
| Property submit, all property types, permanent records, statuses, no live without approval | PR-1 to PR-6 | `routes/account.ts`, `routes/console/properties.ts` |
| Fixed workflow, parallel steps, optional steps, tasks, findings, escalation, management override, audit | WF-1 to WF-8 | `services/workflow.ts`, `routes/console/tasks.ts` |
| Digilocker: private folder, checklist, legal opinion, token gate (staff switch), access log | DL-1 to DL-6 | `routes/console/properties.ts`, `routes/account.ts` |
| Media upload | MD-1 | `routes/console/properties.ts` |
| Search with filters, list and map, shortlist, show interest, submit requirement | SD-1 to SD-5 | `routes/public.ts`, `routes/account.ts` |
| Deal stages, token record, refund and retention, waiver, agreement, registration, 60-day transfer, permanent history | TX-1 to TX-6 | `routes/console/deals.ts` |
| Manual interaction log and follow-up reminders | CM-1 to CM-4 | leads and customers routes |
| Management dashboard, reassign, waive, flag for company investment, escalation | MG-1 to MG-7, MG-9 | `routes/console/dashboard.ts` |
| Basic reports: lead pipeline, listing pipeline, stuck tasks, team performance | RP-1 to RP-4 | dashboard |
| Users, roles, masters (cities, localities, checklists, workflow view) | AD-1, AD-2 | `routes/console/admin.ts` |

"Design in from day one" items from the MVP PDF: `city_id` on every business record, permanent properties with an ownership history table, and `tier` (users) plus `visibility` (properties) fields, present but not yet acting on anything.

## Not built yet (and why)

| Item | Phase | Note |
|---|---|---|
| Subscriptions, tier-based early release, payment gateway | P2 | Fields exist. Needs your tier names, prices and windows (see [10](10-go-live-checklist.md)) |
| Online token payment, automatic gating | P2 | In P1 staff record the token and toggle access, exactly as the PDFs specify |
| Broker fees and commissions, developer bulk upload, `projects` UI | P2 | Table exists and is used for the layout screen |
| WhatsApp, SMS and email notifications | P2 | OTP SMS is wired (adapter in `services/sms.ts`). Other notifications are not |
| Saved searches, alerts, matching | P2 | |
| Staff second login factor (AC-2) | P1 gap | Password login only today. See [04](04-middleware-security.md) |
| Image compression and thumbnails, CDN (MD-1, NFR) | P1 gap | Photos are served as uploaded. Add a CDN in front of `/uploads` |
| Watermarked view-only documents (DL-7) | P2 | |
| Phone integration, AI, chatbots, escrow, digital contracts, native apps | P3 / out of scope | |

## Honest status of what was verified

- Backend and frontend typecheck clean, production build succeeds, and 14 API tests pass on a real PostgreSQL (full seller-to-buyer lifecycle, role protection, OTP, duplicate leads, append-only audit log, every read endpoint, and the admin, lead, property, task and deal write endpoints). The database is PostgreSQL 16.
- The server was run from the production build and answered health, search, deep links, PWA files, security headers, and refused private files and unauthenticated console calls.
- **Not verified here:** visual check in a browser, the Docker/Caddy deployment files (no Docker in the build environment), real SMS delivery, and load behaviour. Treat the deploy files as a starting point and test them on a staging server first.
