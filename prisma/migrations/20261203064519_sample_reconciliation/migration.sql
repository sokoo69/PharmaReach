-- CreateEnum
CREATE TYPE "SampleCountStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SampleAlertKind" AS ENUM ('DOCTOR_EXCESS', 'STOCK_MISMATCH');

-- CreateEnum
CREATE TYPE "SampleAlertStatus" AS ENUM ('OPEN', 'RESOLVED');

-- AlterTable
ALTER TABLE "Dcr" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DcrProduct" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "DcrSample" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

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
ALTER TABLE "SampleAllocation" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleBatch" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "SampleLedger" ADD COLUMN     "countId" TEXT,
ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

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
CREATE TABLE "SampleCount" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "mpoId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" "SampleCountStatus" NOT NULL DEFAULT 'SUBMITTED',
    "note" TEXT,
    "approverId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SampleCount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleCountLine" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "countId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "systemQty" INTEGER NOT NULL,
    "countedQty" INTEGER NOT NULL,

    CONSTRAINT "SampleCountLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SampleAlert" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "key" TEXT NOT NULL,
    "kind" "SampleAlertKind" NOT NULL,
    "status" "SampleAlertStatus" NOT NULL DEFAULT 'OPEN',
    "month" TEXT NOT NULL,
    "mpoId" TEXT NOT NULL,
    "doctorId" TEXT,
    "countId" TEXT,
    "qty" INTEGER NOT NULL,
    "threshold" INTEGER NOT NULL,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolveNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SampleAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SampleCount_tenantId_approverId_status_idx" ON "SampleCount"("tenantId", "approverId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SampleCount_tenantId_mpoId_month_key" ON "SampleCount"("tenantId", "mpoId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "SampleCountLine_countId_batchId_key" ON "SampleCountLine"("countId", "batchId");

-- CreateIndex
CREATE INDEX "SampleAlert_tenantId_status_createdAt_idx" ON "SampleAlert"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SampleAlert_tenantId_key_key" ON "SampleAlert"("tenantId", "key");

-- AddForeignKey
ALTER TABLE "SampleLedger" ADD CONSTRAINT "SampleLedger_countId_fkey" FOREIGN KEY ("countId") REFERENCES "SampleCount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleCount" ADD CONSTRAINT "SampleCount_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleCount" ADD CONSTRAINT "SampleCount_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleCount" ADD CONSTRAINT "SampleCount_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleCountLine" ADD CONSTRAINT "SampleCountLine_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleCountLine" ADD CONSTRAINT "SampleCountLine_countId_fkey" FOREIGN KEY ("countId") REFERENCES "SampleCount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleCountLine" ADD CONSTRAINT "SampleCountLine_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "SampleBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAlert" ADD CONSTRAINT "SampleAlert_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAlert" ADD CONSTRAINT "SampleAlert_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAlert" ADD CONSTRAINT "SampleAlert_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAlert" ADD CONSTRAINT "SampleAlert_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SampleAlert" ADD CONSTRAINT "SampleAlert_countId_fkey" FOREIGN KEY ("countId") REFERENCES "SampleCount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
