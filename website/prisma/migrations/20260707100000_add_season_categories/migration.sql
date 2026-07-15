ALTER TABLE "Season" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'RT';

ALTER TABLE "DiscordMogiSubmission" ADD COLUMN "seasonCategory" TEXT NOT NULL DEFAULT 'RT';

CREATE INDEX "Season_category_isActive_idx" ON "Season"("category", "isActive");
CREATE INDEX "DiscordMogiSubmission_seasonCategory_idx" ON "DiscordMogiSubmission"("seasonCategory");
