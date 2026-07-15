import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

const PRISMA_CLIENT_SIGNATURE = "20260706-mmr-adjustments";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaSignature?: string;
};

const sqliteUrl = (process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, "");

const adapter = new PrismaBetterSqlite3({ url: sqliteUrl });

const cachedPrisma =
  globalForPrisma.prismaSignature === PRISMA_CLIENT_SIGNATURE ? globalForPrisma.prisma : undefined;

export const prisma = cachedPrisma ?? new PrismaClient({ adapter });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaSignature = PRISMA_CLIENT_SIGNATURE;
}
