import { z } from "zod";
import { updateBodyMeasurementSchema } from "@/features/profile/validation";
import { createClient } from "@/lib/supabase/server";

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

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Not found" }, 404);
  }

  const { data, error } = await supabase
    .from("body_measurements")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return json({ error: error.message }, 500);
  }
  if (!data) {
    return json({ error: "Not found" }, 404);
  }

  return json({ measurement: data }, 200);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Not found" }, 404);
  }

  const body = await readJsonBody(request);
  if (body === null) {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = updateBodyMeasurementSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }
  const input = parsed.data;

  const columns: Record<string, unknown> = {};
  if (input.recordedAt !== undefined) {
    columns.recorded_at = new Date(input.recordedAt).toISOString();
  }
  if (input.unit !== undefined) columns.unit = input.unit;
  if (input.heightCm !== undefined) columns.height_cm = input.heightCm;
  if (input.weightKg !== undefined) columns.weight_kg = input.weightKg;
  if (input.chestCm !== undefined) columns.chest_cm = input.chestCm;
  if (input.waistCm !== undefined) columns.waist_cm = input.waistCm;
  if (input.hipCm !== undefined) columns.hip_cm = input.hipCm;
  if (input.inseamCm !== undefined) columns.inseam_cm = input.inseamCm;
  if (input.shoulderCm !== undefined) columns.shoulder_cm = input.shoulderCm;
  if (input.notes !== undefined) columns.notes = input.notes?.trim() || null;

  const { data, error } = await supabase
    .from("body_measurements")
    .update(columns)
    .eq("id", id)
    .eq("user_id", user.id)
    .select()
    .maybeSingle();

  if (error) {
    return json(
      { error: `Could not update body measurement: ${error.message}` },
      500
    );
  }

  if (!data) {
    return json({ error: "Not found" }, 404);
  }

  return json({ measurement: data }, 200);
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Not found" }, 404);
  }

  const { data, error } = await supabase
    .from("body_measurements")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");

  if (error) {
    return json(
      { error: `Could not delete body measurement: ${error.message}` },
      500
    );
  }

  if (!data || data.length === 0) {
    return json({ error: "Not found" }, 404);
  }

  return json({ success: true, deletedId: id }, 200);
}
