import { z } from "zod";
import { isAllowedHttpUrl } from "./url";

const inspirationUrlSchema = z
  .string()
  .trim()
  .min(1, "Enter a link to save.")
  .max(2048, "That link is too long.")
  .refine(isAllowedHttpUrl, {
    message: "Enter a valid http:// or https:// URL.",
  });

export const createInspirationSchema = z
  .object({
    sourceUrl: inspirationUrlSchema,
    title: z.string().trim().max(200).optional(),
    notes: z.string().trim().max(1000).optional(),
    imageUrl: z
      .string()
      .trim()
      .max(2048)
      .optional()
      .refine((value) => value === undefined || value === "" || isAllowedHttpUrl(value), {
        message: "Image URL must be a valid http:// or https:// URL.",
      }),
    imageAlt: z.string().trim().max(300).optional(),
  })
  .strict();

export type CreateInspirationInput = z.infer<typeof createInspirationSchema>;
