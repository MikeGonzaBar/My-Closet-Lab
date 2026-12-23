import { ROLE_LABELS, ROLE_TO_CATEGORIES } from "@/lib/catalog";
import { isToday, localDateKey } from "@/lib/dates";
import type {
  FeedbackType,
  MockDatabase,
  OccasionRequest,
  Outfit,
  OutfitConstraints,
  OutfitItem,
  OutfitRole,
  RecommendationBatch,
  WardrobeItem,
} from "@/types/domain";
import { matchesConstraints } from "./request-constraints";

export type OutfitReaction = "like" | "dislike" | null;

export interface OutfitPieceView {
  row: OutfitItem;
  item: WardrobeItem;
  roleLabel: string;
}

export interface OutfitView {
  outfit: Outfit;
  pieces: OutfitPieceView[];
  reaction: OutfitReaction;
  isSaved: boolean;
  isWornToday: boolean;
  /** False when a piece was archived or moved to laundry after generation. */
  isFullyAvailable: boolean;
}

export interface DailyOutfitsView {
  batch: RecommendationBatch;
  outfits: OutfitView[];
}

/** The latest like/dislike across the append-only feedback log. */
export function getLatestReaction(
  db: MockDatabase,
  outfitId: string
): OutfitReaction {
  let latest: OutfitReaction = null;
  let latestAt = "";
  for (const entry of db.outfitFeedback) {
    if (entry.outfitId !== outfitId) continue;
    if (entry.type !== "like" && entry.type !== "dislike") continue;
    if (!latest || entry.createdAt >= latestAt) {
      latest = entry.type;
      latestAt = entry.createdAt;
    }
  }
  return latest;
}

export function buildOutfitView(
  db: MockDatabase,
  outfit: Outfit,
  now: Date = new Date()
): OutfitView {
  const itemsById = new Map(db.wardrobeItems.map((item) => [item.id, item]));
  const pieces: OutfitPieceView[] = db.outfitItems
    .filter((row) => row.outfitId === outfit.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .flatMap((row) => {
      const item = itemsById.get(row.itemId);
      if (!item) return [];
      return [{ row, item, roleLabel: ROLE_LABELS[row.role] }];
    });

  return {
    outfit,
    pieces,
    reaction: getLatestReaction(db, outfit.id),
    isSaved: outfit.isSaved,
    isWornToday: isToday(outfit.wornAt, now),
    isFullyAvailable:
      pieces.length > 0 &&
      pieces.every((piece) => piece.item.status === "available"),
  };
}

/** The most recently created daily batch for today's local date, if any. */
export function getTodaysDailyBatch(
  db: MockDatabase,
  now: Date = new Date()
): RecommendationBatch | null {
  const todayKey = localDateKey(now);
  let latest: RecommendationBatch | null = null;
  for (const batch of db.recommendationBatches) {
    if (batch.source !== "daily" || batch.localDate !== todayKey) continue;
    if (!latest || batch.createdAt >= latest.createdAt) {
      latest = batch;
    }
  }
  return latest;
}

/** All outfit views belonging to one batch, in stored display order. */
export function getOutfitsForBatch(
  db: MockDatabase,
  batchId: string,
  now: Date = new Date()
): OutfitView[] {
  return db.outfits
    .filter((outfit) => outfit.batchId === batchId)
    .map((outfit) => buildOutfitView(db, outfit, now));
}

export function getTodaysOutfits(
  db: MockDatabase,
  now: Date = new Date()
): DailyOutfitsView | null {
  const batch = getTodaysDailyBatch(db, now);
  if (!batch) return null;
  return { batch, outfits: getOutfitsForBatch(db, batch.id, now) };
}

/**
 * Custom requests and their batches are written in the same update with the
 * same timestamp and prompt, so that pair identifies the request to re-edit.
 */
export function getOccasionRequestForBatch(
  db: MockDatabase,
  batch: RecommendationBatch
): OccasionRequest | null {
  let match: OccasionRequest | null = null;
  for (const request of db.occasionRequests) {
    if (
      request.createdAt === batch.createdAt &&
      request.prompt === batch.prompt
    ) {
      match = request;
    }
  }
  return match;
}

/** Ready-to-wear pieces validated for custom outfit requests. */
export function getReadyToWearCount(db: MockDatabase): number {
  return db.wardrobeItems.filter((item) => item.status === "available").length;
}

export function getOutfitView(
  db: MockDatabase,
  outfitId: string,
  now: Date = new Date()
): OutfitView | null {
  const outfit = db.outfits.find((candidate) => candidate.id === outfitId);
  return outfit ? buildOutfitView(db, outfit, now) : null;
}

/**
 * Available pieces from the same slot category that can replace `currentItemId`.
 * Least-worn pieces come first so swaps quietly encourage rotation.
 */
export function getAlternativeItems(
  db: MockDatabase,
  role: OutfitRole,
  currentItemId: string,
  constraints: OutfitConstraints | null = null
): WardrobeItem[] {
  const allowedCategories = ROLE_TO_CATEGORIES[role];
  return db.wardrobeItems
    .filter(
      (item) =>
        item.status === "available" &&
        item.id !== currentItemId &&
        allowedCategories.includes(item.category) &&
        matchesConstraints(item, constraints)
    )
    .sort(
      (a, b) => a.wearCount - b.wearCount || a.name.localeCompare(b.name)
    );
}

/** Worn outfits, newest first (used by Home's recently worn strip). */
export function getRecentlyWornOutfits(
  db: MockDatabase,
  limit = 2,
  now: Date = new Date()
): OutfitView[] {
  return db.outfits
    .filter((outfit) => outfit.wornAt !== null)
    .sort((a, b) => (b.wornAt ?? "").localeCompare(a.wornAt ?? ""))
    .slice(0, limit)
    .map((outfit) => buildOutfitView(db, outfit, now));
}

export function getFeedbackLabel(type: FeedbackType | null): string | null {
  switch (type) {
    case "like":
      return "Liked";
    case "dislike":
      return "Disliked";
    case "save":
      return "Saved";
    case "worn":
      return "Worn";
    default:
      return null;
  }
}
