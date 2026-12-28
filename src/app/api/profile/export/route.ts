import { createClient } from "@/lib/supabase/server";

function json(data: unknown, status: number, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

export async function GET() {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const userId = user.id;
  const [
    profile,
    preferences,
    measurements,
    wardrobeItems,
    itemImages,
    garmentMeasurements,
    recommendationBatches,
    outfits,
    outfitItems,
    itemEvents,
    outfitFeedback,
    occasionRequests,
    savedInspiration,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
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
    supabase
      .from("wardrobe_items")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("item_images")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("garment_measurements")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("recommendation_batches")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("outfits")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("outfit_items")
      .select("*")
      .eq("user_id", userId)
      .order("sort_order", { ascending: true }),
    supabase
      .from("item_events")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("outfit_feedback")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("occasion_requests")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("saved_inspiration")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
  ]);

  const failed = [
    profile.error,
    preferences.error,
    measurements.error,
    wardrobeItems.error,
    itemImages.error,
    garmentMeasurements.error,
    recommendationBatches.error,
    outfits.error,
    outfitItems.error,
    itemEvents.error,
    outfitFeedback.error,
    occasionRequests.error,
    savedInspiration.error,
  ].find(Boolean);

  if (failed) {
    return json(
      { error: `Could not export account data: ${failed.message}` },
      500
    );
  }

  // Raw storage paths are exported as metadata; no signed URLs are minted for
  // an export file. Every query is owner-scoped and backed by RLS.
  const bundle = {
    exportedAt: new Date().toISOString(),
    userId,
    email: user.email ?? null,
    profile: profile.data ?? null,
    preferences: preferences.data ?? null,
    measurements: measurements.data ?? [],
    wardrobeItems: wardrobeItems.data ?? [],
    itemImages: itemImages.data ?? [],
    garmentMeasurements: garmentMeasurements.data ?? [],
    recommendationBatches: recommendationBatches.data ?? [],
    outfits: outfits.data ?? [],
    outfitItems: outfitItems.data ?? [],
    itemEvents: itemEvents.data ?? [],
    outfitFeedback: outfitFeedback.data ?? [],
    occasionRequests: occasionRequests.data ?? [],
    savedInspiration: savedInspiration.data ?? [],
  };

  return json(bundle, 200, {
    "Content-Disposition": 'attachment; filename="my-closet-lab-account-data.json"',
    "Cache-Control": "no-store",
  });
}
