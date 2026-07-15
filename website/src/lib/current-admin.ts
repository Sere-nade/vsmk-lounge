import "server-only";

import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, getSessionPayload } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function getCurrentAdminAccount() {
  const cookieStore = await cookies();
  const payload = await getSessionPayload(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  if (!payload) return null;

  const account = await prisma.adminAccount.findUnique({
    where: { id: payload.adminId },
    select: {
      id: true,
      role: true,
      isActive: true,
      createdAt: true,
    },
  });

  if (!account?.isActive) return null;
  return account;
}

export async function isCurrentAdminOwner(): Promise<boolean> {
  const account = await getCurrentAdminAccount();
  return account?.role === "OWNER";
}

export async function hasCurrentAdminAccount(): Promise<boolean> {
  return (await getCurrentAdminAccount()) !== null;
}
