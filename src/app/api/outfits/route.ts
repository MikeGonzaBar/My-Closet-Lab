import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import {
  listOutfitsQuerySchema,
  createBatchBodySchema,
} from "@/features/outfits/validation";
import {
  createAndPersistBatch,
  ensureDailyBatch,
  mapLiveOutfitRows,
  regenerateDailyBatch,
} from "@/features/outfits/live-service";
import {
  mapBatchRow,
  type BatchRow,
} from "@/features/outfits/live-mappers";
import type { RecommendationBatch } from "@/types/domain";

const uuidSchema = z.string().uuid();

const OUTFIT_SELECT = `
  *,
  outfit_items(*, wardrobe_items(*, item_images(*))),
  outfit_feedback(*)
`;

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const url = new URL(request.url);
  const params = url.searchParams;
  const parsed = listOutfitsQuerySchema.safeParse({
    batchId: params.get("batchId") || undefined,
    outfitId: params.get("outfitId") || undefined,
    today: params.get("today") || undefined,
    source: params.get("source") || undefined,
    saved: params.get("saved") || undefined,
    worn: params.get("worn") || undefined,
    history: params.get("history") || undefined,
    limit: params.get("limit") || undefined,
  });

  if (!parsed.success) return json({ error: parsed.error.flatten() }, 422);

  if (parsed.data.batchId && !uuidSchema.safeParse(parsed.data.batchId).success) {
    return json({ error: "Batch not found" }, 404);
  }
  if (
    parsed.data.outfitId &&
    !uuidSchema.safeParse(parsed.data.outfitId).success
  ) {
    return json({ error: "Outfit not found" }, 404);
  }

  // Single outfit lookup: resolves the outfit's batch and returns the full
  // batch line-up so callers can revisit the outfit in context (history).
  if (parsed.data.outfitId) {
    const { data: outfitData, error: outfitError } = await supabase
      .from("outfits")
      .select("id, batch_id")
      .eq("id", parsed.data.outfitId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (outfitError) return json({ error: outfitError.message }, 500);
    if (!outfitData) return json({ error: "Outfit not found" }, 404);

    const outfitRecord = outfitData as Record<string, unknown>;
    const batchId =
      typeof outfitRecord.batch_id === "string" ? outfitRecord.batch_id : null;
    if (!batchId) return json({ error: "Outfit not found" }, 404);

    const { data: batchData, error: batchError } = await supabase
      .from("recommendation_batches")
      .select("*")
      .eq("id", batchId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (batchError) return json({ error: batchError.message }, 500);
    if (!batchData) return json({ error: "Batch not found" }, 404);

    const { data: lineupData, error: lineupError } = await supabase
      .from("outfits")
      .select(OUTFIT_SELECT)
      .eq("user_id", user.id)
      .eq("batch_id", batchId)
      .order("score", { ascending: false })
      .order("created_at", { ascending: true });
    if (lineupError) return json({ error: lineupError.message }, 500);

    const rows = (lineupData ?? []) as Record<string, unknown>[];
    const batch: RecommendationBatch = mapBatchRow(batchData as BatchRow);
    const outfits = await mapLiveOutfitRows(supabase, rows, new Date(), [
      batch,
    ]);
    return json({ batch, outfits }, 200);
  }

  // Batch mode: explicit batchId, today's daily batch (auto-created), or
  // source=daily.
  let resolvedBatchId: string | null = parsed.data.batchId ?? null;
  const wantsTodaysDaily =
    !resolvedBatchId &&
    (parsed.data.today === "true" || parsed.data.source === "daily");

  if (wantsTodaysDaily) {
    const ensured = await ensureDailyBatch(supabase, user.id);
    if (ensured.error || !ensured.batchId) {
      return json(
        { error: ensured.error ?? "Unable to prepare today's outfits" },
        500
      );
    }
    resolvedBatchId = ensured.batchId;
  }

  if (resolvedBatchId) {
    const { data: batchData, error: batchError } = await supabase
      .from("recommendation_batches")
      .select("*")
      .eq("id", resolvedBatchId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (batchError) return json({ error: batchError.message }, 500);
    if (!batchData) return json({ error: "Batch not found" }, 404);

    let query = supabase
      .from("outfits")
      .select(OUTFIT_SELECT)
      .eq("user_id", user.id)
      .eq("batch_id", resolvedBatchId)
      .order("score", { ascending: false })
      .order("created_at", { ascending: true });

    if (parsed.data.source) {
      query = query.eq("source", parsed.data.source);
    }
    if (parsed.data.limit) {
      query = query.limit(parsed.data.limit);
    }

    const { data, error } = await query;
    if (error) return json({ error: error.message }, 500);

    const rows = (data ?? []) as Record<string, unknown>[];
    const batch = mapBatchRow(batchData as BatchRow);
    const outfits = await mapLiveOutfitRows(supabase, rows, new Date(), [
      batch,
    ]);
    return json({ batch, outfits }, 200);
  }

  // History/list mode: saved, worn, history (saved or worn), or a plain
  // limited list across all of the user's batches.
  let query = supabase
    .from("outfits")
    .select(OUTFIT_SELECT)
    .eq("user_id", user.id);

  if (parsed.data.history === "true") {
    query = query.or("is_saved.eq.true,worn_at.not.is.null");
  }
  if (parsed.data.saved === "true") {
    query = query.eq("is_saved", true);
  }
  if (parsed.data.worn === "true") {
    query = query.not("worn_at", "is", null);
  }
  if (parsed.data.source) {
    query = query.eq("source", parsed.data.source);
  }
  // Order in SQL so the pre-sort cap keeps the most recent rows, then sort by
  // effective activity time in JS and apply the caller's limit.
  query = query
    .order("worn_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(500);

  const { data, error } = await query;
  if (error) return json({ error: error.message }, 500);

  const rows = (data ?? []) as Record<string, unknown>[];
  const outfits = await mapLiveOutfitRows(supabase, rows);
  outfits.sort((a, b) =>
    (b.outfit.wornAt ?? b.outfit.createdAt).localeCompare(
      a.outfit.wornAt ?? a.outfit.createdAt
    )
  );
  return json({ outfits: outfits.slice(0, parsed.data.limit ?? 50) }, 200);
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const body = await readJsonBody(request);
  if (body === null) return json({ error: "Invalid JSON body" }, 400);

  const parsed = createBatchBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 422);

  const input = parsed.data;
  let result;

  if (input.source === "daily") {
    // `regenerate` (or an explicit rotation offset) appends a fresh daily batch
    // rotated past prior picks; otherwise reuse or create today's batch.
    result =
      input.regenerate === true || input.offset !== undefined
        ? await regenerateDailyBatch(supabase, user.id, input.offset)
        : await ensureDailyBatch(supabase, user.id);
  } else {
    result = await createAndPersistBatch(supabase, user.id, {
      source: "custom",
      prompt: input.prompt ?? null,
      constraints: input.constraints ?? null,
      offset: input.offset,
    });
  }

  if (result.error) return json({ error: result.error }, 500);
  return json({ batchId: result.batchId }, 201);
}
