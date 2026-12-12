-- CreateEnum
CREATE TYPE "VisitRiskStatus" AS ENUM ('PENDING', 'GENUINE', 'FAKE');

-- CreateTable
CREATE TABLE "VisitRisk" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "dcrId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "signals" JSONB NOT NULL,
    "status" "VisitRiskStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisitRisk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VisitRisk_dcrId_key" ON "VisitRisk"("dcrId");

-- CreateIndex
CREATE INDEX "VisitRisk_tenantId_status_score_idx" ON "VisitRisk"("tenantId", "status", "score");

-- CreateIndex
CREATE INDEX "Dcr_tenantId_deviceId_checkInAt_idx" ON "Dcr"("tenantId", "deviceId", "checkInAt");

-- AddForeignKey
ALTER TABLE "VisitRisk" ADD CONSTRAINT "VisitRisk_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitRisk" ADD CONSTRAINT "VisitRisk_dcrId_fkey" FOREIGN KEY ("dcrId") REFERENCES "Dcr"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitRisk" ADD CONSTRAINT "VisitRisk_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

