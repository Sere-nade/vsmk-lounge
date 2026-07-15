-- CreateTable
CREATE TABLE "DiscordMogiSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "submittedByDiscordId" TEXT NOT NULL,
    "submittedFromChannelId" TEXT,
    "tableText" TEXT NOT NULL,
    "tier" TEXT,
    "raceCount" INTEGER NOT NULL DEFAULT 12,
    "roomNumber" INTEGER,
    "notes" TEXT,
    "staffMessageId" TEXT,
    "mogiId" TEXT,
    "approvedByDiscordId" TEXT,
    "approvedAt" DATETIME,
    "rejectedByDiscordId" TEXT,
    "rejectedAt" DATETIME,
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "DiscordMogiSubmission_status_idx" ON "DiscordMogiSubmission"("status");

-- CreateIndex
CREATE INDEX "DiscordMogiSubmission_submittedByDiscordId_idx" ON "DiscordMogiSubmission"("submittedByDiscordId");

-- CreateIndex
CREATE INDEX "DiscordMogiSubmission_createdAt_idx" ON "DiscordMogiSubmission"("createdAt");
