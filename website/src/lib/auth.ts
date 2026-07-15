export const SESSION_COOKIE_NAME = process.env.SESSION_COOKIE_NAME ?? "lounge_admin_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export type AdminRole = "OWNER" | "MOGI_UPDATER";

export type AdminSessionPayload = {
  adminId: string;
  expiresAt: number;
  role: AdminRole;
};

/**
 * Sessions are stateless signed tokens (payload + HMAC-SHA256 signature) rather than
 * DB-backed rows, so the admin auth check in middleware.ts works on Next.js's Edge
 * runtime - a DB session lookup there would require the native better-sqlite3 binding,
 * which the Edge runtime can't load. Revoking all sessions just means rotating
 * SESSION_SECRET.
 */
async function getSigningKey(): Promise<CryptoKey> {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let str = "";
  for (const b of arr) str += String.fromCharCode(b);
  return btoa(str).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const str = atob(b64);
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i);
  return arr;
}

export async function createSessionToken(admin: { id: string; role: AdminRole }): Promise<string> {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = toBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        adminId: admin.id,
        expiresAt,
        role: admin.role,
      } satisfies AdminSessionPayload)
    )
  );
  const key = await getSigningKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payload) as BufferSource
  );
  return `${payload}.${toBase64Url(signature)}`;
}

export async function getSessionPayload(
  token: string | undefined | null
): Promise<AdminSessionPayload | null> {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const key = await getSigningKey();
  const validSignature = await crypto.subtle.verify(
    "HMAC",
    key,
    fromBase64Url(signature) as BufferSource,
    new TextEncoder().encode(payload) as BufferSource
  );
  if (!validSignature) return null;

  try {
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payload))) as Partial<
      AdminSessionPayload
    >;
    if (
      typeof decoded.adminId !== "string" ||
      typeof decoded.expiresAt !== "number" ||
      (decoded.role !== "OWNER" && decoded.role !== "MOGI_UPDATER")
    ) {
      return null;
    }
    return Date.now() < decoded.expiresAt
      ? {
          adminId: decoded.adminId,
          expiresAt: decoded.expiresAt,
          role: decoded.role,
        }
      : null;
  } catch {
    return null;
  }
}

export async function verifySessionToken(token: string | undefined | null): Promise<boolean> {
  return (await getSessionPayload(token)) !== null;
}

// Basic in-memory rate limiting for login attempts, keyed by client IP.
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function isRateLimited(key: string): boolean {
  const entry = loginAttempts.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(key);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

export function recordFailedLogin(key: string): void {
  const entry = loginAttempts.get(key);
  if (!entry || Date.now() > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: Date.now() + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearLoginAttempts(key: string): void {
  loginAttempts.delete(key);
}
