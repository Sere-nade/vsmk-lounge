-- AlterTable
ALTER TABLE "SeasonRankTier" ADD COLUMN "icon" TEXT;

UPDATE "SeasonRankTier" SET "icon" = '/icons/grandmaster.png' WHERE lower("name") LIKE '%grandmaster%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/platinum.png' WHERE lower("name") LIKE '%platinum%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/sapphire.png' WHERE lower("name") LIKE '%sapphire%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/diamond.png' WHERE lower("name") LIKE '%diamond%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/emerald.png' WHERE lower("name") LIKE '%emerald%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/copper.png' WHERE lower("name") LIKE '%copper%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/bronze.png' WHERE lower("name") LIKE '%bronze%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/silver.png' WHERE lower("name") LIKE '%silver%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/master.png' WHERE lower("name") LIKE '%master%' AND lower("name") NOT LIKE '%grandmaster%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/pearl.png' WHERE lower("name") LIKE '%pearl%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/ruby.png' WHERE lower("name") LIKE '%ruby%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/gold.png' WHERE lower("name") LIKE '%gold%';
UPDATE "SeasonRankTier" SET "icon" = '/icons/iron.png' WHERE lower("name") LIKE '%iron%';
