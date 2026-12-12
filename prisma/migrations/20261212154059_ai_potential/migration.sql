-- CreateTable
CREATE TABLE "DoctorPotential" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "doctorId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "factors" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL,
    "explanation" JSONB,
    "explainedFor" TEXT,

    CONSTRAINT "DoctorPotential_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NextBestAction" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT current_setting('app.tenant_id', true),
    "mpoId" TEXT NOT NULL,
    "territoryId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "actions" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NextBestAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DoctorPotential_doctorId_key" ON "DoctorPotential"("doctorId");

-- CreateIndex
CREATE INDEX "DoctorPotential_tenantId_score_idx" ON "DoctorPotential"("tenantId", "score");

-- CreateIndex
CREATE UNIQUE INDEX "NextBestAction_mpoId_key" ON "NextBestAction"("mpoId");

-- CreateIndex
CREATE INDEX "NextBestAction_tenantId_idx" ON "NextBestAction"("tenantId");

-- AddForeignKey
ALTER TABLE "DoctorPotential" ADD CONSTRAINT "DoctorPotential_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DoctorPotential" ADD CONSTRAINT "DoctorPotential_doctorId_fkey" FOREIGN KEY ("doctorId") REFERENCES "Doctor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NextBestAction" ADD CONSTRAINT "NextBestAction_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NextBestAction" ADD CONSTRAINT "NextBestAction_mpoId_fkey" FOREIGN KEY ("mpoId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NextBestAction" ADD CONSTRAINT "NextBestAction_territoryId_fkey" FOREIGN KEY ("territoryId") REFERENCES "OrgNode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

