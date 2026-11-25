-- CreateEnum
CREATE TYPE "TourPlanStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TourPlanItemStatus" AS ENUM ('PLANNED', 'VISITED', 'MISSED');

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
ALTER TABLE "TerritoryAssignment" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AlterTable
ALTER TABLE "UserRole" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- CreateTable
CREATE TABLE "TourPlan" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "ownerId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" "TourPlanStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TourPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TourPlanItem" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "planId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "doctorId" TEXT,
    "pharmacyId" TEXT,
    "status" "TourPlanItemStatus" NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TourPlanItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TourPlan_tenantId_status_idx" ON "TourPlan"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TourPlan_tenantId_ownerId_month_key" ON "TourPlan"("tenantId", "ownerId", "month");

-- CreateIndex
CREATE INDEX "TourPlanItem_tenantId_doctorId_date_idx" ON "TourPlanItem"("tenantId", "doctorId", "date");

-- CreateIndex
CREATE INDEX "TourPlanItem_tenantId_pharmacyId_date_idx" ON "TourPlanItem"("tenantId", "pharmacyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "TourPlanItem_planId_date_doctorId_key" ON "TourPlanItem"("planId", "date", "doctorId");

-- CreateIndex
CREATE UNIQUE INDEX "TourPlanItem_planId_date_pharmacyId_key" ON "TourPlanItem"("planId", "date", "pharmacyId");

-- AddForeignKey
ALTER TABLE "TourPlan" ADD CONSTRAINT "TourPlan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourPlan" ADD CONSTRAINT "TourPlan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourPlanItem" ADD CONSTRAINT "TourPlanItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourPlanItem" ADD CONSTRAINT "TourPlanItem_planId_fkey" FOREIGN KEY ("planId") REFERENCES "TourPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourPlanItem" ADD CONSTRAINT "TourPlanItem_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TourPlanItem" ADD CONSTRAINT "TourPlanItem_pharmacyId_fkey" FOREIGN KEY ("pharmacyId") REFERENCES "Pharmacy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Each item targets exactly one doctor or one pharmacy (not expressible in the Prisma schema).
ALTER TABLE "TourPlanItem" ADD CONSTRAINT "TourPlanItem_one_target_check"
  CHECK (("doctorId" IS NULL) <> ("pharmacyId" IS NULL));
