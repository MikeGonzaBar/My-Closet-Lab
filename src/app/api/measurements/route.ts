import { createBodyMeasurementSchema } from "@/features/profile/validation";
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

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const { data, error } = await supabase
    .from("body_measurements")
    .select("*")
    .eq("user_id", user.id)
    .order("recorded_at", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return json({ error: error.message }, 500);
  }

  return json({ measurements: data ?? [] }, 200);
}

export async function POST(request: Request) {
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

  const parsed = createBodyMeasurementSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }
  const input = parsed.data;
  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("body_measurements")
    .insert({
      user_id: user.id,
      recorded_at: input.recordedAt
        ? new Date(input.recordedAt).toISOString()
        : now,
      unit: input.unit,
      height_cm: input.heightCm ?? null,
      weight_kg: input.weightKg ?? null,
      chest_cm: input.chestCm ?? null,
      waist_cm: input.waistCm ?? null,
      hip_cm: input.hipCm ?? null,
      inseam_cm: input.inseamCm ?? null,
      shoulder_cm: input.shoulderCm ?? null,
      notes: input.notes?.trim() || null,
      created_at: now,
    })
    .select()
    .single();

  if (error) {
    return json(
      { error: `Could not save body measurement: ${error.message}` },
      500
    );
  }

  // Auth metadata keeps a recent-measurement fallback in sync; the dated
  // `body_measurements` row above remains the source of truth.
  await supabase.auth.updateUser({
    data: {
      unit_preference: input.unit,
      height_cm: input.heightCm ?? null,
      weight_kg: input.weightKg ?? null,
      chest_cm: input.chestCm ?? null,
      waist_cm: input.waistCm ?? null,
    },
  });

  return json({ measurement: data }, 201);
}
