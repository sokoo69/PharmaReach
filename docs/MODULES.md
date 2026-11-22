# Modules (MVP first)

MVP: org + doctor DB, tour plan + approval, DCR with GPS check-in, sample ledger, pharmacy orders to depot, manager live dashboard.
Defer: e-detailing, AI route optimization, incentive slabs (use one simple rule).

1. Org: Zone > Region > Area > Territory > Market. MPO transfer keeps history.
2. Doctor DB: profile, A/B/C class, visit frequency rule, birthday reminders, map location.
3. Tour plan: MPO monthly plan, Area Manager then Regional Manager approval, planned vs actual.
4. DCR: GPS check-in only inside radius, optional photo proof (company setting), products detailed, samples, feedback, offline sync.
5. Samples: allocation, batch ledger, monthly reconciliation, misuse alerts.
6. Orders: pharmacy order, depot processing, dispatch, delivery confirm, dues, credit limit, returns and expiry claims.
7. Inventory: depot stock by batch and expiry, low-stock and near-expiry alerts.
8. Targets and incentives: by product/value/territory, live achievement, leaderboard, period freeze, recalculation with audit trail, breakdown visible to MPO.
9. Expense and attendance: DA/TA from route, approval, attendance from first check-in, leave.
10. Reports: coverage, call average, product sales, territory comparison, sample use, expense vs sales. Export PDF/Excel/CSV.
11. E-detailing (later): slides, time per slide.
12. AI: prescription potential score, route optimization, territory forecast, fake-visit detection, next best action.
13. Platform: auth, RBAC, audit, notifications, billing (Free/Pro/Enterprise), Super Admin, bn/en.

Fake-visit signals: distance to chamber, time between consecutive check-ins, mock-location flag, photo timestamp, device mismatch.
