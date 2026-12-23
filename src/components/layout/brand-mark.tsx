import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  /** Compact icon-only rendering (e.g. collapsed header or mobile badge) */
  compact?: boolean;
  /** Subtitle shown beneath the wordmark in sidebar/auth surfaces */
  subtitle?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: { px: 32, imgClass: "h-8 w-8", titleClass: "text-[15px] leading-tight" },
  md: { px: 38, imgClass: "h-9.5 w-9.5", titleClass: "text-[17px] leading-tight" },
  lg: { px: 52, imgClass: "h-13 w-13", titleClass: "text-xl leading-tight" },
};

export function BrandMark({
  compact = false,
  subtitle = "Personal Stylist",
  size = "md",
  className,
}: BrandMarkProps) {
  const { px, imgClass, titleClass } = SIZE_MAP[size];

  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <Image
        src="/images/logo-mc.png"
        alt="My Closet Lab logo"
        width={px}
        height={px}
        priority
        className={cn(imgClass, "shrink-0 object-contain")}
      />
      {!compact && (
        <div className="flex flex-col">
          <span
            className={cn(
              "font-display font-semibold tracking-tight text-on-surface",
              titleClass
            )}
          >
            My Closet Lab
          </span>
          {subtitle && (
            <span className="text-[11px] font-medium leading-tight text-on-surface-variant">
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
