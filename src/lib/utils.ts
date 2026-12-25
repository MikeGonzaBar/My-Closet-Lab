import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * True for browser-local or pre-optimized remote URLs (private Storage signed
 * WebP URLs) that should bypass the Next image optimizer.
 */
export function shouldBypassImageOptimization(
  src: string | null | undefined
): boolean {
  return (
    typeof src === "string" &&
    (src.startsWith("data:") ||
      src.startsWith("blob:") ||
      src.startsWith("http://") ||
      src.startsWith("https://"))
  );
}
