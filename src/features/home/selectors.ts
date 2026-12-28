import { daysSince } from "@/lib/dates";
import type { MockDatabase, WardrobeItem } from "@/types/domain";

export interface WardrobeSnapshot {
  /** Available pieces ready to wear right now. */
  readyToWear: number;
  /** Non-archived pieces in the working wardrobe. */
  totalActive: number;
  laundryCount: number;
  repairCount: number;
  /** Share of available pieces worn within the last 30 days. */
  rotationPercent: number;
  /** Available pieces not worn in the last 30 days. */
  unwornThisMonthCount: number;
  /** Least-recently-worn piece once it crosses the 21-day nudge threshold. */
  neglectedItem: WardrobeItem | null;
  /** Days since the neglected piece was last worn, or null if never worn. */
  neglectedDays: number | null;
}

const NEGLECT_AFTER_DAYS = 21;

export function getWardrobeSnapshot(
  db: Pick<MockDatabase, "wardrobeItems">,
  now: Date = new Date()
): WardrobeSnapshot {
  const active = db.wardrobeItems.filter((item) => item.status !== "archived");
  const available = active.filter((item) => item.status === "available");
  const wornRecently = available.filter(
    (item) => item.lastWornAt && daysSince(item.lastWornAt, now) < 30
  );

  const rotationPercent =
    available.length === 0
      ? 0
      : Math.round((wornRecently.length / available.length) * 100);

  const neverWorn = available.filter((item) => !item.lastWornAt);
  const stale = available
    .filter(
      (item) =>
        item.lastWornAt !== null &&
        daysSince(item.lastWornAt, now) >= NEGLECT_AFTER_DAYS
    )
    .sort(
      (a, b) =>
        daysSince(b.lastWornAt ?? "", now) - daysSince(a.lastWornAt ?? "", now) ||
        a.wearCount - b.wearCount
    );

  let neglectedItem: WardrobeItem | null = null;
  let neglectedDays: number | null = null;
  if (neverWorn.length > 0) {
    neglectedItem = [...neverWorn].sort(
      (a, b) => a.wearCount - b.wearCount || a.name.localeCompare(b.name)
    )[0];
    neglectedDays = null;
  } else if (stale.length > 0) {
    neglectedItem = stale[0];
    neglectedDays = daysSince(stale[0].lastWornAt ?? "", now);
  }

  return {
    readyToWear: available.length,
    totalActive: active.length,
    laundryCount: active.filter((item) => item.status === "laundry").length,
    repairCount: active.filter((item) => item.status === "repair").length,
    rotationPercent,
    unwornThisMonthCount: available.length - wornRecently.length,
    neglectedItem,
    neglectedDays,
  };
}

export function countPieces(
  db: Pick<MockDatabase, "wardrobeItems">
): number {
  return db.wardrobeItems.filter((item) => item.status !== "archived").length;
}
