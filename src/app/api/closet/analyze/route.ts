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

/** Resolve an image URL or data string to a base64 data URL. */
async function resolveImageDataUrl(
  imageUrl: string | undefined
): Promise<string | undefined> {
  if (!imageUrl) return undefined;
  // If already a data URL, validate and return
  if (imageUrl.startsWith("data:")) {
    const comma = imageUrl.indexOf(",");
    if (comma === -1) return undefined;
    const base64 = imageUrl.slice(comma + 1);
    // Limit ~1.5MB in base64 chars
    if (base64.length > 2_000_000) return undefined;
    return imageUrl;
  }
  try {
    const url = new URL(imageUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return undefined;
    }
    // Use fetch to retrieve the image and convert to base64
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(imageUrl, {
        signal: controller.signal,
        headers: { Accept: "image/*" },
      });
      clearTimeout(timeout);
      if (!response.ok || !response.body) return undefined;
      const arrayBuffer = await response.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString("base64");
      const contentType =
        response.headers.get("content-type") ?? "image/jpeg";
      return `data:${contentType};base64,${base64}`;
    } catch (err) {
      clearTimeout(timeout);
      return undefined;
    }
  } catch {
    return undefined;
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

  // Prefer explicit base64 data URLs from the client; fall back to fetching
  // http(s) URLs (e.g. existing signed storage URLs).
  const garmentImageData =
    (await resolveImageDataUrl(parsed.data.garmentImageData)) ??
    (await resolveImageDataUrl(parsed.data.garmentImageUrl));
  const tagImageData =
    (await resolveImageDataUrl(parsed.data.tagImageData)) ??
    (await resolveImageDataUrl(parsed.data.tagImageUrl));

  // Build input for the provider with data URLs instead of raw URLs
  const providerInput = {
    ...parsed.data,
    garmentImageData,
    tagImageData,
    // Remove the URL fields since we now have data URLs
    garmentImageUrl: undefined,
    tagImageUrl: undefined,
  };

  try {
    const rawResult = await provider.analyzeGarment(providerInput);
    const normalized = normalizeGarmentAnalysis(rawResult);

    console.info("[AI GARMENT DETECTION]", {
      timestamp: new Date().toISOString(),
      provider: provider.name,
      input: {
        hasGarmentImage: Boolean(garmentImageData),
        hasTagImage: Boolean(tagImageData),
        hasTextContext: Boolean(parsed.data.textContext),
      },
      detection: normalized,
    });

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
