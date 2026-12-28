import { z } from "zod";
import { ITEM_CATEGORIES } from "@/types/domain";

/** Payload for /api/outfits/analyze */
export const analyzePromptInputSchema = z.object({
  prompt: z.string().trim().min(1).max(5000),
  /** Optional whitelist of item IDs the request should consider (e.g. for "must-have" pieces). */
  itemIds: z.array(z.string().trim().min(1).max(100)).max(200).optional(),
});

export type AnalyzePromptInput = z.infer<typeof analyzePromptInputSchema>;

/* -------------------------------------------------------------------------- */
/* /api/outfits request/response validation                                   */
/* -------------------------------------------------------------------------- */

export const outfitConstraintsSchema = z
  .object({
    occasion: z.string().trim().max(200).optional(),
    dressCode: z.string().trim().max(200).optional(),
    weatherContext: z.string().trim().max(200).optional(),
    excludeTerms: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    excludeCategories: z.array(z.enum(ITEM_CATEGORIES)).max(20).optional(),
    styles: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    colors: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
    featureItemIds: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  })
  .strict();

export const listOutfitsQuerySchema = z
  .object({
    batchId: z.string().uuid().optional(),
    outfitId: z.string().uuid().optional(),
    today: z.union([z.literal("true"), z.literal("false")]).optional(),
    source: z.enum(["daily", "custom"]).optional(),
    saved: z.union([z.literal("true"), z.literal("false")]).optional(),
    worn: z.union([z.literal("true"), z.literal("false")]).optional(),
    history: z.union([z.literal("true"), z.literal("false")]).optional(),
    limit: z.coerce.number().min(1).max(100).optional(),
  })
  .refine(
    (value) =>
      Boolean(value.batchId) ||
      Boolean(value.outfitId) ||
      value.today === "true" ||
      value.source === "daily" ||
      value.history === "true" ||
      value.saved === "true" ||
      value.worn === "true" ||
      value.limit !== undefined,
    { message: "Provide batchId, outfitId, today=true, a history filter, or a limit" }
  );

export type ListOutfitsQuery = z.infer<typeof listOutfitsQuerySchema>;

export const createBatchBodySchema = z
  .object({
    source: z.enum(["daily", "custom"]),
    /** Natural-language prompt for custom batches. */
    prompt: z.string().trim().min(1).max(2000).optional().nullable(),
    /** Structured constraints for custom batches (from the editable request form). */
    constraints: outfitConstraintsSchema.optional().nullable(),
    /** Optional whitelist of item IDs the request should consider. */
    itemIds: z.array(z.string().trim().min(1).max(100)).max(200).optional(),
    /**
     * When true (daily only), always append a rotated batch instead of
     * returning today's existing daily batch.
     */
    regenerate: z.boolean().optional(),
    /** Skips the leading ranked outfits so "another batch" visibly rotates. */
    offset: z.coerce.number().min(0).max(50).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.source === "custom" && !value.prompt?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Custom batches require a prompt",
        path: ["prompt"],
      });
    }
    if (value.source !== "daily" && value.regenerate === true) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Only daily batches can be regenerated",
        path: ["regenerate"],
      });
    }
  });

export type CreateBatchBody = z.infer<typeof createBatchBodySchema>;

export const updateOutfitBodySchema = z
  .object({
    isSaved: z.boolean().optional(),
    wornAt: z.string().datetime().optional().nullable(),
    /** Convenience flag equivalent to setting wornAt to now. */
    markWorn: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.isSaved !== undefined ||
      value.wornAt !== undefined ||
      value.markWorn === true,
    { message: "Provide isSaved, wornAt, or markWorn" }
  );

export type UpdateOutfitBody = z.infer<typeof updateOutfitBodySchema>;

export const replacePieceBodySchema = z.object({
  itemId: z.string().trim().min(1),
});

export type ReplacePieceBody = z.infer<typeof replacePieceBodySchema>;

export const outfitFeedbackBodySchema = z.object({
  type: z.enum(["like", "dislike", "save", "reject", "worn", "replace_request"]),
  note: z.string().trim().max(1000).optional().nullable(),
});

export type OutfitFeedbackBody = z.infer<typeof outfitFeedbackBodySchema>;
