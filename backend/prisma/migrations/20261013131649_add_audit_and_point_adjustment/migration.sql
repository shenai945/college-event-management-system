-- AlterTable
ALTER TABLE "DepartmentStanding" ADD COLUMN     "competitionPoints" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "manualPoints" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "action" TEXT NOT NULL,
    "category" TEXT,
    "entityType" TEXT,
    "entityId" INTEGER,
    "adminUser" TEXT NOT NULL DEFAULT 'admin',
    "details" TEXT,
    "reason" TEXT,
    "oldValue" TEXT,
    "newValue" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PointAdjustment" (
    "id" SERIAL NOT NULL,
    "departmentId" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "adminUser" TEXT NOT NULL DEFAULT 'admin',
    "year" TEXT NOT NULL DEFAULT '2026-27',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PointAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "PointAdjustment_departmentId_idx" ON "PointAdjustment"("departmentId");

-- CreateIndex
CREATE INDEX "PointAdjustment_year_idx" ON "PointAdjustment"("year");

-- AddForeignKey
ALTER TABLE "PointAdjustment" ADD CONSTRAINT "PointAdjustment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;
