-- AlterTable
ALTER TABLE "Attendance" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Dcr" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DcrProduct" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DcrSample" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Depot" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DepotAssignment" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DepotCoverage" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Distributor" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Doctor" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Expense" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "ImportJob" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "LeaveRequest" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "ManagerAssignment" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Notification" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Order" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "OrderAllocation" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "OrderEvent" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "OrderItem" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "OrgNode" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Payment" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Pharmacy" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Product" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "ReturnClaim" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "ReturnLine" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Role" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "RolePermission" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SalesImport" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleAlert" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleAllocation" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleBatch" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleCount" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleCountLine" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleLedger" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "StockAlert" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "StockItem" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "StockMovement" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Subscription" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SyncOp" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Target" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "TargetMonth" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "TerritoryAssignment" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "TourPlan" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "TourPlanEvent" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "TourPlanItem" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "UserRole" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- CreateTable
CREATE TABLE "IncentiveRule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "basis" "TargetType" NOT NULL,
    "thresholdPct" DECIMAL(5,2) NOT NULL,
    "ratePct" DECIMAL(5,2) NOT NULL,
    "updatedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IncentiveRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncentiveResult" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "mpoId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "targetValue" DECIMAL(14,2) NOT NULL,
    "achievedValue" DECIMAL(14,2) NOT NULL,
    "achievementPct" DECIMAL(7,1),
    "amount" DECIMAL(14,2) NOT NULL,
    "breakdown" JSONB NOT NULL,
    "calculatedById" TEXT NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IncentiveResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IncentiveRule_tenantId_key" ON "IncentiveRule"("tenantId");

-- CreateIndex
CREATE INDEX "IncentiveResult_tenantId_month_idx" ON "IncentiveResult"("tenantId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "IncentiveResult_tenantId_mpoId_month_key" ON "IncentiveResult"("tenantId", "mpoId", "month");

-- AddForeignKey
ALTER TABLE "IncentiveRule" ADD CONSTRAINT "IncentiveRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncentiveRule" ADD CONSTRAINT "IncentiveRule_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncentiveResult" ADD CONSTRAINT "IncentiveResult_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncentiveResult" ADD CONSTRAINT "IncentiveResult_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncentiveResult" ADD CONSTRAINT "IncentiveResult_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncentiveResult" ADD CONSTRAINT "IncentiveResult_calculatedById_fkey" FOREIGN KEY ("calculatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "IncentiveRule" ADD CONSTRAINT "IncentiveRule_values" CHECK (
  "thresholdPct" >= 0 AND "thresholdPct" <= 500 AND "ratePct" >= 0 AND "ratePct" <= 100
);
ALTER TABLE "IncentiveResult" ADD CONSTRAINT "IncentiveResult_values" CHECK (
  "month" ~ '^\d{4}-(0[1-9]|1[0-2])$' AND "targetValue" >= 0 AND "achievedValue" >= 0 AND "amount" >= 0
);
