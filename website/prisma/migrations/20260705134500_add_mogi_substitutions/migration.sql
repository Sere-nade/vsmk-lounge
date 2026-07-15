ALTER TABLE "MogiPlayer" ADD COLUMN "slotIndex" INTEGER;
ALTER TABLE "MogiPlayer" ADD COLUMN "isSubstitute" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MogiPlayer" ADD COLUMN "subInRace" INTEGER;
ALTER TABLE "MogiPlayer" ADD COLUMN "subOutRace" INTEGER;
ALTER TABLE "MogiPlayer" ADD COLUMN "subPenalty" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "MogiPlayer_mogiTeamId_slotIndex_idx" ON "MogiPlayer"("mogiTeamId", "slotIndex");
