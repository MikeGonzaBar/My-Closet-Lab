import { z } from "zod";

export const garmentAnalysisSuggestionSchema = z.object({
  name: z.string().optional(),
  category: z.string().optional(),
  subcategory: z.string().optional(),
  color: z.string().optional(),
  brand: z.string().optional(),
  size: z.string().optional(),
  fabric: z.string().optional(),
  care: z.string().optional(),
  styleCode: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  requiresReview: z.boolean(),
});

export const stylingRequestInterpretationSchema = z.object({
  occasion: z.string().optional(),
  dressCode: z.string().optional(),
  weatherContext: z.string().optional(),
  styles: z.array(z.string()),
  colors: z.array(z.string()),
  excludeTerms: z.array(z.string()),
  featureItemIds: z.array(z.string()),
  requiresReview: z.boolean(),
});

export const outfitExplanationSchema = z.object({
  summary: z.string(),
  requiresReview: z.boolean(),
});
