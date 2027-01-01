"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Archive, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { CATEGORY_LABELS, STATUS_META } from "@/lib/catalog";
import { formatLastWorn } from "@/lib/dates";
import { formatLengthInUnit } from "@/lib/units";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";
import type { GarmentMeasurement, WardrobeItem } from "@/types/domain";

interface ItemDetailModalProps {
  item: WardrobeItem | null;
  measurement?: GarmentMeasurement | null;
  onClose: () => void;
  onArchive: (item: WardrobeItem) => void;
  onRestore: (item: WardrobeItem) => void;
  onDeletePermanently?: (item: WardrobeItem) => Promise<void> | void;
}

function DetailRow({
  label,
  value,
  mono = false,
  valueClassName,
}: {
  label: string;
  value: string;
  mono?: boolean;
  valueClassName?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-label-sm text-on-surface-variant">{label}</dt>
      <dd
        className={cn(
          "text-body-md text-on-surface",
          mono && "font-mono text-[13px] font-medium leading-[19px]",
          valueClassName
        )}
      >
        {value}
      </dd>
    </div>
  );
}

export function ItemDetailModal({
  item,
  measurement = null,
  onClose,
  onArchive,
  onRestore,
  onDeletePermanently,
}: ItemDetailModalProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  if (!item) return null;
  const status = STATUS_META[item.status];
  const isArchived = item.status === "archived";
  const isConfirmingDelete = confirmDeleteId === item.id;
  const measurementRows: Array<{ label: string; value: number }> = [];
  if (measurement) {
    for (const [label, value] of [
      ["Chest", measurement.chest],
      ["Waist", measurement.waist],
      ["Length", measurement.length],
      ["Inseam", measurement.inseam],
      ["Sleeve", measurement.sleeve],
      ["Shoulder", measurement.shoulder],
    ] as const) {
      if (value != null) measurementRows.push({ label, value });
    }
  }
  const hasMeasurementNotes = Boolean(measurement?.notes);

  return (
    <Modal
      open
      onClose={onClose}
      labelledBy="item-modal-title"
      className="max-w-2xl"
    >
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface-container-low md:aspect-auto md:min-h-[440px]">
          <Image
            src={item.imageUrl}
            alt={item.imageAlt}
            fill
            unoptimized={shouldBypassImageOptimization(item.imageUrl)}
            sizes="(min-width: 768px) 320px, 100vw"
            className="object-cover"
          />
          {!isArchived && item.status !== "available" ? (
            <Badge
              variant={status.badge}
              className="absolute left-3 top-3 shadow-[var(--shadow-ambient)]"
            >
              {status.label}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-col justify-between gap-6 p-5 sm:p-6">
          <div className="flex flex-col gap-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-label-sm text-secondary">
                  {CATEGORY_LABELS[item.category]} · {item.subcategory}
                </span>
                <h2
                  id="item-modal-title"
                  className="text-headline-md text-on-surface"
                >
                  {item.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close item details"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-outline-variant text-on-surface-variant transition-colors duration-[120ms] ease-out hover:bg-surface-container hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>

            <dl className="grid grid-cols-2 gap-x-5 gap-y-3.5">
              <DetailRow label="Brand" value={item.brand} />
              <DetailRow label="Size" value={item.size} mono />
              <DetailRow label="Color" value={item.color} />
              <DetailRow label="Fit" value={item.fit} />
              <DetailRow
                label="Availability"
                value={status.label}
                valueClassName={
                  item.status === "laundry"
                    ? "text-tertiary"
                    : item.status === "available"
                      ? "text-secondary"
                      : "text-on-surface-variant"
                }
              />
              <DetailRow
                label="Last worn"
                value={formatLastWorn(item.lastWornAt)}
              />
              <DetailRow label="Fabric" value={item.fabric} />
              <DetailRow
                label="Worn"
                value={`${item.wearCount} ${
                  item.wearCount === 1 ? "time" : "times"
                }`}
              />
            </dl>

            {measurement && (measurementRows.length > 0 || hasMeasurementNotes) ? (
              <div className="flex flex-col gap-2 rounded-[8px] border border-outline-variant bg-surface-container-low p-3.5">
                <span className="text-label-md text-on-surface-variant">
                  Garment measurements · measured flat
                </span>
                {measurementRows.length > 0 ? (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-mono-md text-on-surface">
                    {measurementRows.map((row) => (
                      <span key={row.label}>
                        {row.label}{" "}
                        {formatLengthInUnit(row.value, measurement.unit)}
                      </span>
                    ))}
                  </div>
                ) : null}
                {measurement.notes ? (
                  <p className="text-label-sm text-on-surface-variant">
                    {measurement.notes}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-outline-variant pt-4">
            {isArchived && isConfirmingDelete && onDeletePermanently ? (
              <div className="flex w-full flex-wrap items-center justify-between gap-2.5 rounded-[10px] border border-error/40 bg-error-container px-3.5 py-2.5 text-body-sm text-on-error-container">
                <span>
                  Delete permanently? This removes the item and its photos for
                  good.
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isDeleting}
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isDeleting}
                    className="bg-error text-on-error hover:bg-error/90"
                    onClick={async () => {
                      setIsDeleting(true);
                      try {
                        await onDeletePermanently(item);
                      } finally {
                        setIsDeleting(false);
                        setConfirmDeleteId(null);
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {isDeleting ? "Deleting..." : "Confirm delete"}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <Link
                  href={`/closet/${item.id}/edit`}
                  className={buttonVariants({
                    variant: "primary",
                    size: "md",
                    className: "flex-1",
                  })}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit item
                </Link>
                {isArchived ? (
                  <>
                    <Button variant="secondary" onClick={() => onRestore(item)}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Restore
                    </Button>
                    {onDeletePermanently ? (
                      <Button
                        variant="secondary"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="text-error hover:bg-error-container hover:text-on-error-container"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Delete permanently
                      </Button>
                    ) : null}
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => onArchive(item)}
                    className="text-error hover:bg-error-container hover:text-on-error-container"
                  >
                    <Archive className="h-4 w-4" aria-hidden="true" />
                    Archive
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
