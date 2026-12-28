import "server-only";

export const AI_DEFAULTS = {
  model: "gpt-4o-mini",
  googleModel: "gemini-3.5-flash-lite",
  timeoutMs: 20_000,
  maxRetries: 2,
  retryBaseDelayMs: 250,
} as const;

export const AI_LIMITS = {
  timeoutMs: { min: 1_000, max: 120_000 },
  maxRetries: { min: 0, max: 5 },
  retryBaseDelayMs: { min: 0, max: 5_000 },
} as const;

export type AIProviderName = "mock" | "openai" | "google";

export interface ResolvedAIConfig {
  provider: AIProviderName;
  model: string;
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
}

function parseBoundedInteger(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  // Only accept plain integers; exponent/float/blank values fall back safely.
  if (!/^-?\d+$/.test(trimmed)) return fallback;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function normalizeIntegerOption(
  value: number | undefined,
  fallback: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

/**
 * Resolve server-only AI provider settings. Unknown providers, missing keys,
 * and invalid numeric settings fall back to deterministic mock/default values
 * instead of breaking the caller. API keys are never logged or returned for
 * the mock provider.
 */
export function resolveAIConfig(
  env: Record<string, string | undefined> = process.env
): ResolvedAIConfig {
  const requestedProvider = (env.AI_PROVIDER ?? "").trim().toLowerCase();
  const openAIKey =
    (env.AI_API_KEY ?? "").trim() || (env.OPENAI_API_KEY ?? "").trim();
  const googleKey =
    (env.GOOGLE_AI_STUDIO_KEY ?? "").trim() || (env.GEMINI_API_KEY ?? "").trim();
  const wantsGoogle =
    requestedProvider === "google" || requestedProvider === "gemini";

  let provider: AIProviderName = "mock";
  let apiKey: string | undefined;
  if (requestedProvider === "openai" && openAIKey.length > 0) {
    provider = "openai";
    apiKey = openAIKey;
  } else if (wantsGoogle && googleKey.length > 0) {
    provider = "google";
    apiKey = googleKey;
  }

  const fallbackModel =
    provider === "google" ? AI_DEFAULTS.googleModel : AI_DEFAULTS.model;

  return {
    provider,
    model: env.AI_MODEL?.trim() || fallbackModel,
    ...(apiKey ? { apiKey } : {}),
    timeoutMs: parseBoundedInteger(
      env.AI_TIMEOUT_MS,
      AI_DEFAULTS.timeoutMs,
      AI_LIMITS.timeoutMs.min,
      AI_LIMITS.timeoutMs.max
    ),
    maxRetries: parseBoundedInteger(
      env.AI_MAX_RETRIES,
      AI_DEFAULTS.maxRetries,
      AI_LIMITS.maxRetries.min,
      AI_LIMITS.maxRetries.max
    ),
    retryBaseDelayMs: parseBoundedInteger(
      env.AI_RETRY_BASE_DELAY_MS,
      AI_DEFAULTS.retryBaseDelayMs,
      AI_LIMITS.retryBaseDelayMs.min,
      AI_LIMITS.retryBaseDelayMs.max
    ),
  };
}
