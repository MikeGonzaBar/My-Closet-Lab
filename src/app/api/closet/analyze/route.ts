import "server-only";

import { createClient } from "@/lib/supabase/server";
import { analyzeGarmentInputSchema } from "@/features/closet/validation";
import { getAIProvider } from "@/lib/ai/provider";
import { normalizeGarmentAnalysis } from "@/lib/ai/normalize";
import { toAIProviderFailure } from "@/lib/ai/failures";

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
  const parsed = analyzeGarmentInputSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  const provider = getAIProvider();

  try {
    const rawResult = await provider.analyzeGarment(parsed.data);
    const normalized = normalizeGarmentAnalysis(rawResult);
    return json({ suggestion: normalized, provider: provider.name }, 200);
  } catch (err) {
    const failure = toAIProviderFailure(err);
    const status = failure.state === "timed_out" ? 504 : 502;
    return json(
      {
        error: failure.message,
        aiFailure: {
          state: failure.state,
          retryable: failure.retryable,
        },
        provider: provider.name,
      },
      status
    );
  }
}
