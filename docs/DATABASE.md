# Database (Prisma, PostgreSQL)

General: id cuid, tenantId, createdAt, updatedAt, deletedAt on master data.
Index (tenantId, ...) everywhere. clientUuid unique per tenant on offline-written tables.

Core: Tenant, Plan, Subscription, User(twoFactorSecret), Device(userId, deviceKey = HMAC of the app's device id, status PENDING|ACTIVE|LOCKED|RETIRED, userAgent, first/lastSeenAt, decidedBy/At; unique per user+key; DB partial unique index: one ACTIVE per user), Role, RolePermission, UserRole, AuditLog(entity, entityId, action, before, after), Notification.

Org: OrgNode(type ZONE|REGION|AREA|TERRITORY|MARKET, parentId, code unique per tenant, name; type and parentId fixed after create), TerritoryAssignment(userId, territoryId, startDate, endDate), ManagerAssignment(managerId, nodeId, startDate, endDate).

Master: Product(code unique per tenant, name, price Decimal, isFocus, literatureUrl), Doctor(name, specialty, degree, doctorClass A|B|C, chambers Json [{id, name, address, lat, lng, hours[{days, from, to}]}] max 5, birthday, anniversary as Dhaka days, territoryId), Pharmacy(name, ownerName, phone, address, lat, lng, territoryId, creditLimit Decimal, dueAmount Decimal read-only (orders/payments maintain it), status ACTIVE|INACTIVE|BLOCKED; credit limit and status need pharmacy:credit).

Settings: Tenant.settings Json (src/modules/settings/schema.ts): gpsRadiusM, photoProofRequired, visitsPerMonth per doctor class A|B|C, sampleLimitPerDoctorPerMonth (units, all products). Read with getCompanySettings(); missing/invalid fields fall back to defaults.

Field: TourPlan(ownerId, month "YYYY-MM", status DRAFT|SUBMITTED|APPROVED|REJECTED; unique per owner+month), TourPlanItem(planId, date Dhaka day, exactly one of doctorId/pharmacyId (DB CHECK), status PLANNED|VISITED|MISSED), TourPlanEvent(planId, actorId, type SUBMITTED|WITHDRAWN|APPROVED|REJECTED, comment) append-only history. TourPlan.approverId is set on submit: the nearest manager above the owner's unit (MPO territory → Area Manager, Area Manager → Regional Manager; a vacant level escalates up), Dcr(clientUuid unique per tenant, mpoId, doctorId? + chamberId?, pharmacyId?, planItemId?, checkInAt (server time), checkInLat/Lng/AccuracyM, checkOutAt, checkOutLat/Lng/AccuracyM, distanceM, checkOutDistanceM, valid, photoUrl, deviceId, flags Json: mock-location signals + invalid reasons + the GPS rules applied), DcrProduct(dcrId, productId unique per visit, detailed (false = reminder), response POSITIVE|NEUTRAL|NEGATIVE?, feedback?); Dcr.notes, Dcr.photoUrl = private storage key + photoAt (server receive time). The report is editable only while the visit is open (own visit); check-out requires a photo when settings.photoProofRequired.

Samples: SampleBatch(productId, batchNo unique per product, expiry Dhaka day, qtyReceived), SampleAllocation(mpoId, month, productId, qty: monthly total, kept with the ledger), SampleLedger(mpoId, batchId, doctorId?, dcrId?, type ISSUE|ALLOCATE|RETURN|ADJUST, qty = signed change to the MPO's stock, month for ALLOCATE, createdById). Append-only. MPO stock of a batch = SUM(qty); central available = qtyReceived − SUM(qty where type in ALLOCATE, RETURN). Allocation locks the batch row in its transaction, so concurrent allocations cannot exceed stock; expired batches (expiry day included) and months outside current..+2 are refused.

Sample issue: DcrSample(dcrId, batchId, qty; unique per dcr+batch) is the draft saved with the visit report (replaced on each save). At check-out, in the same transaction, the MPO and doctor rows are locked (FOR UPDATE), the rules re-checked (src/modules/samples/issue-rules.ts: held > 0, not expired, qty ≤ held, doctor month total + visit ≤ sampleLimitPerDoctorPerMonth, month by dcr.checkInAt in Dhaka), then one ISSUE ledger row per line (qty negative, doctorId, dcrId). A failed check rolls back the check-out. Doctor visits only.

Sample reconciliation: SampleCount(mpoId, month, status SUBMITTED|APPROVED|REJECTED, approverId, unique per MPO+month) with SampleCountLine(batchId, systemQty, countedQty). The MPO counts every batch the ledger says they hold (non-zero, no others); systemQty is read under the MPO row lock at submit. The approver is the first manager above the MPO (tour-plans/approver.ts, normally the Area Manager). Approve writes one ADJUST ledger row per off batch (qty = counted − system, countId set); reject lets the MPO resubmit; approved is final.

SampleAlert(key unique, kind DOCTOR_EXCESS|STOCK_MISMATCH, status OPEN|RESOLVED, month, mpoId, doctorId?, countId?, qty, threshold). DOCTOR_EXCESS: after a check-out issues samples, when the doctor's month total (all MPOs) ≥ settings.sampleAlertDoctorPct % of the limit (key doctor:<id>:<month>). STOCK_MISMATCH: a submitted count off by ≥ settings.sampleAlertMismatchUnits units in total (key count:<id>). Managers see alerts for MPOs in their scope (never their own) at /samples/review and resolve them with a note.

Supply: Depot(code unique, soft delete), DepotAssignment(userId, depotId, startDate, endDate; effective-dated, one open row per user via partial unique index), Distributor(code unique, depotId, status ACTIVE|INACTIVE, soft delete), StockItem(depotId, productId, batchNo, expiry, qty; unique per depot+product+batch; DB CHECK qty >= 0), StockMovement(stockItemId, type RECEIVE|ADJUST, signed qty, reason DAMAGED|EXPIRED|COUNT_CORRECTION|OTHER on adjustments, reference, note, createdById; append-only), Order(pharmacyId, mpoId, depotId, status, total), OrderItem, Delivery, ReturnClaim, Payment.

Performance: Target(scope, scopeId, productId?, period, type PRIMARY|SECONDARY, valueTarget), SalesImport(CSV rows for primary sales), IncentiveRule, IncentivePeriod(status OPEN|FROZEN), IncentiveResult(mpoId, breakdown Json).

HR: Expense(mpoId, date, type DA|TA, km, amount, status), Attendance(mpoId, date, firstCheckIn), Leave.

Rules:

- Effective-dated lookup: startDate <= date AND (endDate IS NULL OR endDate > date).
- Assignment dates are Dhaka calendar days (@db.Date), endDate exclusive. A transfer on day D closes the open row at D and inserts a new row from D. One person holds at most one territory (and one managed unit) on any day. Lookup: getTerritoryAt(userId, at) in src/modules/assignments/service.ts.
- Primary sale = distributor buys from company. Secondary = MPO pharmacy order.
- Planned vs actual (src/modules/plan-deviation/deviation.ts): a plan item is VISITED when a valid Dcr links to it (planItemId) on the planned Dhaka day, VISITED_OTHER_DAY when on another day, INVALID when only invalid Dcrs link, else MISSED (past) or PENDING. A Dcr without planItemId is unplanned. Plan saves keep item ids stable (diff, not replace) so links survive edits.
- Visit plan (src/modules/visit-plan/plan.ts): a doctor needing N visits/month (settings, by class) has visit k due by day ceil(k × daysInMonth / N); OVERDUE once that day has passed. Visit counts come from countDoctorVisits() (valid Dcr rows).
- GPS check-in (src/modules/dcr/rules.ts): distance = haversine to the chosen (or nearest) chamber / the pharmacy. valid = distance <= Tenant.settings.gpsRadiusM AND 0 < accuracy <= gpsAccuracyM. Invalid visits are still stored. Signals in flags (zero accuracy, exact repeated coordinates, check-out at the check-in point or outside the radius) never change validity; fake-visit detection reads them. One open visit per MPO per day; check-in is idempotent on clientUuid and auto-links today's plan item.
- SyncOp(userId, opId unique per tenant, type, status PROCESSING|APPLIED|REJECTED, result Json): one row per replayed offline write; makes /api/v1/sync idempotent.
- Sample issue is blocked when batch stock for that MPO is zero.
- One active device per field user (dcr:create): first device activates itself; others need admin approval; locked devices are refused (src/modules/devices/rules.ts).

Depot stock rules (src/modules/inventory/rules.ts): a receipt adds to the batch line (one batch number = one expiry; expired batches refused); adjustments are signed, need a reason (OTHER needs a note) and never take qty below zero. Both lock the line (FOR UPDATE) and write a StockMovement in the same transaction. States: out_of_stock (qty 0), expired (expiry day included), near_expiry (within 90 days), ok.
