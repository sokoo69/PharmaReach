-- CreateEnum
CREATE TYPE "SampleLedgerType" AS ENUM ('ALLOCATE', 'ISSUE', 'RETURN', 'ADJUST');

-- AlterTable
ALTER TABLE "Dcr" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DcrProduct" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Doctor" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "ImportJob" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "ManagerAssignment" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Notification" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "OrgNode" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Pharmacy" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Product" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "Role" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "RolePermission" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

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
CREATE TABLE "SampleBatch" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "productId" TEXT NOT NULL,
    "batchNo" TEXT NOT NULL,
    "expiry" DATE NOT NULL,
    "qtyReceived" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SampleBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleAllocation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "mpoId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SampleAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleLedger" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "mpoId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "type" "SampleLedgerType" NOT NULL,
    "qty" INTEGER NOT NULL,
    "month" TEXT,
    "doctorId" TEXT,
    "dcrId" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SampleLedger_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SampleBatch_tenantId_expiry_idx" ON "SampleBatch"("tenantId", "expiry");

-- CreateIndex
CREATE UNIQUE INDEX "SampleBatch_tenantId_productId_batchNo_key" ON "SampleBatch"("tenantId", "productId", "batchNo");

-- CreateIndex
CREATE INDEX "SampleAllocation_tenantId_month_idx" ON "SampleAllocation"("tenantId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "SampleAllocation_tenantId_mpoId_month_productId_key" ON "SampleAllocation"("tenantId", "mpoId", "month", "productId");

-- CreateIndex
CREATE INDEX "SampleLedger_tenantId_mpoId_batchId_idx" ON "SampleLedger"("tenantId", "mpoId", "batchId");

-- CreateIndex
CREATE INDEX "SampleLedger_tenantId_batchId_type_idx" ON "SampleLedger"("tenantId", "batchId", "type");

-- AddForeignKey
ALTER TABLE "SampleBatch" ADD CONSTRAINT "SampleBatch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleBatch" ADD CONSTRAINT "SampleBatch_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAllocation" ADD CONSTRAINT "SampleAllocation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAllocation" ADD CONSTRAINT "SampleAllocation_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAllocation" ADD CONSTRAINT "SampleAllocation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SampleBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_dcrId_fkey" FOREIGN KEY ("dcrId") REFERENCES "Dcr"("id") ON DELETE SET NULL ON UPDATE CASCADE;
