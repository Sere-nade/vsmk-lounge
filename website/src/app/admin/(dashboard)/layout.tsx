import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutAction } from "@/actions/auth-actions";
import { getCurrentAdminAccount } from "@/lib/current-admin";

export default async function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  const currentAdmin = await getCurrentAdminAccount();
  if (!currentAdmin) redirect("/admin/login");
  const isOwner = currentAdmin.role === "OWNER";

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-zinc-200 pb-4 dark:border-zinc-800">
        <Link href="/admin" className="text-sm font-semibold hover:underline">
          Dashboard
        </Link>
        <Link href="/admin/players" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
          Players
        </Link>
        <Link href="/admin/skins" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
          Skins
        </Link>
        <Link href="/admin/mogis" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
          Mogis
        </Link>
        <Link href="/admin/seasons" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
          Seasons
        </Link>
        {isOwner && (
          <>
            <Link
              href="/admin/cpu-events"
              className="text-sm text-zinc-600 hover:underline dark:text-zinc-400"
            >
              CPU events
            </Link>
            <Link
              href="/admin/accounts"
              className="text-sm text-zinc-600 hover:underline dark:text-zinc-400"
            >
              Accounts
            </Link>
          </>
        )}
        <form action={logoutAction} className="ml-auto">
          <button id="admin-logout-button" type="submit" className="text-sm text-zinc-500 hover:underline">
            Log out
          </button>
        </form>
      </div>
      {children}
    </div>
  );
}
