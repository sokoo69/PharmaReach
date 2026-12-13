<div align="center">

# 💊 PharmaReach

**GPS-verified field force management for pharmaceutical companies in Bangladesh.**

Every doctor visit verified. Every sample tracked. Every order routed to the depot. One live view of the whole country.

![Status](https://img.shields.io/badge/status-in%20development-orange)
![Next.js](https://img.shields.io/badge/Next.js-App%20Router-black?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma-336791?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-BullMQ-dc382d?logo=redis&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline%20ready-5a0fc8)

</div>

---

## The problem

Pharma companies in Bangladesh manage thousands of Medical Promotion Officers (MPOs) with paper reports, phone calls and WhatsApp groups. The result:

- Managers can't verify that a doctor visit actually happened
- Sample medicines get misused with no trail
- Sales targets live in Excel files nobody trusts
- Orders from pharmacies take days to reach the depot

## The solution

PharmaReach is a multi-tenant SaaS where **many companies share one platform, each with fully isolated data**. MPOs work from a mobile-first PWA (offline capable). Managers see live performance from a web dashboard.

| Before                   | With PharmaReach                                                         |
| ------------------------ | ------------------------------------------------------------------------ |
| "I visited Dr. Rahman"   | GPS check-in inside the chamber radius, with optional photo proof        |
| Sample register on paper | Batch-level sample ledger, blocked at zero stock, monthly reconciliation |
| Orders by phone call     | Order taken in the app, sent to the depot automatically                  |
| Targets in Excel         | Live achievement %, incentive breakdown, leaderboard                     |
| Guessing                 | Flags for suspicious visit patterns                                      |

---

## Features

### Field force

- **Territory hierarchy**: Zone → Region → Area → Territory → Market, with effective-dated MPO assignments (past sales keep the structure that applied at the time)
- **Doctor database**: specialty, chambers on a map, visiting hours, A/B/C class, visit frequency rules, birthday and anniversary reminders
- **Tour plans**: monthly plans approved one level up (MPO → Area Manager → Regional Manager) and planned vs actual tracking
- **Daily Call Report (DCR)**: GPS check-in valid only within a set radius, products detailed, samples given, feedback, offline mode with sync

### Samples and supply

- **Sample control**: monthly allocation, batch ledger, misuse alerts, stock reconciliation
- **Pharmacy orders**: order in app → depot processing → dispatch → delivery confirmation, credit limits and dues
- **Depot inventory**: batch and expiry tracking, near-expiry and low-stock alerts, returns and damaged stock

### Performance

- **Targets and incentives**: primary vs secondary sales, live achievement, period freeze, recalculation with audit trail, visible calculation breakdown for MPOs
- **Expense and attendance**: DA/TA auto-calculated from the visit route, attendance from first check-in, leave management
- **Reports**: coverage, call average, product-wise sales, territory comparison, sample utilization, expense vs sales. Export to PDF, Excel, CSV

### AI layer

- Prescription potential score
- Next best action
- Visit route optimization
- Territory sales forecast
- Fake-visit detection

These run on transparent rules and statistics, so they work without an AI provider. Claude can optionally word the reasons behind each score (`AI_PROVIDER`, off by default).

### Platform

- Email/password, Google login, SMS OTP, two-factor authentication
- Role-based access control with a custom role builder
- One approved device per MPO, with remote lock and wipe
- Full audit trail (who, when, what changed)
- In-app, email and SMS notifications
- Bangla + English interface
- Subscription plans (Free, Pro, Enterprise) and a Super Admin panel

---

## User roles

| Role                        | What they do                                                             |
| --------------------------- | ------------------------------------------------------------------------ |
| Super Admin (HQ)            | Company structure, products, territories, users, policies                |
| National Sales Manager      | Nationwide performance, targets, incentive policy                        |
| Zonal / Regional Manager    | Zone or region performance, approves Area Manager tour plans             |
| Area Manager                | Supervises 8-12 MPOs, approves plans and expenses                        |
| MPO (Medical Rep)           | Plans visits, visits doctors and pharmacies, gives samples, takes orders |
| Product / Marketing Manager | Product literature, focus products, sample allocation                    |
| Depot Manager               | Depot stock, processes orders, dispatches                                |
| Distributor                 | Views orders, stock and dues, confirms deliveries                        |
| Accounts / HR               | Expense reimbursement, incentive payout, attendance                      |

The platform owner has a separate Super Admin panel (`/super`) for companies, plans, revenue and system health.

---

## Tech stack

| Layer                   | Technology                                                          |
| ----------------------- | ------------------------------------------------------------------- |
| Framework               | Next.js (App Router), TypeScript                                    |
| State and data fetching | Redux Toolkit, RTK Query                                            |
| Database                | PostgreSQL, Prisma ORM                                              |
| Background jobs         | Redis, BullMQ                                                       |
| Styling                 | Tailwind CSS                                                        |
| i18n                    | next-intl (Bangla + English)                                        |
| Validation              | Zod                                                                 |
| AI                      | Rule-based scoring, optional Claude explanations (server-side only) |
| Mobile                  | Installable PWA with offline queue (IndexedDB)                      |
| Testing                 | Vitest (unit and database tests)                                    |

---

## Architecture highlights

**Multi-tenancy.** One shared database, `tenantId` on every row. The tenant comes from the session only, never from the request body. A Prisma client extension adds the tenant filter automatically, so a forgotten `where` can't leak data between companies. Tests try to cross the company border on every route.

**Effective-dated hierarchy.** Territory and MPO assignments carry `startDate` and `endDate`. Transfers close the old row and open a new one, so historical reports and incentives stay correct.

**Offline-first field app.** Writes go to an IndexedDB queue with a client-generated UUID. The sync endpoint is idempotent, so retrying never creates duplicates. Stock and order conflicts are rejected and shown to the user instead of being silently overwritten.

**Honest fake-visit detection.** A PWA can't track GPS in the background, so detection works on check-in and check-out points: distance to the chamber, time and speed between consecutive check-ins, mock-location signals, photo timestamp and device consistency. Continuous tracking would need a native app (future scope).

**Access control.** Permissions are strings (`doctor:create`, `order:approve`) checked on every route, plus row-level scope (an MPO sees only their own territory, a transfer revokes access to the old one). Every mutation writes an audit log entry.

---

## Getting started

### Prerequisites

- Node.js 22+
- PostgreSQL (local or [Neon](https://neon.tech))
- Redis

### Setup

```bash
git clone https://github.com/sokoo69/PharmaReach.git
cd PharmaReach

npm install
cp .env.example .env     # fill in the values below
npx prisma migrate dev
npx prisma db seed       # prints the super admin password once
npm run demo:seed        # optional: six months of example data
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

Run the background worker in a second terminal. Without it, imports, large exports, notifications, reminders and stock alerts wait:

```bash
npm run worker
```

`npx prisma db seed` creates an empty demo company, the system roles and the super admin.

No PostgreSQL installed? `npx prisma dev --name pharmareach --detach` starts one and prints its address. Then also set `SHADOW_DATABASE_URL` and `DATABASE_POOL_MAX=1` in `.env`.

### Environment variables

See [`.env.example`](./.env.example) for the full list. The essentials:

| Variable         | Purpose                                                                     |
| ---------------- | --------------------------------------------------------------------------- |
| `DATABASE_URL`   | PostgreSQL connection string                                                |
| `REDIS_URL`      | Redis connection string                                                     |
| `AUTH_SECRET`    | Session signing secret (`openssl rand -base64 32`)                          |
| `ENCRYPTION_KEY` | Protects 2FA secrets and codes (`openssl rand -base64 32`, a different one) |
| `AUTH_URL`       | Public address of the app, needed in production                             |

### Run with Docker

Needs Docker with Compose v2. In `.env`, set `POSTGRES_PASSWORD` (`openssl rand -hex 24`), `AUTH_SECRET`, `ENCRYPTION_KEY` and `AUTH_URL` (`http://localhost:3000`). The database and Redis addresses are set for you.

```bash
docker compose up -d --build
docker compose logs migrate                        # super admin password, printed once
docker compose run --rm worker npm run demo:seed   # optional: example data
```

### Demo accounts

`npm run demo:seed` prints all 19 accounts and their password (or set `DEMO_PASSWORD`). The most useful ones, all `@demo.pharmareach.local`:

| Account       | Sees                                               |
| ------------- | -------------------------------------------------- |
| `admin`       | everything in the company, settings, users         |
| `nsm`         | national sales: live view, targets, incentives     |
| `am.south`    | one area: live team, approvals                     |
| `mpo`         | the phone app at `/m`, for the territory Dhanmondi |
| `product`     | marketing dashboard, samples                       |
| `depot.dhaka` | orders and stock of the Dhaka depot                |
| `distributor` | the distributor portal at `/portal`                |
| `accounts`    | dues, expenses, incentive payout                   |

An MPO account works on one phone or browser: the first to sign in. An admin approves any other under Devices. `npm run demo:seed -- --reset` deletes the demo company's data and writes it again.

### Scripts

| Command                  | What it does                                                      |
| ------------------------ | ----------------------------------------------------------------- |
| `npm run dev`            | Start the dev server                                              |
| `npm run worker`         | Run background jobs                                               |
| `npm run build`          | Production build (then `npm start`)                               |
| `npm run lint`           | Lint the code and check for untranslated interface text           |
| `npm run typecheck`      | TypeScript check                                                  |
| `npm test`               | Run unit tests                                                    |
| `npm run test:int`       | Run tests against the database in `.env` (they remove their data) |
| `npx prisma migrate dev` | Create and apply migrations in development                        |
| `npm run db:deploy`      | Apply migrations on a server                                      |
| `npx prisma db seed`     | Create the super admin, system roles and empty demo company       |
| `npm run demo:seed`      | Fill the demo company with example data                           |

---

## Project structure

```
src/
  app/
    (auth)/        login, OTP, 2FA
    (admin)/       web dashboards for managers, HQ, depot, accounts
    (mpo)/         mobile-first PWA for MPOs
    (portal)/      distributor portal
    (super)/       Super Admin panel
    api/v1/        route handlers
  modules/<name>/  api, components, schema, service (one folder per module)
  lib/             db (tenant-scoped), auth, rbac, audit, i18n, queue
  store/           Redux Toolkit store and RTK Query API
  server/ai/       scoring, routes, forecasts and all LLM calls (server only)
  worker/          background job process
prisma/            schema, migrations, seed and demo data
docs/              architecture, database, modules, conventions, deployment, progress
```

---

## Roadmap

**Done**

- [x] Project setup, Prisma schema, tenant-scoped database
- [x] Redux store, i18n (bn/en), admin layout
- [x] Email/password auth, Google login, OTP, 2FA
- [x] RBAC with custom role builder
- [x] Audit trail and Super Admin tenant management
- [x] Territory hierarchy and user assignments
- [x] Doctor and pharmacy database
- [x] Tour plan with approval chain
- [x] DCR with GPS check-in and offline sync
- [x] Sample ledger
- [x] Pharmacy orders to depot
- [x] Manager live dashboard
- [x] Targets, incentives, leaderboard
- [x] Expense and attendance
- [x] Reports and exports
- [x] Notifications, distributor portal
- [x] Subscription plans, limits and invoices
- [x] Fake-visit detection and AI features
- [x] Security hardening and tenant isolation tests
- [x] Docker setup and deployment notes

**Before production**

- [ ] SMS gateway for OTP and alerts (messages only go to the server log today)
- [ ] Email provider (same)
- [ ] SSLCommerz / bKash payments (simulated today)
- [ ] Shared file storage, needed for Vercel or more than one server
- [ ] First production deployment

**Next**

- [ ] More incentive rule types

**Later**

E-detailing, WhatsApp order bot, pharmacy B2B ordering app, chemist loyalty program, ERP integration (SAP/Oracle), native app for continuous tracking.

---

## Documentation

Design notes live in [`docs/`](./docs):

- [`ARCHITECTURE.md`](./docs/ARCHITECTURE.md): layout, tenancy, auth, offline sync, jobs
- [`DATABASE.md`](./docs/DATABASE.md): models and data rules
- [`MODULES.md`](./docs/MODULES.md): features per module
- [`CONVENTIONS.md`](./docs/CONVENTIONS.md): code style and API shape
- [`DEPLOYMENT.md`](./docs/DEPLOYMENT.md): a VPS, or Vercel with Neon; backups and updates
- [`SMOKE_TEST.md`](./docs/SMOKE_TEST.md): what to click through after each release
- [`PROGRESS.md`](./docs/PROGRESS.md): build progress

---

## Author

**Saykot Biswas Shawon**, full-stack developer from Dhaka, Bangladesh.

- GitHub: [@sokoo69](https://github.com/sokoo69)
- Portfolio: [shawon-dev.vercel.app](https://shawon-dev.vercel.app)
- LinkedIn: [saykot-biswas-shawon](https://linkedin.com/in/saykot-biswas-shawon)

---

## License

All rights reserved. This is a private project in active development. Contact the author before using any part of it.
