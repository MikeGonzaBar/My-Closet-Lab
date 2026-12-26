import "server-only";

import { createClient } from "@/lib/supabase/server";
import { analyzePromptInputSchema } from "@/features/outfits/validation";
import { parseOutfitRequest } from "@/features/outfits/request-constraints";
import { getMockDatabaseSnapshot } from "@/data/mock-store";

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
  const parsed = analyzePromptInputSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  const db = getMockDatabaseSnapshot();
  const extracted = parseOutfitRequest(parsed.data.prompt, db.wardrobeItems ?? []);

  return json({ request: extracted }, 200);
}