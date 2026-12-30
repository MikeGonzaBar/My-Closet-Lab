import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createEngineBatchRecords,
  type EngineBatchInput,
} from "@/features/outfits/engine-batch";
import { mapClosetItem, type ClosetItemRow } from "@/features/closet/live-mappers";
import {
  applySignedUrlsToOutfitRows,
  buildLiveOutfitViewFromRow,
  collectEmbeddedWardrobeRows,
  type OutfitRow,
} from "@/features/outfits/live-mappers";
import type { OutfitView } from "@/features/outfits/types";
import { withSignedClosetRows } from "@/lib/storage/closet-images";
import { weatherRecommendationContext } from "@/features/weather/format";
import {
  getWeatherForLocation,
  loadProfileLocation,
} from "@/features/weather/open-meteo";
import { localDateKey } from "@/lib/dates";
import { createUuid } from "@/lib/id";
import type {
  BodyMeasurement,
  ItemEvent,
  Outfit,
  OutfitConstraints,
  OutfitFeedback,
  OutfitSource,
  RecommendationBatch,
  StylePreferences,
  WardrobeItem,
} from "@/types/domain";

type Db = SupabaseClient;

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function mapPreferences(
  row: Record<string, unknown> | null,
  userId: string
): StylePreferences {
  const now = new Date().toISOString();
  if (!row) {
    return {
      id: userId,
      userId,
      preferredStyles: [],
      avoidStyles: [],
      preferredFit: "Regular",
      preferredColors: [],
      avoidedColors: [],
      layering: "balanced",
      updatedAt: now,
    };
  }
  const layering =
    row.layering === "minimal" ||
    row.layering === "balanced" ||
    row.layering === "layered"
      ? row.layering
      : "balanced";
  return {
    id: asString(row.id, userId),
    userId,
    preferredStyles: stringArray(row.preferred_styles),
    avoidStyles: stringArray(row.avoid_styles),
    preferredFit: asString(row.preferred_fit, "Regular"),
    preferredColors: stringArray(row.preferred_colors),
    avoidedColors: stringArray(row.avoided_colors),
    layering,
    updatedAt: asString(row.updated_at, now),
  };
}

function mapBodyMeasurement(row: Record<string, unknown>): BodyMeasurement {
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    recordedAt: asString(row.recorded_at),
    unit: row.unit === "cm" ? "cm" : "in",
    heightCm: asNumberOrNull(row.height_cm),
    weightKg: asNumberOrNull(row.weight_kg),
    chestCm: asNumberOrNull(row.chest_cm),
    waistCm: asNumberOrNull(row.waist_cm),
    hipCm: asNumberOrNull(row.hip_cm),
    inseamCm: asNumberOrNull(row.inseam_cm),
    shoulderCm: asNumberOrNull(row.shoulder_cm),
    notes: typeof row.notes === "string" ? row.notes : null,
    createdAt: asString(row.created_at),
  };
}

function mapOutfitFeedbackRow(row: Record<string, unknown>): OutfitFeedback {
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    outfitId: asString(row.outfit_id),
    type: row.type as OutfitFeedback["type"],
    note: typeof row.note === "string" ? row.note : null,
    createdAt: asString(row.created_at),
  };
}

function mapItemEventRow(row: Record<string, unknown>): ItemEvent {
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    itemId: asString(row.item_id),
    outfitId: typeof row.outfit_id === "string" ? row.outfit_id : null,
    type: row.type as ItemEvent["type"],
    createdAt: asString(row.created_at),
  };
}

function mapOutfitHistoryRow(row: Record<string, unknown>): Outfit {
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    batchId: asString(row.batch_id),
    title: asString(row.title),
    score: typeof row.score === "number" ? row.score : 0,
    reason: asString(row.reason),
    occasion: asString(row.occasion),
    weatherSummary: asString(row.weather_summary),
    source: row.source as OutfitSource,
    isSaved: Boolean(row.is_saved),
    wornAt: typeof row.worn_at === "string" ? row.worn_at : null,
    createdAt: asString(row.created_at),
  };
}

function emptyEngineInputs(userId: string): EngineBatchInput {
  return {
    preferences: mapPreferences(null, userId),
    bodyMeasurements: [],
    wardrobeItems: [],
    outfits: [],
    outfitFeedback: [],
    itemEvents: [],
  };
}

/** Loads the engine inputs for one user from live Supabase tables. */
export async function loadEngineInputs(
  supabase: Db,
  userId: string
): Promise<{ input: EngineBatchInput; error: string | null }> {
  const [
    wardrobeRes,
    prefsRes,
    measurementsRes,
    outfitsRes,
    feedbackRes,
    eventsRes,
  ] = await Promise.all([
    supabase
      .from("wardrobe_items")
      .select("*, item_images(*)")
      .eq("user_id", userId),
    supabase
      .from("style_preferences")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("body_measurements")
      .select("*")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: false }),
    supabase.from("outfits").select("*").eq("user_id", userId),
    supabase.from("outfit_feedback").select("*").eq("user_id", userId),
    supabase.from("item_events").select("*").eq("user_id", userId),
  ]);

  const firstError =
    wardrobeRes.error?.message ||
    prefsRes.error?.message ||
    measurementsRes.error?.message ||
    outfitsRes.error?.message ||
    feedbackRes.error?.message ||
    eventsRes.error?.message ||
    null;
  if (firstError) {
    return { input: emptyEngineInputs(userId), error: firstError };
  }

  const signedRows = await withSignedClosetRows(
    supabase,
    (wardrobeRes.data ?? []) as Record<string, unknown>[]
  );
  const wardrobeItems: WardrobeItem[] = signedRows.map((row) =>
    mapClosetItem(row as unknown as ClosetItemRow)
  );

  const input: EngineBatchInput = {
    ...emptyEngineInputs(userId),
    preferences: mapPreferences(
      (prefsRes.data as Record<string, unknown> | null) ?? null,
      userId
    ),
    bodyMeasurements: (measurementsRes.data ?? []).map((row) =>
      mapBodyMeasurement(row as Record<string, unknown>)
    ),
    wardrobeItems,
    outfits: (outfitsRes.data ?? []).map((row) =>
      mapOutfitHistoryRow(row as Record<string, unknown>)
    ),
    itemEvents: (eventsRes.data ?? []).map((row) =>
      mapItemEventRow(row as Record<string, unknown>)
    ),
    outfitFeedback: (feedbackRes.data ?? []).map((row) =>
      mapOutfitFeedbackRow(row as Record<string, unknown>)
    ),
  };

  return { input, error: null };
}

export interface PersistBatchOptions {
  source: OutfitSource;
  prompt?: string | null;
  constraints?: OutfitConstraints | null;
  offset?: number;
  now?: Date;
}

export interface PersistBatchResult {
  batchId: string;
  error: string | null;
}

async function rollbackBatch(supabase: Db, batchId: string): Promise<void> {
  await supabase.from("recommendation_batches").delete().eq("id", batchId);
}

/** Runs the engine and inserts batch + outfits + pieces + generated events. */
export async function createAndPersistBatch(
  supabase: Db,
  userId: string,
  options: PersistBatchOptions
): Promise<PersistBatchResult> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const localDate = localDateKey(now);
  const batchId = createUuid();

  const { input, error: loadError } = await loadEngineInputs(supabase, userId);
  if (loadError) return { batchId, error: loadError };

  const records = createEngineBatchRecords({
    input,
    batchId,
    localDate,
    now: nowIso,
    source: options.source,
    prompt: options.prompt ?? null,
    constraints: options.constraints ?? null,
    userId,
    idFactory: createUuid,
    offset: options.offset ?? 0,
  });

  const { error: batchError } = await supabase
    .from("recommendation_batches")
    .insert({
      id: records.batch.id,
      user_id: userId,
      local_date: records.batch.localDate,
      source: records.batch.source,
      prompt: records.batch.prompt,
      constraints: records.batch.constraints,
      created_at: records.batch.createdAt,
    });
  if (batchError) return { batchId, error: batchError.message };

  if (records.outfits.length > 0) {
    const { error: outfitsError } = await supabase.from("outfits").insert(
      records.outfits.map((outfit) => ({
        id: outfit.id,
        user_id: userId,
        batch_id: outfit.batchId,
        title: outfit.title,
        score: outfit.score,
        reason: outfit.reason,
        occasion: outfit.occasion,
        weather_summary: outfit.weatherSummary,
        source: outfit.source,
        is_saved: outfit.isSaved,
        worn_at: outfit.wornAt,
        created_at: outfit.createdAt,
      }))
    );
    if (outfitsError) {
      await rollbackBatch(supabase, batchId);
      return { batchId, error: outfitsError.message };
    }
  }

  if (records.outfitItems.length > 0) {
    const { error: itemsError } = await supabase.from("outfit_items").insert(
      records.outfitItems.map((row) => ({
        id: row.id,
        user_id: userId,
        outfit_id: row.outfitId,
        item_id: row.itemId,
        role: row.role,
        sort_order: row.sortOrder,
      }))
    );
    if (itemsError) {
      await rollbackBatch(supabase, batchId);
      return { batchId, error: itemsError.message };
    }

    const { error: eventsError } = await supabase.from("item_events").insert(
      records.outfitItems.map((row) => ({
        id: createUuid(),
        user_id: userId,
        item_id: row.itemId,
        outfit_id: row.outfitId,
        type: "generated",
        created_at: nowIso,
      }))
    );
    if (eventsError) {
      await rollbackBatch(supabase, batchId);
      return { batchId, error: eventsError.message };
    }
  }

  if (options.source === "custom") {
    const { error: requestError } = await supabase
      .from("occasion_requests")
      .insert({
        id: createUuid(),
        user_id: userId,
        prompt: options.prompt ?? "",
        constraints: options.constraints ?? {},
        created_at: nowIso,
      });
    if (requestError) {
      await rollbackBatch(supabase, batchId);
      return { batchId, error: requestError.message };
    }
  }

  return { batchId, error: null };
}

/**
 * Maps raw outfit rows (with embedded `outfit_items > wardrobe_items >
 * item_images` and `outfit_feedback`) into API-ready `OutfitView`s, replacing
 * private Storage paths on embedded pieces with short-lived signed URLs.
 * Embedded rows are mutated in place while assembling the response.
 */
export async function mapLiveOutfitRows(
  supabase: Db,
  outfitRows: Record<string, unknown>[],
  now: Date = new Date(),
  batches: readonly RecommendationBatch[] = []
): Promise<OutfitView[]> {
  if (outfitRows.length === 0) return [];
  const embeddedRows = collectEmbeddedWardrobeRows(outfitRows);
  const signedRows =
    embeddedRows.length > 0
      ? await withSignedClosetRows(supabase, embeddedRows)
      : [];
  const signedById = new Map<string, ClosetItemRow>();
  for (const row of signedRows) {
    if (typeof row.id === "string") {
      signedById.set(row.id, row as unknown as ClosetItemRow);
    }
  }
  applySignedUrlsToOutfitRows(outfitRows, signedById);

  // Resolve fallback weather context for legacy outfits with a blank stored
  // summary. Callers with a known batch pass it in; list/history calls look
  // up only the batches that actually need a fallback.
  const contextByBatchId = new Map<string, string | null>();
  for (const batch of batches) {
    const context = batch.constraints?.weatherContext;
    contextByBatchId.set(
      batch.id,
      typeof context === "string" && context.trim() ? context.trim() : null
    );
  }
  const missingBatchIds = new Set<string>();
  for (const row of outfitRows) {
    const summary =
      typeof row.weather_summary === "string" ? row.weather_summary.trim() : "";
    const batchId = typeof row.batch_id === "string" ? row.batch_id : "";
    if (!summary && batchId && !contextByBatchId.has(batchId)) {
      missingBatchIds.add(batchId);
    }
  }
  if (missingBatchIds.size > 0) {
    const { data, error } = await supabase
      .from("recommendation_batches")
      .select("id, constraints")
      .in("id", [...missingBatchIds]);
    if (!error && Array.isArray(data)) {
      for (const entry of data as Record<string, unknown>[]) {
        if (typeof entry.id !== "string") continue;
        const constraints = entry.constraints as
          | OutfitConstraints
          | null
          | undefined;
        const context = constraints?.weatherContext;
        contextByBatchId.set(
          entry.id,
          typeof context === "string" && context.trim()
            ? context.trim()
            : null
        );
      }
    }
  }

  return outfitRows.flatMap((row) => {
    const batchId = typeof row.batch_id === "string" ? row.batch_id : "";
    const fallbackWeatherContext = contextByBatchId.get(batchId) ?? null;
    const view = buildLiveOutfitViewFromRow(
      row as unknown as OutfitRow,
      now,
      fallbackWeatherContext
    );
    return view ? [view] : [];
  });
}

/** Returns today's latest daily batch id, or null. */
export async function findTodaysDailyBatchId(
  supabase: Db,
  userId: string,
  now: Date = new Date()
): Promise<{ batchId: string | null; error: string | null }> {
  const localDate = localDateKey(now);
  const { data, error } = await supabase
    .from("recommendation_batches")
    .select("id")
    .eq("user_id", userId)
    .eq("local_date", localDate)
    .eq("source", "daily")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { batchId: null, error: error.message };
  return { batchId: data?.id ?? null, error: null };
}

/**
 * Best-effort local weather for daily batches. Returns null when the profile
 * has no location, the place is unknown, or Open-Meteo cannot be reached so
 * daily generation never fails because of weather.
 */
async function getDailyWeatherConstraints(
  supabase: Db,
  userId: string
): Promise<OutfitConstraints | null> {
  const location = await loadProfileLocation(supabase, userId);
  if (!location) return null;
  const result = await getWeatherForLocation(location);
  if (result.kind !== "ok") return null;
  return { weatherContext: weatherRecommendationContext(result.weather) };
}

/** Ensures a daily batch exists for today; creates one when missing. */
export async function ensureDailyBatch(
  supabase: Db,
  userId: string,
  now: Date = new Date()
): Promise<PersistBatchResult> {
  const existing = await findTodaysDailyBatchId(supabase, userId, now);
  if (existing.error) return { batchId: "", error: existing.error };
  if (existing.batchId) return { batchId: existing.batchId, error: null };
  const constraints = await getDailyWeatherConstraints(supabase, userId);
  return createAndPersistBatch(supabase, userId, {
    source: "daily",
    now,
    offset: 0,
    constraints,
  });
}

/** Always appends a fresh daily batch rotated past prior picks. */
export async function regenerateDailyBatch(
  supabase: Db,
  userId: string,
  offset?: number,
  now: Date = new Date()
): Promise<PersistBatchResult> {
  const localDate = localDateKey(now);
  const { count, error } = await supabase
    .from("recommendation_batches")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("local_date", localDate)
    .eq("source", "daily");
  if (error) return { batchId: "", error: error.message };
  const constraints = await getDailyWeatherConstraints(supabase, userId);
  return createAndPersistBatch(supabase, userId, {
    source: "daily",
    now,
    offset: offset ?? count ?? 0,
    constraints,
  });
}
