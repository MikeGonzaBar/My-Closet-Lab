import "server-only";

import { createClient } from "@/lib/supabase/server";
import { getAIProvider } from "@/lib/ai/provider";
import { toAIProviderFailure } from "@/lib/ai/failures";
import { z } from "zod";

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

const interpretRequestSchema = z.object({
  prompt: z.string().max(1_000),
  availableItemIds: z
    .array(z.string().min(1).max(100))
    .max(50)
    .optional()
    .default([]),
});

export async function POST(request: Request): Promise<Response> {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const body = await readJsonBody(request);
  const parsed = interpretRequestSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  const provider = getAIProvider();
  let interpretation: unknown;
  try {
    interpretation = await provider.interpretStylingRequest({
      prompt: parsed.data.prompt,
      availableItemIds: parsed.data.availableItemIds,
    });
  } catch (error) {
    const failure = toAIProviderFailure(error);
    const status =
      failure.state === "malformed" ? 422 : failure.state === "timed_out" ? 503 : 502;
    return json(
      {
        error: failure.message,
        aiFailure: { state: failure.state, retryable: failure.retryable },
        provider: provider.name,
      },
      status
    );
  }

  return json(
    {
      interpretation,
      provider: provider.name,
      requiresReview: true,
    },
    200
  );
}
