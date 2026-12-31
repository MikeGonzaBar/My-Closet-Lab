import { z } from "zod";

export const AI_TEXT_LIMITS = {
  field: 120,
  detail: 500,
  listItem: 80,
  idItem: 100,
  summary: 1_000,
  styles: 20,
  colors: 20,
  excludeTerms: 20,
  featureItemIds: 50,
} as const;

const shortField = z.string().min(1).max(AI_TEXT_LIMITS.field);
const detailField = z.string().min(1).max(AI_TEXT_LIMITS.detail);
const listItem = z.string().min(1).max(AI_TEXT_LIMITS.listItem);
const idItem = z.string().min(1).max(AI_TEXT_LIMITS.idItem);

const fieldSourceSchema = z.enum([
  "garmentPhoto",
  "careLabel",
  "conflict",
  "unknown",
]);

export const garmentAnalysisSuggestionSchema = z.object({
  name: shortField.optional(),
  category: shortField.optional(),
  subcategory: shortField.optional(),
  color: shortField.optional(),
  brand: shortField.optional(),
  size: shortField.optional(),
  fabric: shortField.optional(),
  care: detailField.optional(),
  styleCode: shortField.optional(),
  confidence: z.number().min(0).max(1).optional(),
  requiresReview: z.literal(true),
  sources: z.record(z.string(), fieldSourceSchema).optional(),
  confidences: z.record(z.string(), z.number().min(0).max(1)).optional(),
  conflicts: z
    .array(
      z.object({
        field: shortField,
        values: z.array(shortField).min(2),
        sources: z.array(fieldSourceSchema).min(2),
        preferredSource: fieldSourceSchema,
        requiresReview: z.boolean(),
      })
    )
    .optional(),
});

export const stylingRequestInterpretationSchema = z.object({
  occasion: shortField.optional(),
  dressCode: shortField.optional(),
  weatherContext: detailField.optional(),
  styles: z.array(listItem).max(AI_TEXT_LIMITS.styles),
  colors: z.array(listItem).max(AI_TEXT_LIMITS.colors),
  excludeTerms: z.array(listItem).max(AI_TEXT_LIMITS.excludeTerms),
  featureItemIds: z.array(idItem).max(AI_TEXT_LIMITS.featureItemIds),
  requiresReview: z.literal(true),
});

export const outfitExplanationSchema = z.object({
  summary: z.string().min(1).max(AI_TEXT_LIMITS.summary),
  requiresReview: z.literal(true),
});
