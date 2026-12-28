import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const uuidSchema = z.string().uuid();

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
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
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    return json({ error: "Inspiration not found" }, 404);
  }

  const { data, error } = await supabase
    .from("saved_inspiration")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id");
  if (error) return json({ error: error.message }, 500);
  if (!data || data.length === 0) {
    return json({ error: "Inspiration not found" }, 404);
  }

  return json({ success: true }, 200);
}
