-- CreateEnum
CREATE TYPE "TargetType" AS ENUM ('PRIMARY', 'SECONDARY');

-- AlterEnum
ALTER TYPE "ImportType" ADD VALUE 'SALES';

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
CREATE TABLE "Target" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "type" "TargetType" NOT NULL,
    "year" INTEGER NOT NULL,
    "territoryId" TEXT NOT NULL,
    "productId" TEXT,
    "annualValue" DECIMAL(14,2) NOT NULL,
    "annualQty" INTEGER,
    "weights" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Target_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TargetMonth" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "targetId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "qty" INTEGER,

    CONSTRAINT "TargetMonth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesImport" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "importJobId" TEXT,
    "invoiceNo" TEXT NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "distributorId" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "value" DECIMAL(14,2) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesImport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Target_tenantId_year_type_idx" ON "Target"("tenantId", "year", "type");

-- CreateIndex
CREATE INDEX "Target_tenantId_territoryId_year_idx" ON "Target"("tenantId", "territoryId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "TargetMonth_targetId_month_key" ON "TargetMonth"("targetId", "month");

-- CreateIndex
CREATE INDEX "SalesImport_tenantId_territoryId_invoiceDate_idx" ON "SalesImport"("tenantId", "territoryId", "invoiceDate");

-- CreateIndex
CREATE INDEX "SalesImport_tenantId_invoiceDate_idx" ON "SalesImport"("tenantId", "invoiceDate");

-- CreateIndex
CREATE UNIQUE INDEX "SalesImport_tenantId_invoiceNo_productId_key" ON "SalesImport"("tenantId", "invoiceNo", "productId");

-- AddForeignKey
ALTER TABLE "Target" ADD CONSTRAINT "Target_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Target" ADD CONSTRAINT "Target_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Target" ADD CONSTRAINT "Target_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Target" ADD CONSTRAINT "Target_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TargetMonth" ADD CONSTRAINT "TargetMonth_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TargetMonth" ADD CONSTRAINT "TargetMonth_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "Target"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_importJobId_fkey" FOREIGN KEY ("importJobId") REFERENCES "ImportJob"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_distributorId_fkey" FOREIGN KEY ("distributorId") REFERENCES "Distributor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One live target per (type, year, territory, product); "all products" (NULL) counted separately.
CREATE UNIQUE INDEX "Target_live_product_key" ON "Target"("tenantId", "type", "year", "territoryId", "productId")
  WHERE "deletedAt" IS NULL AND "productId" IS NOT NULL;
CREATE UNIQUE INDEX "Target_live_all_key" ON "Target"("tenantId", "type", "year", "territoryId")
  WHERE "deletedAt" IS NULL AND "productId" IS NULL;

ALTER TABLE "Target" ADD CONSTRAINT "Target_values" CHECK (
  "year" BETWEEN 2000 AND 2100 AND "annualValue" >= 0 AND ("annualQty" IS NULL OR "annualQty" >= 0)
  AND ("annualQty" IS NULL OR "productId" IS NOT NULL)
);
ALTER TABLE "TargetMonth" ADD CONSTRAINT "TargetMonth_values" CHECK (
  "month" BETWEEN 1 AND 12 AND "value" >= 0 AND ("qty" IS NULL OR "qty" >= 0)
);
ALTER TABLE "SalesImport" ADD CONSTRAINT "SalesImport_values" CHECK ("qty" > 0 AND "value" >= 0);
