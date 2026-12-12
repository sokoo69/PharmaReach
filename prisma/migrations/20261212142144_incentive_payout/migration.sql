-- AlterTable
ALTER TABLE "IncentivePeriod" ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "paidById" TEXT,
ADD COLUMN     "paidOn" DATE,
ADD COLUMN     "paymentRef" TEXT,
ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- AddForeignKey
ALTER TABLE "IncentivePeriod" ADD CONSTRAINT "IncentivePeriod_paidById_fkey" FOREIGN KEY ("paidById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

