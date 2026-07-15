"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  SESSION_COOKIE_NAME,
  clearLoginAttempts,
  createSessionToken,
  isRateLimited,
  recordFailedLogin,
} from "@/lib/auth";
import { hashUsername, verifyAdminAccountPassword } from "@/lib/admin-account-security";
import { prisma } from "@/lib/prisma";

export type LoginState = { error?: string } | undefined;

function requestUsesHttps(headers: Headers): boolean {
  const forwardedProto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const forwarded = headers.get("forwarded")?.toLowerCase() ?? "";
  return forwardedProto === "https" || forwarded.includes("proto=https");
}

export async function loginAction(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const headerList = await headers();
  const ip = headerList.get("x-forwarded-for") ?? "local";
  const attemptKey = `${ip}:${hashUsername(username)}`;

  if (isRateLimited(attemptKey)) {
    return { error: "Too many attempts. Try again in a few minutes." };
  }

  const account = await prisma.adminAccount.findUnique({
    where: { usernameHash: hashUsername(username) },
  });
  const valid =
    account?.isActive === true &&
    (await verifyAdminAccountPassword(password, account.passwordHash));

  if (!valid) {
    recordFailedLogin(attemptKey);
    return { error: "Incorrect username or password." };
  }

  clearLoginAttempts(attemptKey);
  const token = await createSessionToken({ id: account.id, role: account.role });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: requestUsesHttps(headerList),
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  redirect("/admin");
}

export async function logoutAction() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect("/admin/login");
}
