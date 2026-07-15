import "dotenv/config";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "../src/generated/prisma/client";

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function toBase64Url(value: Buffer): string {
  return value
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function encryptUsername(username: string, sessionSecret: string): string {
  const key = createHash("sha256")
    .update(`lounge-admin-username:${sessionSecret}`)
    .digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(username, "utf8"), cipher.final()]);

  return ["v1", toBase64Url(iv), toBase64Url(cipher.getAuthTag()), toBase64Url(encrypted)].join(
    "."
  );
}

async function main() {
  const username = process.env.INITIAL_OWNER_USERNAME?.trim();
  const password = process.env.INITIAL_OWNER_PASSWORD;
  const sessionSecret = process.env.SESSION_SECRET;

  if (!username || !password) {
    console.log("Initial owner variables are not set; skipping owner bootstrap.");
    return;
  }
  if (!sessionSecret) throw new Error("SESSION_SECRET is required to create the initial owner.");

  const databaseUrl = (process.env.DATABASE_URL ?? "file:./dev.db").replace(/^file:/, "");
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
  const prisma = new PrismaClient({ adapter });

  try {
    const existingOwner = await prisma.adminAccount.findFirst({
      where: { role: "OWNER", isActive: true },
      select: { id: true },
    });
    if (existingOwner) {
      console.log("An active owner already exists; skipping owner bootstrap.");
      return;
    }

    const normalizedUsername = normalizeUsername(username);
    await prisma.adminAccount.upsert({
      where: {
        usernameHash: createHash("sha256").update(normalizedUsername).digest("hex"),
      },
      create: {
        usernameHash: createHash("sha256").update(normalizedUsername).digest("hex"),
        usernameEncrypted: encryptUsername(username, sessionSecret),
        passwordHash: await bcrypt.hash(password, 12),
        role: "OWNER",
        isActive: true,
      },
      update: {
        usernameEncrypted: encryptUsername(username, sessionSecret),
        passwordHash: await bcrypt.hash(password, 12),
        role: "OWNER",
        isActive: true,
      },
    });
    console.log("Initial owner created.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
