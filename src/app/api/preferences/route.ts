import { updatePreferencesSchema } from "@/features/profile/validation";
import { createClient } from "@/lib/supabase/server";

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

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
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

  const { data, error } = await supabase
    .from("style_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return json({ error: error.message }, 500);
  }

  return json({ preferences: data ?? null }, 200);
}

export async function PATCH(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const body = await readJsonBody(request);
  if (body === null) {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = updatePreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }
  const patch = parsed.data;

  const { data: existing, error: loadError } = await supabase
    .from("style_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  if (loadError) {
    return json({ error: loadError.message }, 500);
  }

  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const merged = {
    preferred_styles:
      patch.preferredStyles ??
      stringArray(existing?.preferred_styles ?? metadata.preferred_styles),
    avoid_styles:
      patch.avoidStyles ??
      stringArray(existing?.avoid_styles ?? metadata.avoid_styles),
    preferred_fit:
      patch.preferredFit ??
      (typeof existing?.preferred_fit === "string" && existing.preferred_fit) ??
      (typeof metadata.preferred_fit === "string" && metadata.preferred_fit) ??
      "Regular",
    preferred_colors:
      patch.preferredColors ??
      stringArray(existing?.preferred_colors ?? metadata.preferred_colors),
    avoided_colors:
      patch.avoidedColors ??
      stringArray(existing?.avoided_colors ?? metadata.avoided_colors),
    layering:
      patch.layering ??
      (existing?.layering === "minimal" ||
      existing?.layering === "balanced" ||
      existing?.layering === "layered"
        ? existing.layering
        : "balanced"),
  };

  const now = new Date().toISOString();
  const { data: preferences, error: saveError } = await supabase
    .from("style_preferences")
    .upsert(
      {
        user_id: user.id,
        preferred_styles: merged.preferred_styles,
        avoid_styles: merged.avoid_styles,
        preferred_fit: merged.preferred_fit,
        preferred_colors: merged.preferred_colors,
        avoided_colors: merged.avoided_colors,
        layering: merged.layering,
        updated_at: now,
      },
      { onConflict: "user_id" }
    )
    .select()
    .single();

  if (saveError) {
    return json(
      { error: `Could not save style preferences: ${saveError.message}` },
      500
    );
  }

  const { error: metadataError } = await supabase.auth.updateUser({
    data: {
      preferred_styles: merged.preferred_styles,
      avoid_styles: merged.avoid_styles,
      preferred_fit: merged.preferred_fit,
      preferred_colors: merged.preferred_colors,
      avoided_colors: merged.avoided_colors,
    },
  });

  if (metadataError) {
    return json(
      {
        error: `Preferences saved, but account metadata could not be updated: ${metadataError.message}`,
        preferences,
      },
      500
    );
  }

  return json({ preferences }, 200);
}
