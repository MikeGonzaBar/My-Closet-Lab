import { AIProviderError } from "./errors";
import {
  AI_TEXT_LIMITS,
  garmentAnalysisSuggestionSchema,
  outfitExplanationSchema,
  stylingRequestInterpretationSchema,
} from "./schemas";
import type {
  GarmentAnalysisSuggestion,
  OutfitExplanation,
  StylingRequestInterpretation,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalidResponse(label: string, cause?: unknown): AIProviderError {
  return new AIProviderError(`The AI provider returned invalid ${label}.`, {
    code: "invalid_response",
    retryable: false,
    cause,
  });
}

/**
 * Trim, collapse whitespace/control characters, and bound length. Returns
 * undefined for non-strings and blank values so optional fields are dropped.
 */
function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value
    .replace(/[\u0000-\u001F\u007F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLength);
}

function cleanStringList(
  value: unknown,
  maxLength: number,
  maxItems: number,
  allowed?: ReadonlySet<string>
): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  for (const item of value) {
    const cleaned = cleanText(item, maxLength);
    if (!cleaned || result.includes(cleaned)) continue;
    if (allowed && !allowed.has(cleaned)) continue;
    result.push(cleaned);
    if (result.length >= maxItems) break;
  }
  return result;
}

function parseNormalized<T>(
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: unknown } },
  value: unknown,
  label: string
): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw invalidResponse(label, parsed.error);
  return parsed.data;
}

/**
 * Keep only known, sanitized garment suggestion fields. Unknown keys are
 * dropped, bad types are omitted, confidence is clamped, and human review is
 * always required regardless of what the provider returned.
 */
export function normalizeGarmentAnalysis(
  raw: unknown
): GarmentAnalysisSuggestion {
  if (!isRecord(raw)) throw invalidResponse("garment analysis");

  const suggestion: GarmentAnalysisSuggestion = { requiresReview: true };
  const shortFields = [
    ["name", AI_TEXT_LIMITS.field],
    ["category", AI_TEXT_LIMITS.field],
    ["subcategory", AI_TEXT_LIMITS.field],
    ["color", AI_TEXT_LIMITS.field],
    ["brand", AI_TEXT_LIMITS.field],
    ["size", AI_TEXT_LIMITS.field],
    ["fabric", AI_TEXT_LIMITS.field],
    ["styleCode", AI_TEXT_LIMITS.field],
    ["care", AI_TEXT_LIMITS.detail],
  ] as const;

  for (const [key, maxLength] of shortFields) {
    const text = cleanText(raw[key], maxLength);
    if (text !== undefined) suggestion[key] = text;
  }

  if (typeof raw.confidence === "number" && Number.isFinite(raw.confidence)) {
    suggestion.confidence = Math.min(1, Math.max(0, raw.confidence));
  }

  return parseNormalized(
    garmentAnalysisSuggestionSchema,
    suggestion,
    "garment analysis"
  );
}

/**
 * Normalize partial or noisy styling-request interpretations. Lists drop
 * non-strings, blanks, duplicates, and over-limit entries; when the caller
 * supplies owned item IDs, featureItemIds is restricted to that allowlist.
 */
export function normalizeStylingRequest(
  raw: unknown,
  allowedItemIds?: readonly string[]
): StylingRequestInterpretation {
  if (!isRecord(raw)) throw invalidResponse("styling request");

  const occasion = cleanText(raw.occasion, AI_TEXT_LIMITS.field);
  const dressCode = cleanText(raw.dressCode, AI_TEXT_LIMITS.field);
  const weatherContext = cleanText(raw.weatherContext, AI_TEXT_LIMITS.detail);
  const allowedIds = allowedItemIds ? new Set(allowedItemIds) : undefined;

  const interpretation: StylingRequestInterpretation = {
    ...(occasion !== undefined ? { occasion } : {}),
    ...(dressCode !== undefined ? { dressCode } : {}),
    ...(weatherContext !== undefined ? { weatherContext } : {}),
    styles: cleanStringList(
      raw.styles,
      AI_TEXT_LIMITS.listItem,
      AI_TEXT_LIMITS.styles
    ),
    colors: cleanStringList(
      raw.colors,
      AI_TEXT_LIMITS.listItem,
      AI_TEXT_LIMITS.colors
    ),
    excludeTerms: cleanStringList(
      raw.excludeTerms,
      AI_TEXT_LIMITS.listItem,
      AI_TEXT_LIMITS.excludeTerms
    ),
    featureItemIds: cleanStringList(
      raw.featureItemIds,
      AI_TEXT_LIMITS.idItem,
      AI_TEXT_LIMITS.featureItemIds,
      allowedIds
    ),
    requiresReview: true,
  };

  return parseNormalized(
    stylingRequestInterpretationSchema,
    interpretation,
    "styling request"
  );
}

/**
 * Explanations are only usable with a non-empty summary. Missing/blank text or
 * non-object payloads surface a malformed-response failure instead of an empty
 * explanation. Valid partial text is trimmed/bounded and always requires review.
 */
export function normalizeOutfitExplanation(raw: unknown): OutfitExplanation {
  if (!isRecord(raw)) throw invalidResponse("outfit explanation");
  const summary = cleanText(raw.summary, AI_TEXT_LIMITS.summary);
  if (!summary) throw invalidResponse("outfit explanation");

  return parseNormalized(
    outfitExplanationSchema,
    { summary, requiresReview: true },
    "outfit explanation"
  );
}
