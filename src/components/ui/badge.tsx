import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold leading-none whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral:
          "border border-outline-variant bg-surface-container-low text-on-surface",
        primary: "bg-primary text-on-primary",
        olive: "bg-secondary-container text-on-secondary-container",
        terracotta: "bg-tertiary-container text-on-tertiary-container",
        error: "bg-error-container text-on-error-container",
        outline:
          "border border-outline-variant bg-surface-container-lowest text-on-surface-variant",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant, className }))} {...props} />
  );
}

export { badgeVariants };
