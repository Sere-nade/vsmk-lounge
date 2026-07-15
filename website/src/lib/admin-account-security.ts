import "server-only";

import bcrypt from "bcryptjs";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function hashUsername(username: string): string {
  return createHash("sha256").update(normalizeUsername(username)).digest("hex");
}

export async function hashAdminPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyAdminAccountPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

const USERNAME_ENCRYPTION_VERSION = "v1";

function getUsernameEncryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return createHash("sha256").update(`lounge-admin-username:${secret}`).digest();
}

function toBase64Url(value: Buffer): string {
  return value
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(value: string): Buffer {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  return Buffer.from(padded.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

export function encryptAdminUsername(username: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getUsernameEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(username, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    USERNAME_ENCRYPTION_VERSION,
    toBase64Url(iv),
    toBase64Url(tag),
    toBase64Url(encrypted),
  ].join(".");
}

export function decryptAdminUsername(value: string | null | undefined): string | null {
  if (!value) return null;

  const [version, encodedIv, encodedTag, encodedEncrypted] = value.split(".");
  if (
    version !== USERNAME_ENCRYPTION_VERSION ||
    !encodedIv ||
    !encodedTag ||
    !encodedEncrypted
  ) {
    return null;
  }

  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getUsernameEncryptionKey(),
      fromBase64Url(encodedIv)
    );
    decipher.setAuthTag(fromBase64Url(encodedTag));
    return Buffer.concat([
      decipher.update(fromBase64Url(encodedEncrypted)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
