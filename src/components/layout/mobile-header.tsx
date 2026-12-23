"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/layout/brand-mark";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { getSectionTitle } from "@/lib/navigation";

export function MobileHeader() {
  const pathname = usePathname();
  const title = getSectionTitle(pathname);

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-outline-variant bg-surface-container-low px-4 py-2.5 lg:hidden">
      <Link
        href="/"
        aria-label={`My Closet Lab — ${title}`}
        className="flex min-w-0 items-center gap-2.5 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <BrandMark compact size="sm" />
        <span className="truncate font-display text-base font-semibold leading-tight text-on-surface">
          {title}
        </span>
      </Link>
      <ThemeSwitcher compact />
    </header>
  );
}
