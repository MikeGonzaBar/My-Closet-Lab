import * as React from "react";
import { cn } from "@/lib/utils";

interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  tone?: "default" | "olive" | "warm";
}

export function Chip({
  selected = false,
  tone = "default",
  className,
  type = "button",
  ...props
}: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold leading-none whitespace-nowrap transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary cursor-pointer",
        selected
          ? "border-primary bg-primary text-on-primary"
          : tone === "olive"
            ? "border-transparent bg-secondary-container text-on-secondary-container hover:opacity-90"
            : tone === "warm"
              ? "border-outline-variant bg-surface-container-low text-on-surface hover:bg-surface-container"
              : "border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low",
        className
      )}
      {...props}
    />
  );
}
