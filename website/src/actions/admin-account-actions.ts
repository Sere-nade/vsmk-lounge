"use server";

import { revalidatePath } from "next/cache";
import {
  encryptAdminUsername,
  hashAdminPassword,
  hashUsername,
} from "@/lib/admin-account-security";
import { isCurrentAdminOwner } from "@/lib/current-admin";
import { prisma } from "@/lib/prisma";

export type AdminAccountFormState = { error?: string; success?: string } | undefined;

export async function createMogiUpdaterAccountAction(
  _prevState: AdminAccountFormState,
  formData: FormData
): Promise<AdminAccountFormState> {
  if (!(await isCurrentAdminOwner())) {
    return { error: "Only the owner can create admin accounts." };
  }

  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (username.length < 3 || username.length > 50) {
    return { error: "Username must be 3-50 characters." };
  }
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  try {
    await prisma.adminAccount.create({
      data: {
        usernameHash: hashUsername(username),
        usernameEncrypted: encryptAdminUsername(username),
        passwordHash: await hashAdminPassword(password),
        role: "MOGI_UPDATER",
      },
    });
  } catch {
    return { error: "An account with that username already exists." };
  }

  revalidatePath("/admin/accounts");
  return { success: `Created updater account for ${username}.` };
}

export async function resetMogiUpdaterPasswordAction(
  _prevState: AdminAccountFormState,
  formData: FormData
): Promise<AdminAccountFormState> {
  if (!(await isCurrentAdminOwner())) {
    return { error: "Only the owner can change updater passwords." };
  }

  const accountId = String(formData.get("accountId") ?? "");
  const password = String(formData.get("password") ?? "");

  if (!accountId) return { error: "Account is required." };
  if (password.length < 8) {
    return { error: "Password must be at least 8 characters." };
  }

  const result = await prisma.adminAccount.updateMany({
    where: {
      id: accountId,
      role: "MOGI_UPDATER",
      isActive: true,
    },
    data: {
      passwordHash: await hashAdminPassword(password),
    },
  });

  if (result.count === 0) {
    return { error: "Updater account not found." };
  }

  revalidatePath("/admin/accounts");
  return { success: "Password changed." };
}

export async function removeMogiUpdaterAccountAction(
  _prevState: AdminAccountFormState,
  formData: FormData
): Promise<AdminAccountFormState> {
  if (!(await isCurrentAdminOwner())) {
    return { error: "Only the owner can remove updater accounts." };
  }

  const accountId = String(formData.get("accountId") ?? "");
  if (!accountId) return { error: "Account is required." };

  const result = await prisma.adminAccount.deleteMany({
    where: {
      id: accountId,
      role: "MOGI_UPDATER",
    },
  });

  if (result.count === 0) {
    return { error: "Updater account not found." };
  }

  revalidatePath("/admin/accounts");
  return { success: "Updater account removed." };
}
