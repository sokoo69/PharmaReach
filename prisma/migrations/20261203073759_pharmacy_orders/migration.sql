-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'CREDIT_HOLD', 'CONFIRMED', 'DISPATCHED', 'DELIVERED', 'CANCELLED');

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
ALTER TABLE "Distributor" ALTER COLUMN "tenantId" SET DEFAULT current_setting('app.tenant_id', true);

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
CREATE TABLE "DepotCoverage" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "depotId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DepotCoverage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "orderNo" TEXT NOT NULL,
    "clientUuid" TEXT NOT NULL,
    "pharmacyId" TEXT NOT NULL,
    "mpoId" TEXT NOT NULL,
    "depotId" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL,
    "total" DECIMAL(14,2) NOT NULL,
    "creditLimit" DECIMAL(14,2) NOT NULL,
    "dueAmount" DECIMAL(14,2) NOT NULL,
    "note" TEXT,
    "orderedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "lineTotal" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DepotCoverage_tenantId_depotId_idx" ON "DepotCoverage"("tenantId", "depotId");

-- CreateIndex
CREATE UNIQUE INDEX "DepotCoverage_tenantId_nodeId_key" ON "DepotCoverage"("tenantId", "nodeId");

-- CreateIndex
CREATE INDEX "Order_tenantId_mpoId_orderedAt_idx" ON "Order"("tenantId", "mpoId", "orderedAt");

-- CreateIndex
CREATE INDEX "Order_tenantId_depotId_status_idx" ON "Order"("tenantId", "depotId", "status");

-- CreateIndex
CREATE INDEX "Order_tenantId_pharmacyId_idx" ON "Order"("tenantId", "pharmacyId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_tenantId_clientUuid_key" ON "Order"("tenantId", "clientUuid");

-- CreateIndex
CREATE UNIQUE INDEX "Order_tenantId_orderNo_key" ON "Order"("tenantId", "orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_productId_key" ON "OrderItem"("orderId", "productId");

-- AddForeignKey
ALTER TABLE "DepotCoverage" ADD CONSTRAINT "DepotCoverage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepotCoverage" ADD CONSTRAINT "DepotCoverage_depotId_fkey" FOREIGN KEY ("depotId") REFERENCES "Depot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepotCoverage" ADD CONSTRAINT "DepotCoverage_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_pharmacyId_fkey" FOREIGN KEY ("pharmacyId") REFERENCES "Pharmacy"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_depotId_fkey" FOREIGN KEY ("depotId") REFERENCES "Depot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Order lines and totals are never negative.
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_qty_positive" CHECK ("qty" > 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_total_nonnegative" CHECK ("total" >= 0);
