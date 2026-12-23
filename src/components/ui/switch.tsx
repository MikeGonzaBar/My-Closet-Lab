"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface CheckboxToggleProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}

export function SwitchControl({
  checked,
  onCheckedChange,
  label,
  description,
  id,
  disabled = false,
  className,
}: CheckboxToggleProps) {
  const generatedId = React.useId();
  const controlId = id ?? generatedId;

  return (
    <label
      htmlFor={controlId}
      className={cn(
        "flex items-center justify-between gap-4 rounded-[12px] border border-outline-variant bg-surface-container-low px-4 py-3 cursor-pointer select-none",
        disabled && "opacity-50 cursor-not-allowed",
        className
      )}
    >
      {(label || description) && (
        <div className="flex flex-col gap-0.5">
          {label && (
            <span className="text-sm font-semibold text-on-surface">
              {label}
            </span>
          )}
          {description && (
            <span className="text-xs text-on-surface-variant">{description}</span>
          )}
        </div>
      )}
      <span className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center">
        <input
          id={controlId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onCheckedChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={cn(
            "flex h-6 w-6 items-center justify-center rounded-[6px] border transition-colors duration-[120ms] ease-out peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
            checked
              ? "border-primary bg-primary text-on-primary"
              : "border-outline bg-surface-container-lowest text-transparent"
          )}
        >
          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
        </span>
      </span>
    </label>
  );
}
