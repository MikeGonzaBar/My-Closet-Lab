import { z } from "zod";

/** Payload for /api/outfits/analyze */
export const analyzePromptInputSchema = z.object({
  prompt: z.string().trim().min(1).max(5000),
  /** Optional whitelist of item IDs the request should consider (e.g. for "must-have" pieces). */
  itemIds: z.array(z.string().trim().min(1).max(100)).max(200).optional(),
});

export type AnalyzePromptInput = z.infer<typeof analyzePromptInputSchema>;