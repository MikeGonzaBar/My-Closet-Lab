import { createInspirationSchema } from "@/features/inspiration/validation";
import { mapSavedInspirationRow } from "@/features/inspiration/mappers";
import { parseAllowedHttpUrl } from "@/features/inspiration/url";
import { createUuid } from "@/lib/id";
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

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const { data, error } = await supabase
    .from("saved_inspiration")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return json({ error: error.message }, 500);

  const rows = (data ?? []) as Record<string, unknown>[];
  return json(
    { items: rows.map((row) => mapSavedInspirationRow(row)) },
    200
  );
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

  const parsed = createInspirationSchema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.flatten() }, 422);

  const input = parsed.data;
  const url = parseAllowedHttpUrl(input.sourceUrl);
  if (!url) return json({ error: "Enter a valid http:// or https:// URL." }, 422);

  const normalizedUrl = url.toString();
  const hostname = url.hostname;
  if (hostname.length > 120 || normalizedUrl.length > 2048) {
    return json({ error: "That link is too long." }, 422);
  }
  const title = input.title && input.title.length > 0 ? input.title : hostname;
  const notes =
    input.notes && input.notes.length > 0 ? input.notes : null;
  const imageUrl = input.imageUrl ?? "";
  const imageAlt =
    input.imageAlt && input.imageAlt.length > 0
      ? input.imageAlt
      : imageUrl
        ? `Saved inspiration from ${hostname}`
        : "";

  const row = {
    id: createUuid(),
    user_id: user.id,
    title,
    source_name: hostname,
    source_url: normalizedUrl,
    image_url: imageUrl,
    image_alt: imageAlt,
    notes,
    matched_item_ids: [],
    is_preview: false,
    created_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("saved_inspiration")
    .insert(row)
    .select()
    .single();
  if (error) return json({ error: error.message }, 500);

  return json(
    { item: mapSavedInspirationRow(data as Record<string, unknown>) },
    201
  );
}
