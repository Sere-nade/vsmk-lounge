-- AlterTable
ALTER TABLE "Player" ADD COLUMN "isHuman" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Mogi" ADD COLUMN "isAutomatic" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CpuEventSettings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "peopleCheckedAt" DATETIME,
    "lastEventAt" DATETIME,
    "lastError" TEXT
);
