import { updateMockDatabase } from "@/data/mock-store";
import { createEngineBatchRecords } from "@/features/outfits/engine-batch";
import { ROLE_LABELS, ROLE_TO_CATEGORIES } from "@/lib/catalog";
import { isToday, localDateKey } from "@/lib/dates";
import { createId } from "@/lib/id";
import {
  MOCK_USER_ID,
  type ItemEvent,
  type MockDatabase,
  type OccasionRequest,
  type Outfit,
  type OutfitConstraints,
  type OutfitFeedback,
  type OutfitRole,
  type OutfitSource,
} from "@/types/domain";
import { getLatestReaction, getTodaysDailyBatch } from "./selectors";

interface AppendBatchOptions {
  source: OutfitSource;
  now: Date;
  rotation?: number;
  prompt?: string | null;
  constraints?: OutfitConstraints | null;
}

/**
 * Runs the recommendation engine to create a new batch, appends it to the
 * database, and records `generated` item events. Batch ids stay unique per
 * day/source; each extra batch of the day rotates past the previous top picks.
 */
function appendBatch(
  db: MockDatabase,
  options: AppendBatchOptions
): { db: MockDatabase; batchId: string } {
  const now = options.now;
  const nowIso = now.toISOString();
  const localDate = localDateKey(now);
  const existingToday = db.recommendationBatches.filter(
    (batch) => batch.source === options.source && batch.localDate === localDate
  ).length;
  const batchId = `batch-${options.source}-${localDate}-${existingToday + 1}`;
  const records = createEngineBatchRecords({
    db,
    batchId,
    localDate,
    source: options.source,
    now: nowIso,
    offset: options.rotation ?? existingToday,
    prompt: options.prompt ?? null,
    constraints: options.constraints ?? null,
  });

  const generatedEvents: ItemEvent[] = records.outfitItems.map((row) => ({
    id: createId("event"),
    userId: MOCK_USER_ID,
    itemId: row.itemId,
    outfitId: row.outfitId,
    type: "generated",
    createdAt: nowIso,
  }));

  return {
    batchId,
    db: {
      ...db,
      recommendationBatches: [...db.recommendationBatches, records.batch],
      outfits: [...db.outfits, ...records.outfits],
      outfitItems: [...db.outfitItems, ...records.outfitItems],
      itemEvents: [...db.itemEvents, ...generatedEvents],
    },
  };
}

export const outfitsRepository = {
  /** Guarantees today's daily batch exists (e.g. after the date rolls over). */
  ensureDailyBatch(): void {
    updateMockDatabase((db) => {
      const now = new Date();
      if (getTodaysDailyBatch(db, now)) return db;
      return appendBatch(db, { source: "daily", now }).db;
    });
  },

  /**
   * Appends a fresh daily batch rotated past the prior top picks so
   * "Generate another batch" visibly changes the line-up.
   */
  regenerateDailyBatch(): string | null {
    let batchId: string | null = null;
    updateMockDatabase((db) => {
      const now = new Date();
      const result = appendBatch(db, { source: "daily", now });
      batchId = result.batchId;
      return result.db;
    });
    return batchId;
  },

  /** Generates a custom batch and records the occasion request together. */
  generateCustomBatch(
    prompt: string,
    constraints: OutfitConstraints
  ): string | null {
    let batchId: string | null = null;
    updateMockDatabase((db) => {
      const now = new Date();
      const nowIso = now.toISOString();
      const localDate = localDateKey(now);
      const existingToday = db.recommendationBatches.filter(
        (batch) =>
          batch.source === "custom" && batch.localDate === localDate
      ).length;
      const nextBatchId = `batch-custom-${localDate}-${existingToday + 1}`;
      const records = createEngineBatchRecords({
        db,
        batchId: nextBatchId,
        localDate,
        now: nowIso,
        source: "custom",
        prompt,
        constraints,
      });
      const request: OccasionRequest = {
        id: createId("request"),
        userId: MOCK_USER_ID,
        prompt,
        constraints,
        createdAt: nowIso,
      };
      const generatedEvents: ItemEvent[] = records.outfitItems.map((row) => ({
        id: createId("event"),
        userId: MOCK_USER_ID,
        itemId: row.itemId,
        outfitId: row.outfitId,
        type: "generated",
        createdAt: nowIso,
      }));

      batchId = nextBatchId;
      return {
        ...db,
        recommendationBatches: [...db.recommendationBatches, records.batch],
        outfits: [...db.outfits, ...records.outfits],
        outfitItems: [...db.outfitItems, ...records.outfitItems],
        occasionRequests: [...db.occasionRequests, request],
        itemEvents: [...db.itemEvents, ...generatedEvents],
      };
    });
    return batchId;
  },

  /** Replaces one slot with an eligible, available piece from the closet. */
  replaceOutfitPiece(
    outfitId: string,
    role: OutfitRole,
    newItemId: string
  ): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => {
      const row = db.outfitItems.find(
        (candidate) =>
          candidate.outfitId === outfitId && candidate.role === role
      );
      if (!row || row.itemId === newItemId) return db;

      const nextItem = db.wardrobeItems.find((item) => item.id === newItemId);
      if (!nextItem || nextItem.status !== "available") return db;
      if (!ROLE_TO_CATEGORIES[role].includes(nextItem.category)) return db;

      const oldItemId = row.itemId;
      const feedback: OutfitFeedback = {
        id: createId("feedback"),
        userId: MOCK_USER_ID,
        outfitId,
        type: "replace_request",
        note: `Replaced ${ROLE_LABELS[role].toLowerCase()} with ${nextItem.name}.`,
        createdAt: nowIso,
      };
      const events: ItemEvent[] = [
        {
          id: createId("event"),
          userId: MOCK_USER_ID,
          itemId: oldItemId,
          outfitId,
          type: "rejected",
          createdAt: nowIso,
        },
        {
          id: createId("event"),
          userId: MOCK_USER_ID,
          itemId: newItemId,
          outfitId,
          type: "selected",
          createdAt: nowIso,
        },
      ];

      return {
        ...db,
        outfitItems: db.outfitItems.map((candidate) =>
          candidate.id === row.id
            ? { ...candidate, itemId: newItemId }
            : candidate
        ),
        outfitFeedback: [...db.outfitFeedback, feedback],
        itemEvents: [...db.itemEvents, ...events],
      };
    });
  },

  /** Likes/dislikes are mutually exclusive; clicking the active one clears it. */
  toggleOutfitReaction(outfitId: string, reaction: "like" | "dislike"): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => {
      const current = getLatestReaction(db, outfitId);
      if (current === reaction) {
        return {
          ...db,
          outfitFeedback: db.outfitFeedback.filter(
            (entry) =>
              !(
                entry.outfitId === outfitId &&
                (entry.type === "like" || entry.type === "dislike")
              )
          ),
        };
      }
      const entry: OutfitFeedback = {
        id: createId("feedback"),
        userId: MOCK_USER_ID,
        outfitId,
        type: reaction,
        note: null,
        createdAt: nowIso,
      };
      return { ...db, outfitFeedback: [...db.outfitFeedback, entry] };
    });
  },

  toggleOutfitSaved(outfitId: string): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => {
      const outfit = db.outfits.find((candidate) => candidate.id === outfitId);
      if (!outfit) return db;
      const nextSaved = !outfit.isSaved;
      return {
        ...db,
        outfits: db.outfits.map((candidate) =>
          candidate.id === outfitId
            ? { ...candidate, isSaved: nextSaved }
            : candidate
        ),
        outfitFeedback: nextSaved
          ? [
              ...db.outfitFeedback,
              {
                id: createId("feedback"),
                userId: MOCK_USER_ID,
                outfitId,
                type: "save",
                note: null,
                createdAt: nowIso,
              } satisfies OutfitFeedback,
            ]
          : db.outfitFeedback,
      };
    });
  },

  /**
   * Marks an outfit as worn today: stamps `wornAt`, updates piece wear counts
   * and last-worn dates, and appends `worn` events + feedback. Idempotent for
   * the same local day.
   */
  markOutfitWorn(outfitId: string): void {
    const now = new Date();
    const nowIso = now.toISOString();
    updateMockDatabase((db) => {
      const outfit = db.outfits.find((candidate) => candidate.id === outfitId);
      if (!outfit) return db;
      if (outfit.wornAt && isToday(outfit.wornAt, now)) return db;

      const rows = db.outfitItems.filter((row) => row.outfitId === outfitId);
      const pieceIds = new Set(rows.map((row) => row.itemId));

      const updatedItems = db.wardrobeItems.map((item) =>
        pieceIds.has(item.id)
          ? {
              ...item,
              wearCount: item.wearCount + 1,
              lastWornAt: nowIso,
              updatedAt: nowIso,
            }
          : item
      );

      const wornEvents: ItemEvent[] = rows.map((row) => ({
        id: createId("event"),
        userId: MOCK_USER_ID,
        itemId: row.itemId,
        outfitId,
        type: "worn",
        createdAt: nowIso,
      }));

      const wornFeedback: OutfitFeedback = {
        id: createId("feedback"),
        userId: MOCK_USER_ID,
        outfitId,
        type: "worn",
        note: null,
        createdAt: nowIso,
      };

      return {
        ...db,
        outfits: db.outfits.map((candidate): Outfit =>
          candidate.id === outfitId
            ? { ...candidate, wornAt: nowIso }
            : candidate
        ),
        wardrobeItems: updatedItems,
        itemEvents: [...db.itemEvents, ...wornEvents],
        outfitFeedback: [...db.outfitFeedback, wornFeedback],
      };
    });
  },
};
