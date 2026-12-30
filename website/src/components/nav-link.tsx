"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({
  href,
  also,
  className = "",
  children,
}: {
  href: string;
  /** Another part of the site that belongs to this link */
  also?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const inSection = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const isCurrent = inSection(href) || (also !== undefined && inSection(also));

  return (
    <Link
      href={href}
      aria-current={isCurrent ? "page" : undefined}
      className={`lounge-nav-link ${className}`}
    >
      {children}
    </Link>
  );
}
