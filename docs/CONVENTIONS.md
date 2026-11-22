# Conventions

- TypeScript strict, no any. zod schemas shared between client and server.
- One folder per module in src/modules. Keep files under 300 lines.
- Reuse components from src/components/ui before making new ones.
- API handler order: auth > permission > validate > service > audit > respond.
- Errors: throw AppError(code, message); handler maps to HTTP status.
- Dates stored UTC, shown in Asia/Dhaka.
- Tailwind. MPO screens mobile-first, big tap targets. Admin screens table-first with filters and pagination.
- Every list has search, filter, pagination, export.
- Tests: vitest for lib and services (tenant isolation, effective-dating, GPS radius, sample stock). Playwright only for the main flow.
- Commits: conventional style (feat:, fix:, chore:). One commit per prompt.
