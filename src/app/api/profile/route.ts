import { updateProfileSchema } from "@/features/profile/validation";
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

function initialsFor(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "MC"
  );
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
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    return json({ error: error.message }, 500);
  }

  return json({ profile: data ?? null }, 200);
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

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }
  const patch = parsed.data;

  const { data: existing, error: loadError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (loadError) {
    return json({ error: loadError.message }, 500);
  }

  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const metadataName =
    typeof metadata.display_name === "string" && metadata.display_name.trim()
      ? metadata.display_name.trim()
      : null;
  const fallbackName =
    metadataName || user.email?.split("@")[0] || "My Closet user";

  const displayName =
    patch.displayName ??
    (typeof existing?.display_name === "string" && existing.display_name) ??
    fallbackName;
  const email =
    patch.email ??
    (typeof existing?.email === "string" && existing.email) ??
    user.email ??
    "";
  const unitPreference =
    patch.unitPreference ??
    (existing?.unit_preference === "cm" || existing?.unit_preference === "in"
      ? existing.unit_preference
      : metadata.unit_preference === "cm"
        ? "cm"
        : "in");
  const location =
    patch.location !== undefined
      ? patch.location?.trim() || null
      : existing?.location !== undefined
        ? (existing.location ?? null)
        : typeof metadata.location === "string"
          ? metadata.location.trim() || null
          : null;

  const now = new Date().toISOString();
  const row = {
    id: user.id,
    display_name: displayName.trim(),
    email: email.trim(),
    initials: initialsFor(displayName),
    unit_preference: unitPreference,
    location,
    updated_at: now,
  };

  const { data: profile, error: saveError } = await supabase
    .from("profiles")
    .upsert(row, { onConflict: "id" })
    .select()
    .single();

  if (saveError) {
    return json({ error: `Could not save profile: ${saveError.message}` }, 500);
  }

  // Auth metadata mirrors the live profile as a fallback for pages that read
  // the session before the table row exists.
  const { error: metadataError } = await supabase.auth.updateUser({
    data: {
      display_name: row.display_name,
      location: row.location,
      unit_preference: row.unit_preference,
    },
  });

  if (metadataError) {
    return json(
      {
        error: `Profile saved, but account metadata could not be updated: ${metadataError.message}`,
        profile,
      },
      500
    );
  }

  return json({ profile }, 200);
}
