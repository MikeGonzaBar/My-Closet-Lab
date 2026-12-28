import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { outfitFeedbackBodySchema } from "@/features/outfits/validation";
import { createUuid } from "@/lib/id";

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

async function verifyOutfitOwnership(
  supabase: SupabaseClient,
  outfitId: string,
  userId: string
): Promise<{ error: string | null; found: boolean }> {
  const { data, error } = await supabase
    .from("outfits")
    .select("id")
    .eq("id", outfitId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return { error: error.message, found: false };
  return { error: null, found: Boolean(data) };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Outfit not found" }, 404);
  }

  const body = await readJsonBody(request);
  if (body === null) return json({ error: "Invalid JSON body" }, 400);
  const parsed = outfitFeedbackBodySchema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 422);

  const { type } = parsed.data;
  const note =
    typeof parsed.data.note === "string" && parsed.data.note.length > 0
      ? parsed.data.note
      : null;

  const ownership = await verifyOutfitOwnership(supabase, id, user.id);
  if (ownership.error) return json({ error: ownership.error }, 500);
  if (!ownership.found) return json({ error: "Outfit not found" }, 404);

  // Append-only feedback: like/dislike/save/worn history is never updated in
  // place. The most recent reaction wins when the UI resolves the latest state.
  const { data: feedback, error } = await supabase
    .from("outfit_feedback")
    .insert({
      id: createUuid(),
      user_id: user.id,
      outfit_id: id,
      type,
      note,
    })
    .select()
    .single();

  if (error) return json({ error: error.message }, 500);
  return json({ feedback }, 201);
}

/**
 * Clears the like/dislike reaction for an outfit. Only reaction rows are
 * removed; save/worn feedback stays append-only.
 */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Outfit not found" }, 404);
  }

  const type = new URL(request.url).searchParams.get("type");
  if (type !== "like" && type !== "dislike") {
    return json(
      { error: "Only like or dislike reactions can be cleared" },
      422
    );
  }

  const ownership = await verifyOutfitOwnership(supabase, id, user.id);
  if (ownership.error) return json({ error: ownership.error }, 500);
  if (!ownership.found) return json({ error: "Outfit not found" }, 404);

  const { error } = await supabase
    .from("outfit_feedback")
    .delete()
    .eq("outfit_id", id)
    .eq("user_id", user.id)
    .in("type", ["like", "dislike"]);
  if (error) return json({ error: error.message }, 500);

  return json({ success: true }, 200);
}
