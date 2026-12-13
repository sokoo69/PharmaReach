# Architecture

## Layout

src/app/(auth) login, otp, 2fa
src/app/(admin) web dashboards (managers, HQ, depot, accounts)
src/app/(mpo) mobile-first PWA for MPO
src/app/(super) super admin panel (platform owner)
src/app/api/v1 route handlers
src/modules/<name>/{api,components,schema,service}.ts one folder per module
src/lib db.ts (tenant-scoped prisma), auth.ts, rbac.ts, audit.ts, i18n, queue.ts
src/store Redux Toolkit store; RTK Query api with injectEndpoints per module
src/server/ai all LLM calls (server only)
prisma/schema.prisma, prisma/seed.ts

## Multi-tenancy

- Shared DB, tenantId on every row.
- tenantId comes from the session only, never from the request body.
- Prisma client extension auto-adds tenantId to where/create.
- Super Admin routes use a separate unscoped helper.

## Auth and RBAC

- Auth: email+password, Google, OTP (SMS provider behind an interface), TOTP 2FA.
- Session holds userId, tenantId, roleIds, permission list, and for field users the device key.
- Device policy (src/modules/devices): users with dcr:create work from one ACTIVE device. The app keeps a random id in localStorage, mirrored to the pr_device cookie, so every login path (password, OTP, Google, 2FA) carries it; the server stores HMAC(id). First device is activated at login; any other waits as PENDING until an admin approves it at /devices (the old one is retired). Every API request of a field user checks the device (requirePermission), so a remote lock applies at once; the JWT refresh (5 min) ends page sessions too. On a device_locked 401 the app wipes its local data and signs out; other device reasons only sign out (unsynced visits survive).
- Logout wipes the IndexedDB database, runtime caches and web storage (src/lib/offline/sync.ts wipeLocalData). Kept: the device id and the service-worker precache (app shell, no user data).
- Permissions are strings: doctor:create, dcr:read, order:approve. Check with can(user, perm).
- Predefined roles + custom role builder (Role, RolePermission tables).
- Row scope: MPO limited to own territory, Area Manager to own area, and so on, via scope helper (src/modules/assignments/scope.ts: getTerritoryScope + territoryWhere). Based on today's assignments; org:national sees all; no assignment sees nothing. Out-of-scope rows read as NOT_FOUND.
- Depot scope (src/modules/depots/scope.ts): org:national or depot:manage see every depot; anyone else (Depot Manager, staff) only the depot they are assigned to today via DepotAssignment. Stock and distributors follow their depot.
- Orders (src/modules/orders): visible by territory scope (MPO: own territory) or by depot scope (Depot Manager: orders routed to their depot). Routing uses DepotCoverage, managed per depot at /depots. Processing at /orders: approve/reject need order:approve (Depot Manager, line managers, Accounts) within visibility; dispatch and delivery need order:dispatch / order:deliver and the order's depot in depot scope.

## Security

- Headers (src/lib/security-headers.ts, set in next.config.ts): CSP, HSTS, nosniff, no framing, referrer and permissions policy. Scripts only from our own origin; a new outside origin (map tiles, fonts, images) must be added to the CSP there. `'unsafe-inline'` stays for scripts because prerendered pages cannot carry a nonce.
- Every API request (src/lib/api.ts, src/lib/api-guards.ts): cross-site writes refused, per-user rate limit (read 600/min, write 120/min, heavy 30 per 10 min: exports, imports, recalculations), JSON body up to 1 MB, NUL characters refused, answers are `no-store`. The API limit lets requests through while Redis is down; sign-in limits refuse.
- Client address: the X-Forwarded-For entry our own proxy added (`TRUSTED_PROXY_HOPS`), never the first one, which the visitor can write.
- Second factor: 5 wrong codes end a sign-in, 10 per person in 15 minutes across sign-ins.
- Raw SQL is not scoped by the db helper: write `"tenantId" = ${getTenantId()}` yourself, row locks included.
- List filters: use `listQuerySchema`, `isIsoDay` and `queryFlag` (src/lib/pagination.ts), so bad input answers 400 and queued exports can parse stored filters again.

## Tests

- `npm test`: unit tests, no database. `npm run test:int`: `*.int.test.ts` against DATABASE_URL; each creates its own companies and removes them.
- src/tests/security finds every route by itself. A new write that names another record needs an entry in attacks-*.ts (else the isolation test fails), a new single-record GET one in reads.ts, a new use of `unscopedDb` a reason in source.test.ts. A sensitive route belongs in rbac.test.ts.
- Two filled companies come from src/server/demo (also the demo data).

## API style

- REST under /api/v1/<module>. Response: { data, error, meta }.
- Client uses RTK Query, tags for cache invalidation.

## Offline (MPO PWA)

- MPO app lives at /m (src/app/(mpo)); people holding a territory today are sent there from /dashboard.
- Service worker: Serwist via @serwist/turbopack, source src/app/sw.ts, served by src/app/serwist/[path]/route.ts (built at runtime on first request because cacheComponents blocks the static segment config; esbuild + serwist are runtime dependencies). It precaches the app shell and /offline, caches pages network-first, and never caches /api/* (tenant data must not outlive the user in Cache Storage).
- Master data offline: IndexedDB via idb (src/lib/offline): doctors and pharmacies with credit (own scope), products, today's plan, from GET /api/v1/me/offline-bundle. Synced on open (max every 15 min), on reconnect and on demand. A sync replaces every store, so another user's data never mixes; sign-out (and a 401) wipes IndexedDB and runtime caches.
- Writes go to an IndexedDB queue (idb). Each record has clientUuid. Server is idempotent on clientUuid.
- Sync on reconnect, oldest first. Conflicts: drafts last-write-wins; stock or order conflicts are rejected and shown in a conflict list for the user.
- Implementation: every MPO write is queued first (src/lib/offline/outbox.ts, IndexedDB store "outbox", records carry userId) and sent by src/lib/offline/engine.ts to POST /api/v1/sync (src/modules/sync). Ops: dcr.check_in / dcr.report / dcr.photo (multipart `file:<opId>`) / dcr.check_out; later ops reference the visit by its check-in clientUuid. order.create carries the order's clientUuid; retrying a refused order resends it under a new opId (the order itself is idempotent on clientUuid), so it can succeed once the cause is fixed (e.g. a depot now covers the area).
- Idempotency: SyncOp table, unique (tenantId, opId); a replay returns the stored outcome (applied -> "duplicate", rejected -> same conflict). Dcr.clientUuid is unique too.
- Order and retry: oldest first; a write in backoff holds back the ones after it. Backoff 5 s doubling to 15 min, ±20% jitter. Server "retry" (5xx-like) stops the batch; rule failures (4xx) become conflicts on the /m/sync screen (retry or discard).
- Time: queued writes keep device time if within 5 min ahead / 7 days old (src/modules/sync/clock.ts); outside is a conflict. Late writes get flags.sync { receivedAt, delayMin }. Report and photo edits are last-write-wins by device time.
- Session end (401) never deletes the queue; sign-out warns and only then drops unsynced writes.
- Tests: unit (`npm test`) and DB integration (`npm run test:int`, needs DATABASE_URL; e.g. an offline DCR synced twice is one row).

## Background jobs (BullMQ)

Queues: notifications, reminders, imports, exports, stock-alerts, ai.

- Worker process: `npm run worker` (src/worker/index.ts), run beside the web server. Producers: src/lib/queue.ts.
- Job data always carries tenantId; handlers run inside runWithTenant(tenantId) and re-load the acting user's current permissions (loadUserAccess), never trusting rights captured at enqueue time.
- imports: CSV import of doctors, pharmacies and primary sales (src/modules/imports). Upload validates into an ImportJob (PREVIEW); confirm enqueues; the worker re-validates and inserts in chunks of 200 with one audit row per record. Not auto-retried; re-uploading is safe because duplicates (same name + territory; sales: same invoice + product) are skipped.
- stock-alerts: a BullMQ job scheduler ("stock-alerts-daily", 07:00 Asia/Dhaka) registered by the worker at start (upsertJobScheduler, idempotent). The job scans every ACTIVE company in turn (runWithTenant), raising/refreshing/resolving StockAlert rows; retried 3× with backoff (the scan is idempotent). Depot staff see open alerts on /inventory; inventory:manage can run the scan now (POST /api/v1/stock-alerts/run, audited).

## Attendance and leave

Attendance is not a separate action: dcr checkIn calls recordAttendance(). The admin /attendance page (attendance:read) shows the daily table, the monthly grid (CSV with report:export) and leave requests; people listed are those holding a territory in the viewer's territory scope (ACCOUNTS_HR is national). MPOs see their own month and leave at /m/leave.

Expenses: MPOs open /m/expense (online) to see the day's route and DA/TA from the server (GET /api/v1/expenses/preview) and submit it; line managers (Area Manager) approve or reject on /expenses (Claims tab); Accounts/HR (expense:reimburse, no longer expense:approve) pays from the Monthly summary tab (POST /api/v1/expenses/reimburse; GET /api/v1/expenses/summary, CSV with report:export). Offline visits count once synced.

## Targets

/targets (target:read; target:manage = National Sales Manager): targets per territory and product with the month split, achievement per month or year, and the Primary sales tab (sales:read). Primary sales come in through /targets/sales-import (the shared CSV import wizard, type SALES).

## Achievement and incentives

/incentives (incentive:read + target:read): leaderboard (MPOs or areas, primary or secondary), live achievement per MPO in scope with the incentive estimate, row breakdown; incentive:manage proposes rule changes, calculates or recalculates (with reason) the month, freezes it and resolves disputes; incentive:approve (NSM) approves the policy and reopens frozen months. MPOs see only their own month at /m/incentive (live and calculated breakdown) and can flag a dispute while the month is open; every query is limited to the viewer's territory scope.

## Realtime

Server-sent events for the live manager dashboard.

## Manager dashboards

src/modules/dashboards, report:read. /live (Area Manager): today's team in the viewer's territory scope: KPI cards (active, calls, plan achieved, GPS valid %, calls per active MPO, orders), a Leaflet map of today's check-ins, and calls vs plan per MPO (planned = items of today in an APPROVED tour plan; done = a DCR today linked to one of them). /overview (NSM): one row per unit one level down, Zone > Region > Area > Territory, with today's KPIs and month-to-date calls (credited to today's territory holder) and order value (by order territory, CANCELLED/REJECTED excluded); org:national starts at the top, other managers at their managed unit and cannot open units outside it (NOT_FOUND). ?node= on /live narrows to a unit with the same rule.
Live updates: DCR check-in/check-out publish {type, mpoId, dcrId} on Redis channel live:<tenantId> (src/lib/live.ts, fire and forget; one subscriber connection per process fans out to open streams). GET /api/v1/dashboard/live/stream is an SSE stream that forwards only events for MPOs in the viewer's scope (team re-read every 5 min, heartbeat every 25 s); the page refetches on an event and polls every 60 s while the stream is down.

## Notifications

src/modules/notifications. Services call notify({ type, to, params, actorId, dedupeKey? }) after their change is committed; it never throws and never tells the actor. Types live in catalog.ts (category, web page, optional /m page); text is `notifications.types.<type>` rendered with the params when shown or sent, so it follows the reader's language. Recipients: usersWithPermission(perm), depotStaff(depotId), managerOf(userId). Channels per category (APPROVAL, DECISION, ORDER, ALERT, REMINDER) come from NotificationPreference or DEFAULT_CHANNELS (in-app everywhere, email for alerts and reminders, SMS opt-in). Email and SMS are NotificationDelivery rows sent by the worker (queue "notifications", 4 attempts with backoff, outcome on the row; a 10-minute sweep re-queues rows stored while Redis was down) through EmailProvider (src/lib/email, EMAIL_PROVIDER) and SmsProvider (src/lib/sms); console providers are refused in production. UI: bell with unread count in both shells (polled every 60 s and on focus), /notifications and /m/notifications with preferences. Switching the language is saved on User.locale for the worker. To add a type: an entry in TYPES, its text in bn + en, and a notify() call.

## Scheduled reminders

src/modules/reminders, queue "reminders", job schedulers registered by the worker (REMINDER_SCHEDULES, Asia/Dhaka), every active company: occasions 08:00 (doctor birthday / anniversary today → the MPO holding the doctor's territory), approvals 09:00 except the weekly day off (one count per manager of tour plans, leave, expenses and sample counts waiting), plans 09:30 (MPOs whose plan is not submitted: next month on the 25th, 28th and last day, current month on the 1st, 3rd and 5th). Sent through notify() with a dedupeKey per day, so retries never remind twice.

## Distributor portal

src/modules/portal, route group (portal), permission distributor:portal (system role DISTRIBUTOR has only this and notification:read, so every company screen and API is closed to it; isPortalOnly() sends it to /portal). The distributor is always taken from the signed-in user's open DistributorUser link (requireDistributor), never from the request; no link, an ended link or an inactive distributor = FORBIDDEN not_linked. Depot staff choose "Delivered by" at dispatch (Order.distributorId, an active distributor of the order's depot, or the depot itself) and the distributor's users are notified. Portal: /portal (their dispatched and delivered orders, confirm delivery through the same completeDelivery() transaction as the depot), /portal/stock (batches in hand = dispatched to them and not delivered, plus units delivered this month; not the depot's stock), /portal/dues (pharmacies they deliver to, with today's due). Links are managed in the distributor dialog (distributor:manage, own depot only).

## Marketing and accounts dashboards

Both are company-wide, so they need org:national besides the read permissions of what they show (a nav item may ask for several permissions). /marketing (src/modules/marketing): per product and month, times detailed, doctors reached, positive responses, delivered sales; sample units allocated, given, held and still available (expired batches apart); literature links. Focus and literature are edited through PATCH /products/[id]/promotion, which never touches the price. /accounts (src/modules/accounts): every unpaid claim whatever its month, incentive payout status of the last six months with "mark as paid", attendance today and for the month.

## Languages

src/lib/i18n. The locale is one BCP 47 tag: "bn" (Bangla digits), "bn-u-nu-latn" (Bangla, 0-9) or "en-IN" (English, day before month, lakh grouping). It sits in a cookie and on User.locale (emails, SMS, exports); languageOf() gives bn or en. The time zone is always Asia/Dhaka. Bangla text is drawn in Noto Sans Bengali.
Numbers: <Num value> or format.number, and "{n, number}" in messages. Written-out months: useDates (Node and browsers spell some Bangla months differently, which breaks hydration); short dates: format.dateTime with dateStyle. Input turns Bangla digits into 0-9 in number and phone fields.
npm run check:ui-text (part of npm run lint) fails on hardcoded text, raw numbers, en / bn keys or arguments that differ, untranslated bn texts, and audit actions, entities or fields without a label. Mark a false alarm with a "ui-text-ok: why" comment.

## Super admin panel

src/modules/platform, pages /super/_, API /api/v1/super/_ (requireSuperAdmin). Plans (code FREE must stay free and on sale: companies without a plan use it), setting a company's plan by hand, revenue from paid invoices in Dhaka months, refunds to make, and system health: database, Redis, BullMQ queues, and errors. src/lib/error-log.ts counts errors per hour in Redis (API, pages through src/instrumentation.ts, worker), keeps the latest ones with personal data masked, and never throws.

Looking at a company (src/modules/impersonation): the super admin gives a reason, which goes to the company's audit log, then sees its screens for 30 minutes. The JWT holds the stored session's id; freshClaims (src/lib/auth.ts) rebuilds the claims from that row, so the cookie can only point at a recorded, open session. claims.ts gives only the ":read" permissions and switches isSuperAdmin off; requirePermission also refuses every request that is not GET (READ_ONLY), and account settings and exports are closed.

## Subscription billing

src/modules/billing, page /subscription (billing:manage). plans.ts holds the rules: PLAN_FEATURES maps a feature to the permissions it covers; a permission in no feature is in every plan. requirePermission refuses a permission whose feature the plan lacks (PLAN_FEATURE); requireSession drops such permissions so menus and pages hide them, and keeps all of them in heldPermissions for deciding which roles may be handed out. No subscription, an ended trial, or a month unpaid for more than 7 days = the Free plan's rules; nobody is removed.
Limits: every change to users or roles runs inside withinPlan(tx, change), which locks the tenant row, counts before and after, and rolls back growth over maxUsers / maxMpos (PLAN_USERS, PLAN_MPOS). New companies get a 14-day Pro trial.
Payments: src/lib/payments PaymentGateway (createCheckout, verify). Checkout creates an OPEN invoice and a PENDING payment; settlePayment asks the gateway, compares the amount, and only then marks the invoice paid and moves the subscription, once, under the tenant lock. One month per payment, no automatic renewal, no proration. Only the stub gateway exists (own page /subscription/pay, outcome in Redis), refused in production unless ALLOW_STUB_PAYMENTS=true; a real SSLCommerz / bKash client implements the interface and its callback route calls settlePayment.

## Files

Photo proof and literature go to private storage (src/lib/storage: StorageDriver interface; "local" disk driver now, S3-compatible driver to add for multi-server). Store only the key + timestamp in DB; files are streamed through authenticated routes after the same access check as their record, never public URLs. Uploads are type-checked by magic bytes.

## Reports

src/modules/reports, report:read, /reports and /reports/[key]; one route GET /api/v1/reports/[key]?from&to&node. A report is an entry in the registry (defs.ts): its columns (key + type text|int|decimal|money|pct; labels under reports.columns) and run(ctx) → rows + totals. The context (context.ts) holds the inclusive Dhaka date range (max 366 days, zod) and the territories the viewer may read (scope, narrowed to a unit the viewer reaches, same rule as the dashboards). MPO-level reports list everyone who held a territory in scope during the range, with the latest such territory. Secondary sales = DELIVERED orders by orderedAt; primary = SalesImport by invoiceDate; targets are prorated by the days of each month in the range. Money is summed in paisa (BigInt) and returned as strings. The UI is one shared ReportView (presets, dates, unit, table + totals row) built from the column definitions. To add a report: a definition in defs.ts, its key in REPORT_KEYS, and its title/description/note translations.

## Exports

src/modules/exports. GET /api/v1/exports/[key]?format=CSV|XLSX|PDF&<the screen's filters>. An exporter (registry.ts) parses the same zod filters as its list or report, requires the same permissions (plus report:export for reports, attendance and expense summaries), counts, and builds rows aligned with its columns (headers are i18n keys; a unit test checks bn + en). Keys: doctors, pharmacies, products, dcr, orders, primary-sales, attendance-monthly, expense-summary, report.<key>. Up to SYNC_EXPORT_ROWS (2000) rows the file is returned at once; above that an ExportJob is queued (202) and the worker (queue "exports") rebuilds the requester's rights from their roles, writes the file to private storage (exports/<tenantId>/<id>.<ext>) and marks it DONE for 24 h; the page polls /exports/jobs/[id] and offers /exports/jobs/[id]/download (creator only, rights re-checked). Every export is audited (export.download / export.queue). Writers: CSV with BOM, Excel via exceljs (typed numbers, formats, frozen header), PDF via pdfkit (A4 landscape, Noto Sans Bengali for Bangla runs and its Latin cut otherwise; serverExternalPackages). Max 50,000 rows per export. UI: one ExportMenu (CSV / Excel / PDF) on each list and report.

## AI

src/server/ai holds rules, prompts and LLM calls (server only); screens and types are in src/modules/ai. Rules decide, the LLM only words: everything works with AI_PROVIDER=off (the default).

Prescription potential (potential.ts, 0-100): class 35, orders of pharmacies within 1 km of a chamber compared with the territory's other doctors 30, answers to presented products 20, visits against the expected frequency 15; last 90 days. It is an estimate from company records, not prescription data. Next best action (next-best.ts): doctors still owed a visit this month, not seen in the last 3 days and with a chamber open today, by potential, lateness and time since the last visit; each with one product (focus, the doctor's last answer, the specialty's answers, sales nearby).
GET /api/v1/me/next-best (doctor:read, the MPO's territory today) fills two caches on demand: DoctorPotential (one row per doctor) and NextBestAction (one row per MPO, worked out again after a visit by the MPO, a new day, a transfer, or 3 hours). They are derived data, so no audit.
Explanations: for the doctors shown, the queue "ai" asks the AiProvider (provider/, AI_PROVIDER=anthropic, structured output) for a bn and an en note in one request. Only specialty, class and counts are sent. accept() in explain.ts drops a note in the wrong language or with a number that was not given. The note is stored with a hash of its facts and asked for again only when they change. The screen never waits for it.

Route (route.ts, day-route.ts, no LLM): today's plan ordered by nearest neighbour then 2-opt over straight-line distances, open ended, never longer than the planned order. It starts at today's last check-in, or at whichever stop gives the shortest path; a doctor with several chambers is met at the best placed one open today. Chamber hours are shown, not optimized. It travels in the offline bundle (today.route), so it works offline; the phone pulls the bundle again after a synced visit (at most once a minute).
Sales forecast (forecast.ts, forecast-service.ts, no LLM): /reports/forecast, report:read, GET /api/v1/reports/forecast?basis&node, this month and the next two per territory in scope. The average of the last 3 complete months, divided by the season (ratio to a centred 12-month average, from 24 months of sales) and multiplied back for the month ahead; under 3 months no forecast. "Usually off by" is the same method replayed on up to 6 recent months. Worked out on request (one grouped query), not cached. Integer arithmetic in paisa.

## Fake-visit detection

src/modules/visit-risk. The PWA cannot follow a phone in the background, so everything comes from the check-in and check-out points. rules.ts (pure, unit-tested) holds the signals and their points: DISTANCE (outside the radius), SPEED (over 120 km/h from the same person's previous check-in within 24 h, straight line, at least 1 km after allowing for GPS accuracy), MOCK_LOCATION (zero accuracy, coordinates repeated from another visit, same point in and out), PHOTO_TIME (picture file more than 10 minutes before check-in or after check-out), DEVICE (phone not registered to the person, not identified, or used by someone else; lending a phone counts against the borrower). The sum, capped at 100, is the score: from 30 the visit is listed, from 60 its manager is also notified once.

assessVisit() runs after check-in, photo and check-out and never throws, so the MPO is not held up; a late offline check-in also rescores the visit after it. Visits from before this feature are not scored. A signal is a reason to look, not proof: validity changes only when a manager decides. /dcr/flagged and the visit page (dcr:review: line managers, NSM, company admin; own scope, never one's own visits) accept a visit as real or mark it fake (note required, sent to the MPO); the decision can be changed and is audited (visit_risk.review). Expense claims already submitted keep their figures, and attendance stays the first check-in.
