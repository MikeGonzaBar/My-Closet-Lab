"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MOBILE_NAV } from "@/lib/navigation";
import { cn } from "@/lib/utils";

export function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant bg-surface-container-lowest pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="flex items-stretch justify-around px-2 pb-1.5 pt-1.5">
        {MOBILE_NAV.map((item) => {
          const active = item.match(pathname);
          const Icon = item.icon;
          return (
            <li key={item.href} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="group flex flex-col items-center gap-0.5 rounded-[12px] px-1 py-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-[120ms] ease-out",
                    active
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant group-hover:bg-surface-container-low group-hover:text-on-surface"
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className="h-[19px] w-[19px]"
                    strokeWidth={active ? 2.2 : 1.9}
                  />
                </span>
                <span
                  className={cn(
                    "text-[11px] leading-4",
                    active
                      ? "font-semibold text-primary"
                      : "font-medium text-on-surface-variant"
                  )}
                >
                  {item.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
