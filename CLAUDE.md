# PharmaReach

Multi-tenant SaaS for pharma sales-force (MPO) tracking in Bangladesh: GPS-verified doctor visits, sample ledger, pharmacy orders to depot, live manager dashboards. PWA for field roles.

## Stack

Next.js App Router + TypeScript, Redux Toolkit + RTK Query, PostgreSQL + Prisma, Redis + BullMQ, Tailwind, next-intl (bn/en), zod.

## Read only when the task needs it

- docs/ARCHITECTURE.md folder layout, tenancy, auth, offline sync, jobs
- docs/DATABASE.md models and data rules
- docs/MODULES.md features per module, MVP vs later
- docs/CONVENTIONS.md code style and API shape
- docs/PROGRESS.md what is done, update after each task

## Hard rules

1. Every table has tenantId. Every query goes through the tenant-scoped db helper (src/lib/db.ts). Never call the raw prisma client in routes.
2. Every mutation: permission check (can()) + audit log entry.
3. Org hierarchy and MPO assignments are effective-dated (startDate, endDate). Never overwrite: close the old row, insert a new one.
4. An MPO sees only their own territory data.
5. PWA cannot track GPS in background. Fake-visit detection uses check-in/check-out points only.
6. No hardcoded UI text. Use next-intl keys (bn + en).
7. Validate all input with zod on the server. Money = Decimal, never float.
8. Soft delete (deletedAt) for master data.

## Workflow

- One prompt = one small task. Read only the files you need. Do not scan the whole repo.
- Give a 3-5 line plan, then code. Final reply max 5 lines.
- Run typecheck and lint before finishing.
- Tick the item in docs/PROGRESS.md.
- Commit with the message given in the prompt, then git push.

## Commands

npm run dev | npm run lint | npm run typecheck | npx prisma migrate dev | npx prisma db seed | npm test
