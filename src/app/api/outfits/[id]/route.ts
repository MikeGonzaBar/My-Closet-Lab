import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { updateOutfitBodySchema } from "@/features/outfits/validation";
import { createUuid } from "@/lib/id";
import { isToday, localDateKey } from "@/lib/dates";

const uuidSchema = z.string().uuid();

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

interface ItemSnapshot {
  id: string;
  wear_count: number;
  last_worn_at: string | null;
  updated_at: string;
}

/**
 * Marks an outfit worn at `targetWornAt`: stamps the outfit, increments the
 * piece wear counters, appends `worn` item events, and appends `worn`
 * feedback. Best-effort compensation restores the outfit and piece rows if a
 * later write fails.
 */
async function applyWear(
  supabase: SupabaseClient,
  userId: string,
  outfitId: string,
  previousWornAt: string | null,
  targetWornAt: string,
  nowIso: string
): Promise<string | null> {
  const { data: pieceRows, error: piecesError } = await supabase
    .from("outfit_items")
    .select("item_id")
    .eq("outfit_id", outfitId)
    .eq("user_id", userId);
  if (piecesError) return piecesError.message;

  const itemIds: string[] = [];
  for (const row of pieceRows ?? []) {
    const record = row as Record<string, unknown>;
    if (
      typeof record.item_id === "string" &&
      !itemIds.includes(record.item_id)
    ) {
      itemIds.push(record.item_id);
    }
  }

  const previousItems: ItemSnapshot[] = [];
  if (itemIds.length > 0) {
    const { data: itemRows, error: itemsError } = await supabase
      .from("wardrobe_items")
      .select("id, wear_count, last_worn_at, updated_at")
      .eq("user_id", userId)
      .in("id", itemIds);
    if (itemsError) return itemsError.message;

    for (const row of itemRows ?? []) {
      const record = row as Record<string, unknown>;
      if (typeof record.id !== "string") continue;
      previousItems.push({
        id: record.id,
        wear_count:
          typeof record.wear_count === "number" ? record.wear_count : 0,
        last_worn_at:
          typeof record.last_worn_at === "string"
            ? record.last_worn_at
            : null,
        updated_at:
          typeof record.updated_at === "string" ? record.updated_at : nowIso,
      });
    }
  }

  const restoreItems = async (updatedIds: string[]) => {
    for (const previous of previousItems) {
      if (!updatedIds.includes(previous.id)) continue;
      await supabase
        .from("wardrobe_items")
        .update({
          wear_count: previous.wear_count,
          last_worn_at: previous.last_worn_at,
          updated_at: previous.updated_at,
        })
        .eq("id", previous.id)
        .eq("user_id", userId);
    }
  };
  const restoreOutfit = async () => {
    await supabase
      .from("outfits")
      .update({ worn_at: previousWornAt })
      .eq("id", outfitId)
      .eq("user_id", userId);
  };

  const { error: outfitUpdateError } = await supabase
    .from("outfits")
    .update({ worn_at: targetWornAt })
    .eq("id", outfitId)
    .eq("user_id", userId);
  if (outfitUpdateError) return outfitUpdateError.message;

  const updatedItemIds: string[] = [];
  for (const previous of previousItems) {
    const { error: itemUpdateError } = await supabase
      .from("wardrobe_items")
      .update({
        wear_count: previous.wear_count + 1,
        last_worn_at: targetWornAt,
        updated_at: nowIso,
      })
      .eq("id", previous.id)
      .eq("user_id", userId);
    if (itemUpdateError) {
      await restoreItems(updatedItemIds);
      await restoreOutfit();
      return itemUpdateError.message;
    }
    updatedItemIds.push(previous.id);
  }

  const eventIds: string[] = [];
  if (previousItems.length > 0) {
    const eventRows = previousItems.map((item) => {
      const eventId = createUuid();
      eventIds.push(eventId);
      return {
        id: eventId,
        user_id: userId,
        item_id: item.id,
        outfit_id: outfitId,
        type: "worn",
        created_at: targetWornAt,
      };
    });
    const { error: eventsError } = await supabase
      .from("item_events")
      .insert(eventRows);
    if (eventsError) {
      await restoreItems(updatedItemIds);
      await restoreOutfit();
      return eventsError.message;
    }
  }

  const { error: feedbackError } = await supabase
    .from("outfit_feedback")
    .insert({
      id: createUuid(),
      user_id: userId,
      outfit_id: outfitId,
      type: "worn",
      note: null,
      created_at: targetWornAt,
    });
  if (feedbackError) {
    if (eventIds.length > 0) {
      await supabase
        .from("item_events")
        .delete()
        .in("id", eventIds)
        .eq("user_id", userId);
    }
    await restoreItems(updatedItemIds);
    await restoreOutfit();
    return feedbackError.message;
  }

  return null;
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Outfit not found" }, 404);
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const body = await readJsonBody(request);
  if (body === null) return json({ error: "Invalid JSON body" }, 400);

  const parsed = updateOutfitBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 422);

  const { data: outfit, error: outfitError } = await supabase
    .from("outfits")
    .select("id, is_saved, worn_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (outfitError) return json({ error: outfitError.message }, 500);
  if (!outfit) return json({ error: "Outfit not found" }, 404);

  const outfitRecord = outfit as Record<string, unknown>;
  let currentIsSaved = Boolean(outfitRecord.is_saved);
  let currentWornAt =
    typeof outfitRecord.worn_at === "string" ? outfitRecord.worn_at : null;
  const now = new Date();
  const nowIso = now.toISOString();

  const wantsWornUpdate =
    parsed.data.markWorn === true || parsed.data.wornAt !== undefined;

  if (wantsWornUpdate) {
    const explicitWornAt = parsed.data.wornAt !== undefined;
    const targetWornAt = explicitWornAt
      ? (parsed.data.wornAt ?? null)
      : nowIso;

    if (!explicitWornAt) {
      // markWorn=true is idempotent for the same local day.
      if (currentWornAt === null || !isToday(currentWornAt, now)) {
        const wearError = await applyWear(
          supabase,
          user.id,
          id,
          currentWornAt,
          nowIso,
          nowIso
        );
        if (wearError) return json({ error: wearError }, 500);
        currentWornAt = nowIso;
      }
    } else if (targetWornAt === null) {
      if (currentWornAt !== null) {
        const { error } = await supabase
          .from("outfits")
          .update({ worn_at: null })
          .eq("id", id)
          .eq("user_id", user.id);
        if (error) return json({ error: error.message }, 500);
        currentWornAt = null;
      }
    } else if (targetWornAt !== currentWornAt) {
      const sameDay =
        currentWornAt !== null &&
        localDateKey(new Date(currentWornAt)) ===
          localDateKey(new Date(targetWornAt));
      if (sameDay) {
        // Also worn on the same calendar day: adjust the timestamp without
        // incrementing wear counts or appending duplicate events.
        const { error } = await supabase
          .from("outfits")
          .update({ worn_at: targetWornAt })
          .eq("id", id)
          .eq("user_id", user.id);
        if (error) return json({ error: error.message }, 500);
        currentWornAt = targetWornAt;
      } else {
        const wearError = await applyWear(
          supabase,
          user.id,
          id,
          currentWornAt,
          targetWornAt,
          nowIso
        );
        if (wearError) return json({ error: wearError }, 500);
        currentWornAt = targetWornAt;
      }
    }
  }

  if (
    parsed.data.isSaved !== undefined &&
    parsed.data.isSaved !== currentIsSaved
  ) {
    const nextSaved = parsed.data.isSaved;
    const { error: saveError } = await supabase
      .from("outfits")
      .update({ is_saved: nextSaved })
      .eq("id", id)
      .eq("user_id", user.id);
    if (saveError) return json({ error: saveError.message }, 500);

    if (nextSaved) {
      const { error: feedbackError } = await supabase
        .from("outfit_feedback")
        .insert({
          id: createUuid(),
          user_id: user.id,
          outfit_id: id,
          type: "save",
          note: null,
          created_at: nowIso,
        });
      if (feedbackError) {
        await supabase
          .from("outfits")
          .update({ is_saved: currentIsSaved })
          .eq("id", id)
          .eq("user_id", user.id);
        return json({ error: feedbackError.message }, 500);
      }
    }
    // Un-saving never deletes prior feedback (the feedback log is append-only).
    currentIsSaved = nextSaved;
  }

  return json(
    {
      success: true,
      isSaved: currentIsSaved,
      wornAt: currentWornAt,
    },
    200
  );
}
