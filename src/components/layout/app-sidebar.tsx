"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { useMockDatabase } from "@/data/hooks";
import { countPieces } from "@/features/home/selectors";
import { SIDEBAR_NAV } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function AppSidebar({
  initialDisplayName,
}: {
  initialDisplayName?: string | null;
}) {
  const pathname = usePathname();
  const db = useMockDatabase();
  const pieceCount = countPieces(db);
  const displayName = initialDisplayName?.trim() || db.profile.displayName;
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "MC";

  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col justify-between overflow-y-auto border-r border-outline-variant bg-surface-container-low p-6 lg:flex">
      <div className="flex flex-col gap-8">
        <Link
          href="/"
          aria-label="My Closet Lab home"
          className="self-start rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        >
          <BrandMark subtitle="Personal Stylist" />
        </Link>

        <nav aria-label="Primary navigation" className="flex flex-col gap-1">
          {SIDEBAR_NAV.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-[8px] px-3 py-2.5 text-label-lg transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  active
                    ? "bg-primary text-on-primary shadow-[var(--shadow-ambient)]"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                )}
              >
                <Icon
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0"
                  strokeWidth={active ? 2.2 : 1.9}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-4 border-t border-outline-variant pt-4">
        <Link
          href="/profile"
          className="group flex min-w-0 items-center gap-2.5 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-secondary-container text-label-md text-on-secondary-container"
          >
            {initials}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-label-lg text-on-surface transition-colors group-hover:text-primary">
              {displayName}
            </span>
            <span className="truncate text-label-sm text-on-surface-variant">
              {pieceCount} {pieceCount === 1 ? "piece" : "pieces"} · Your closet
            </span>
          </span>
        </Link>
        <ThemeSwitcher compact className="self-start" />
      </div>
    </aside>
  );
}
