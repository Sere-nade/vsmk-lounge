import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { isCurrentAdminOwner } from "@/lib/current-admin";
import { AdminAccountForm } from "@/components/admin/admin-account-form";
import { AdminAccountManager } from "@/components/admin/admin-account-manager";
import { decryptAdminUsername } from "@/lib/admin-account-security";

function formatAccountDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default async function AdminAccountsPage() {
  if (!(await isCurrentAdminOwner())) notFound();

  const [ownerCount, updaterCount, updaterAccounts] = await Promise.all([
    prisma.adminAccount.count({ where: { role: "OWNER", isActive: true } }),
    prisma.adminAccount.count({ where: { role: "MOGI_UPDATER", isActive: true } }),
    prisma.adminAccount.findMany({
      where: { role: "MOGI_UPDATER" },
      orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        usernameEncrypted: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  const managedUpdaterAccounts = updaterAccounts
    .filter((account) => account.isActive)
    .map((account) => ({
      id: account.id,
      label:
        decryptAdminUsername(account.usernameEncrypted) ??
        `Updater ${account.id.slice(-6).toUpperCase()}`,
      createdAt: formatAccountDate(account.createdAt),
      updatedAt: formatAccountDate(account.updatedAt),
    }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Admin Accounts</h1>
        <p className="mt-1 text-sm text-zinc-500">
          Only the owner can create, reset, and remove updater accounts. Passwords are stored as
          bcrypt hashes, and usernames are stored as login hashes plus encrypted display labels.
        </p>
      </div>

      <div className="grid max-w-xl grid-cols-2 gap-4">
        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm text-zinc-500">Owners</p>
          <p className="text-2xl font-bold">{ownerCount}</p>
        </div>
        <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <p className="text-sm text-zinc-500">Mogi updaters</p>
          <p className="text-2xl font-bold">{updaterCount}</p>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Create updater account</h2>
        <AdminAccountForm />
      </div>

      <div>
        <h2 className="mb-3 text-lg font-semibold">Manage updater accounts</h2>
        <AdminAccountManager accounts={managedUpdaterAccounts} />
      </div>
    </div>
  );
}
