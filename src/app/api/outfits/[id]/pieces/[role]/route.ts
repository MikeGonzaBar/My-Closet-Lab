import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { replacePieceBodySchema } from "@/features/outfits/validation";
import { ROLE_LABELS, ROLE_TO_CATEGORIES } from "@/lib/catalog";
import { createUuid } from "@/lib/id";
import { OUTFIT_ROLES, type OutfitRole } from "@/types/domain";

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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; role: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const { id, role } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Outfit not found" }, 404);
  }
  if (!(OUTFIT_ROLES as readonly string[]).includes(role)) {
    return json({ error: "Invalid role" }, 422);
  }

  const body = await readJsonBody(request);
  if (body === null) return json({ error: "Invalid JSON body" }, 400);
  const parsed = replacePieceBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 422);

  const { itemId } = parsed.data;
  if (!uuidSchema.safeParse(itemId).success) {
    return json({ error: "Invalid item" }, 422);
  }

  // 1. Verify the outfit belongs to the signed-in user.
  const { data: outfit, error: outfitError } = await supabase
    .from("outfits")
    .select("id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (outfitError) return json({ error: outfitError.message }, 500);
  if (!outfit) return json({ error: "Outfit not found" }, 404);

  // 2. Locate the slot being replaced.
  const { data: current, error: currentErr } = await supabase
    .from("outfit_items")
    .select("id, item_id")
    .eq("outfit_id", id)
    .eq("role", role)
    .eq("user_id", user.id)
    .maybeSingle();
  if (currentErr) return json({ error: currentErr.message }, 500);
  if (!current) return json({ error: "Slot not found" }, 404);

  const previousItemId =
    typeof (current as Record<string, unknown>).item_id === "string"
      ? ((current as Record<string, unknown>).item_id as string)
      : null;
  const slotId =
    typeof (current as Record<string, unknown>).id === "string"
      ? ((current as Record<string, unknown>).id as string)
      : null;
  if (!slotId || !previousItemId) {
    return json({ error: "Slot not found" }, 404);
  }

  // Replacing a piece with itself is a no-op (no duplicate events).
  if (previousItemId === itemId) return json({ success: true }, 200);

  // 3. Verify the replacement item is owned, available, and fits the slot.
  const { data: item, error: itemError } = await supabase
    .from("wardrobe_items")
    .select("id, name, category, status")
    .eq("id", itemId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (itemError) return json({ error: itemError.message }, 500);
  const itemRecord = (item ?? null) as Record<string, unknown> | null;
  const itemCategory =
    typeof itemRecord?.category === "string" ? itemRecord.category : "";
  const itemStatus =
    typeof itemRecord?.status === "string" ? itemRecord.status : "";
  const itemName =
    typeof itemRecord?.name === "string" ? itemRecord.name : "piece";
  const allowedCategories =
    ROLE_TO_CATEGORIES[role as OutfitRole];
  if (
    !itemRecord ||
    itemStatus !== "available" ||
    !allowedCategories.includes(
      itemCategory as (typeof allowedCategories)[number]
    )
  ) {
    return json({ error: "Invalid item" }, 422);
  }

  // 4. Update the slot, then append the feedback/events. Any later failure
  // compensates by restoring the slot and removing rows written by this call.
  const now = new Date().toISOString();
  const { error: updateErr } = await supabase
    .from("outfit_items")
    .update({ item_id: itemId })
    .eq("id", slotId)
    .eq("user_id", user.id);
  if (updateErr) return json({ error: updateErr.message }, 500);

  const restoreSlot = async () => {
    await supabase
      .from("outfit_items")
      .update({ item_id: previousItemId })
      .eq("id", slotId)
      .eq("user_id", user.id);
  };

  const feedbackId = createUuid();
  const { error: feedbackErr } = await supabase
    .from("outfit_feedback")
    .insert({
      id: feedbackId,
      user_id: user.id,
      outfit_id: id,
      type: "replace_request",
      note: `Replaced ${ROLE_LABELS[role as OutfitRole].toLowerCase()} with ${itemName}.`,
      created_at: now,
    });
  if (feedbackErr) {
    await restoreSlot();
    return json({ error: feedbackErr.message }, 500);
  }

  const eventIds = [createUuid(), createUuid()];
  const { error: eventsErr } = await supabase.from("item_events").insert([
    {
      id: eventIds[0],
      user_id: user.id,
      item_id: previousItemId,
      outfit_id: id,
      type: "rejected",
      created_at: now,
    },
    {
      id: eventIds[1],
      user_id: user.id,
      item_id: itemId,
      outfit_id: id,
      type: "selected",
      created_at: now,
    },
  ]);
  if (eventsErr) {
    await supabase
      .from("outfit_feedback")
      .delete()
      .eq("id", feedbackId)
      .eq("user_id", user.id);
    await restoreSlot();
    return json({ error: eventsErr.message }, 500);
  }

  return json({ success: true }, 200);
}
