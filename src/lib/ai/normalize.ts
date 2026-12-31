import { AIProviderError } from "./errors";
import {
  AI_TEXT_LIMITS,
  garmentAnalysisSuggestionSchema,
  outfitExplanationSchema,
  stylingRequestInterpretationSchema,
} from "./schemas";
import type {
  FieldSource,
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

function cleanConfidence(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.min(1, Math.max(0, value));
}

function cleanFieldSource(value: unknown): FieldSource | undefined {
  if (
    typeof value === "string" &&
    (value === "garmentPhoto" ||
      value === "careLabel" ||
      value === "conflict" ||
      value === "unknown")
  ) {
    return value;
  }
  return undefined;
}

function cleanSourceMap(
  value: unknown
): Record<string, FieldSource> | undefined {
  if (!isRecord(value)) return undefined;
  const result: Record<string, FieldSource> = {};
  for (const [key, rawSource] of Object.entries(value)) {
    const source = cleanFieldSource(rawSource);
    if (source) result[key] = source;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function cleanConfidenceMap(
  value: unknown
): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  const result: Record<string, number> = {};
  for (const [key, rawConf] of Object.entries(value)) {
    const confidence = cleanConfidence(rawConf);
    if (confidence !== undefined) result[key] = confidence;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

function cleanConflicts(value: unknown): GarmentAnalysisSuggestion["conflicts"] {
  if (!Array.isArray(value)) return undefined;
  const conflicts: GarmentAnalysisSuggestion["conflicts"] = [];
  for (const item of value) {
    if (!isRecord(item)) continue;
    const field = cleanText(item.field, AI_TEXT_LIMITS.field);
    if (!field) continue;
    const values = cleanStringList(item.values, AI_TEXT_LIMITS.field, 10);
    if (values.length < 2) continue;
    const sources: FieldSource[] = [];
    const sourceItems = (item.sources ?? []) as FieldSource[];
    for (const rawSource of sourceItems) {
      const source = cleanFieldSource(rawSource);
      if (source) sources.push(source);
    }
    if (sources.length < 2) continue;
    const preferredSource = cleanFieldSource(item.preferredSource);
    if (!preferredSource) continue;
    const requiresReview =
      typeof item.requiresReview === "boolean" ? item.requiresReview : true;
    conflicts.push({ field, values, sources, preferredSource, requiresReview });
    if (conflicts.length >= 10) break;
  }
  return conflicts.length > 0 ? conflicts : undefined;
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
 *
 * Source attribution and per-field confidence are preserved when present.
 * Missing or unreadable fields do not receive inflated confidence.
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

  const overall = cleanConfidence(raw.confidence);
  if (overall !== undefined) suggestion.confidence = overall;

  const sources = cleanSourceMap(raw.sources);
  if (sources) suggestion.sources = sources;

  const confidences = cleanConfidenceMap(raw.confidences);
  if (confidences) suggestion.confidences = confidences;

  const conflicts = cleanConflicts(raw.conflicts);
  if (conflicts) suggestion.conflicts = conflicts;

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
