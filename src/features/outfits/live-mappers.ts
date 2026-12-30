import { ROLE_LABELS } from "@/lib/catalog";
import { isToday } from "@/lib/dates";
import { resolveOutfitWeatherSummary } from "@/features/weather/format";
import { mapClosetItem, type ClosetItemRow } from "@/features/closet/live-mappers";
import type {
  FeedbackType,
  Outfit,
  OutfitConstraints,
  OutfitFeedback,
  OutfitItem,
  OutfitRole,
  OutfitSource,
  RecommendationBatch,
  WardrobeItem,
} from "@/types/domain";
import type { OutfitView } from "@/features/outfits/types";

/**
 * Row shapes returned by the live `/api/outfits` endpoints (snake_case columns
 * with PostgREST-embedded `outfit_items` > `wardrobe_items`).
 */
export interface OutfitRow {
  id: string;
  user_id: string;
  batch_id: string;
  title: string;
  score: number;
  reason: string;
  occasion: string;
  weather_summary: string;
  source: string;
  is_saved: boolean;
  worn_at: string | null;
  created_at: string;
  outfit_items?: unknown;
  outfit_feedback?: unknown;
}

export interface OutfitItemRow {
  id: string;
  user_id: string;
  outfit_id: string;
  item_id: string;
  role: string;
  sort_order: number;
  wardrobe_items?: unknown;
}

export interface BatchRow {
  id: string;
  user_id: string;
  local_date: string;
  source: string;
  prompt: string | null;
  constraints: unknown;
  created_at: string;
}

export interface FeedbackRow {
  id: string;
  user_id: string;
  outfit_id: string;
  type: string;
  note: string | null;
  created_at: string;
}

function asBoolean(value: unknown): boolean {
  return Boolean(value);
}

function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return fallback;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** PostgREST returns many-to-one embeds as objects; tolerate arrays too. */
export function unwrapEmbeddedRow(value: unknown): Record<string, unknown> | null {
  if (Array.isArray(value)) {
    const first = value[0];
    return asRecord(first);
  }
  return asRecord(value);
}

export function mapOutfitRow(
  row: OutfitRow,
  fallbackWeatherContext: string | null = null
): Outfit {
  return {
    id: row.id,
    userId: row.user_id,
    batchId: row.batch_id,
    title: row.title,
    score: asNumber(row.score),
    reason: row.reason,
    occasion: row.occasion,
    weatherSummary: resolveOutfitWeatherSummary(
      row.weather_summary,
      fallbackWeatherContext,
      row.source
    ),
    source: row.source as OutfitSource,
    isSaved: asBoolean(row.is_saved),
    wornAt: row.worn_at,
    createdAt: row.created_at,
  };
}

export function mapOutfitItemRow(row: OutfitItemRow): OutfitItem {
  return {
    id: row.id,
    userId: row.user_id,
    outfitId: row.outfit_id,
    itemId: row.item_id,
    role: row.role as OutfitRole,
    sortOrder: asNumber(row.sort_order),
  };
}

export function mapBatchRow(row: BatchRow): RecommendationBatch {
  return {
    id: row.id,
    userId: row.user_id,
    localDate: row.local_date,
    source: row.source as OutfitSource,
    prompt: row.prompt,
    constraints: (row.constraints as OutfitConstraints | null) ?? null,
    createdAt: row.created_at,
  };
}

export function mapFeedbackRow(row: FeedbackRow): OutfitFeedback {
  return {
    id: row.id,
    userId: row.user_id,
    outfitId: row.outfit_id,
    type: row.type as FeedbackType,
    note: row.note,
    createdAt: row.created_at,
  };
}

/** Maps an embedded PostgREST `outfit_feedback` array, tolerating junk rows. */
export function mapFeedbackRows(value: unknown): OutfitFeedback[] {
  return asArray(value)
    .flatMap((entry) => {
      const record = asRecord(entry);
      if (!record || typeof record.id !== "string") return [];
      return [mapFeedbackRow(record as unknown as FeedbackRow)];
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function mapWardrobeItemFromEmbed(value: unknown): WardrobeItem | null {
  const row = unwrapEmbeddedRow(value);
  if (!row || typeof row.id !== "string") return null;
  return mapClosetItem(row as unknown as ClosetItemRow);
}

/** Builds an `OutfitView`-compatible piece from an embedded outfit_items row. */
export function mapOutfitPieceView(
  row: OutfitItemRow,
  item: WardrobeItem | null
): { row: OutfitItem; item: WardrobeItem; roleLabel: string } | null {
  if (!item) return null;
  const outfitItem = mapOutfitItemRow(row);
  return {
    row: outfitItem,
    item,
    roleLabel: ROLE_LABELS[outfitItem.role] ?? outfitItem.role,
  };
}

export type OutfitWithPieces = {
  outfit: Outfit;
  pieces: Array<{ row: OutfitItem; item: WardrobeItem; roleLabel: string }>;
};

/** Maps an outfits row with embedded outfit_items > wardrobe_items. */
export function mapOutfitWithPieces(
  row: OutfitRow,
  fallbackWeatherContext: string | null = null
): OutfitWithPieces | null {
  const outfit = mapOutfitRow(row, fallbackWeatherContext);
  const items = asArray(row.outfit_items);
  const pieces = items
    .map((itemRow: unknown) => {
      const r = asRecord(itemRow);
      if (!r) return null;
      return mapOutfitPieceView(
        r as unknown as OutfitItemRow,
        mapWardrobeItemFromEmbed(r.wardrobe_items)
      );
    })
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => a.row.sortOrder - b.row.sortOrder);
  return { outfit, pieces };
}

/** Latest like/dislike for one outfit across an append-only feedback log. */
export function latestReactionFromFeedback(
  feedback: readonly OutfitFeedback[],
  outfitId: string
): "like" | "dislike" | null {
  let latest: "like" | "dislike" | null = null;
  let latestAt = "";
  for (const entry of feedback) {
    if (entry.outfitId !== outfitId) continue;
    if (entry.type !== "like" && entry.type !== "dislike") continue;
    if (!latest || entry.createdAt >= latestAt) {
      latest = entry.type;
      latestAt = entry.createdAt;
    }
  }
  return latest;
}

/** Builds the UI `OutfitView` shape from a live outfit row + feedback list. */
export function buildLiveOutfitView(
  row: OutfitRow,
  feedback: readonly OutfitFeedback[],
  now: Date = new Date(),
  fallbackWeatherContext: string | null = null
): OutfitView | null {
  const mapped = mapOutfitWithPieces(row, fallbackWeatherContext);
  if (!mapped) return null;
  return {
    outfit: mapped.outfit,
    pieces: mapped.pieces,
    reaction: latestReactionFromFeedback(feedback, mapped.outfit.id),
    isSaved: mapped.outfit.isSaved,
    isWornToday: isToday(mapped.outfit.wornAt, now),
    isFullyAvailable:
      mapped.pieces.length > 0 &&
      mapped.pieces.every((piece) => piece.item.status === "available"),
  };
}

/**
 * Builds a UI `OutfitView` from a raw outfit row that embeds
 * `outfit_items > wardrobe_items` and `outfit_feedback`.
 */
export function buildLiveOutfitViewFromRow(
  row: OutfitRow,
  now: Date = new Date(),
  fallbackWeatherContext: string | null = null
): OutfitView | null {
  const feedback = mapFeedbackRows(row.outfit_feedback);
  return buildLiveOutfitView(row, feedback, now, fallbackWeatherContext);
}

export interface LiveBatchPayload {
  batch: RecommendationBatch;
  outfits: OutfitView[];
}

/** Maps a batch row that embeds outfits (with pieces) and optional feedback. */
export function mapLiveBatchPayload(
  batchRow: BatchRow & { outfits?: unknown },
  feedbackRows: FeedbackRow[] = [],
  now: Date = new Date()
): LiveBatchPayload {
  const batch = mapBatchRow(batchRow);
  const fallbackWeatherContext = batch.constraints?.weatherContext ?? null;
  const feedback = feedbackRows.map(mapFeedbackRow);
  const outfits = asArray(batchRow.outfits)
    .map((entry) => {
      const row = asRecord(entry);
      if (!row) return null;
      return buildLiveOutfitView(
        row as unknown as OutfitRow,
        feedback,
        now,
        fallbackWeatherContext
      );
    })
    .filter((view): view is OutfitView => view !== null)
    .sort((a, b) => a.outfit.createdAt.localeCompare(b.outfit.createdAt));
  return { batch, outfits };
}

/** Collects embedded wardrobe item rows so they can receive signed URLs. */
export function collectEmbeddedWardrobeRows(
  outfitRows: readonly unknown[]
): Record<string, unknown>[] {
  const collected: Record<string, unknown>[] = [];
  for (const outfit of outfitRows) {
    const outfitRecord = asRecord(outfit);
    if (!outfitRecord) continue;
    for (const itemRow of asArray(outfitRecord.outfit_items)) {
      const itemRecord = asRecord(itemRow);
      if (!itemRecord) continue;
      const wardrobe = unwrapEmbeddedRow(itemRecord.wardrobe_items);
      if (wardrobe) collected.push(wardrobe);
    }
  }
  return collected;
}

/**
 * Writes signed URLs from a signed wardrobe row map back onto embedded
 * `wardrobe_items` objects (mutating in place for response assembly).
 */
export function applySignedUrlsToOutfitRows(
  outfitRows: unknown[],
  signedById: Map<string, ClosetItemRow>
): void {
  for (const outfit of outfitRows) {
    const outfitRecord = asRecord(outfit);
    if (!outfitRecord) continue;
    const items = asArray(outfitRecord.outfit_items);
    for (const itemRow of items) {
      const itemRecord = asRecord(itemRow);
      if (!itemRecord) continue;
      const embedded = unwrapEmbeddedRow(itemRecord.wardrobe_items);
      if (!embedded || typeof embedded.id !== "string") continue;
      const signed = signedById.get(embedded.id);
      if (!signed) continue;
      itemRecord.wardrobe_items = signed;
    }
  }
}
