"use client";

import Image from "next/image";
import { Heart } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { STATUS_META } from "@/lib/catalog";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";
import type { WardrobeItem } from "@/types/domain";

interface ClosetItemCardProps {
  item: WardrobeItem;
  onOpen: (itemId: string) => void;
}

export function ClosetItemCard({ item, onOpen }: ClosetItemCardProps) {
  const status = STATUS_META[item.status];
  const imageSrc = item.thumbnailUrl || item.imageUrl;

  return (
    <button
      type="button"
      onClick={() => onOpen(item.id)}
      aria-haspopup="dialog"
      aria-label={`View details for ${item.name}`}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-[12px] border border-outline-variant bg-surface-container-lowest text-left shadow-[var(--shadow-ambient)] transition-colors duration-[120ms] ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-surface-container-low">
        <Image
          src={imageSrc}
          alt={item.imageAlt}
          fill
          unoptimized={shouldBypassImageOptimization(imageSrc)}
          sizes="(min-width: 1280px) 216px, (min-width: 1024px) 22vw, (min-width: 640px) 30vw, 46vw"
          className={cn(
            "object-cover transition-transform duration-[220ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.02]",
            item.status === "archived" && "opacity-65 saturate-[0.85]"
          )}
        />
        {item.status !== "available" ? (
          <Badge
            variant={status.badge}
            className="absolute left-2 top-2 shadow-[var(--shadow-ambient)]"
          >
            {status.label}
          </Badge>
        ) : null}
        {item.favorite ? (
          <span className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full border border-outline-variant bg-surface-container-lowest text-tertiary">
            <Heart className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span className="sr-only">Favorite</span>
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-1 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="truncate text-title-md text-on-surface transition-colors group-hover:text-primary">
            {item.name}
          </h3>
          <span className="shrink-0 font-mono text-label-sm text-on-surface-variant">
            {item.size}
          </span>
        </div>
        <p className="truncate text-label-sm text-on-surface-variant">
          {item.brand} · {item.color}
        </p>
      </div>
    </button>
  );
}
