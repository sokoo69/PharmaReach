-- One open portal link per user (Prisma cannot express partial unique indexes).
CREATE UNIQUE INDEX "DistributorUser_one_open_per_user" ON "DistributorUser"("userId") WHERE "endDate" IS NULL;
