"use client";

import * as React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

const emptySubscribe = () => () => {};

interface ThemeSwitcherProps {
  className?: string;
  /** Icon-only segmented control for the sidebar footer and mobile header. */
  compact?: boolean;
}

export function ThemeSwitcher({ className, compact = false }: ThemeSwitcherProps) {
  const { theme, setTheme, resolvedTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const currentTheme = mounted ? theme ?? "light" : "light";
  const systemLabel =
    mounted && currentTheme === "system" && resolvedTheme
      ? ` (${resolvedTheme})`
      : "";

  return (
    <div
      role="radiogroup"
      aria-label="Appearance theme"
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-container-low p-1",
        compact && "gap-0.5 p-0.5",
        className
      )}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = currentTheme === value;
        const accessibleLabel =
          value === "system" ? `System${systemLabel}` : label;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={compact ? accessibleLabel : undefined}
            title={compact ? accessibleLabel : undefined}
            onClick={() => setTheme(value)}
            className={cn(
              "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
              compact ? "h-7 w-8 px-0" : "px-3 py-1.5",
              active
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {compact ? (
              <span className="sr-only">
                {label}
                {value === "system" ? systemLabel : ""}
              </span>
            ) : (
              <span>
                {label}
                {value === "system" ? systemLabel : ""}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
