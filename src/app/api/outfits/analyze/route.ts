import "server-only";

import { createClient } from "@/lib/supabase/server";
import { analyzePromptInputSchema } from "@/features/outfits/validation";
import { getAIProvider } from "@/lib/ai/provider";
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

/**
 * Suggests editable outfit constraints for a natural-language request.
 * AI output is advisory only and never persisted from this route.
 */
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
  const parsed = analyzePromptInputSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  const provider = getAIProvider();

  try {
    const requestSuggestion = await provider.interpretStylingRequest({
      prompt: parsed.data.prompt,
      availableItemIds: parsed.data.itemIds,
    });
    return json(
      {
        request: requestSuggestion,
        provider: provider.name,
        requiresReview: true,
      },
      200
    );
  } catch (error) {
    const failure = toAIProviderFailure(error);
    const status =
      failure.state === "malformed"
        ? 422
        : failure.state === "timed_out"
          ? 504
          : 502;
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
