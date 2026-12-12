-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "distributorId" TEXT,
ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

-- CreateTable
CREATE TABLE "DistributorUser" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "userId" TEXT NOT NULL,
    "distributorId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DistributorUser_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DistributorUser_tenantId_userId_idx" ON "DistributorUser"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "DistributorUser_tenantId_distributorId_idx" ON "DistributorUser"("tenantId", "distributorId");

-- CreateIndex
CREATE INDEX "Order_tenantId_distributorId_status_idx" ON "Order"("tenantId", "distributorId", "status");

-- AddForeignKey
ALTER TABLE "DistributorUser" ADD CONSTRAINT "DistributorUser_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DistributorUser" ADD CONSTRAINT "DistributorUser_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DistributorUser" ADD CONSTRAINT "DistributorUser_distributorId_fkey" FOREIGN KEY ("distributorId") REFERENCES "Distributor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_distributorId_fkey" FOREIGN KEY ("distributorId") REFERENCES "Distributor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

