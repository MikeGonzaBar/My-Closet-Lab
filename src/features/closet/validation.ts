import { z } from "zod";
import {
  FORMALITIES,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  SEASONS,
  UNITS,
} from "@/types/domain";

const optionalText = (max: number) => z.string().trim().max(max).optional();

export const closetImageInputSchema = z
  .object({
    /** Private Storage object path inside the `closet-images` bucket. */
    storagePath: z.string().trim().min(1).max(400).optional(),
    /** Private Storage path of the 480px WebP thumbnail. */
    thumbnailPath: z.string().trim().min(1).max(400).optional(),
    /** Legacy/public sample URL used by local prototype rows. */
    url: z.string().trim().max(6_000_000).optional(),
    alt: z.string().trim().max(300).optional(),
    width: z.number().int().positive().max(20_000).nullable().optional(),
    height: z.number().int().positive().max(20_000).nullable().optional(),
    thumbnailWidth: z
      .number()
      .int()
      .positive()
      .max(20_000)
      .nullable()
      .optional(),
    thumbnailHeight: z
      .number()
      .int()
      .positive()
      .max(20_000)
      .nullable()
      .optional(),
  })
  .refine((value) => Boolean(value.storagePath || value.url), {
    message: "A storage path or image URL is required",
  })
  .refine((value) => !value.thumbnailPath || Boolean(value.storagePath), {
    message: "A thumbnail path requires a storage path",
    path: ["thumbnailPath"],
  });

export const garmentMeasurementInputSchema = z.object({
  unit: z.enum(UNITS),
  chest: z.number().positive().max(1_000).nullable().optional(),
  waist: z.number().positive().max(1_000).nullable().optional(),
  length: z.number().positive().max(1_000).nullable().optional(),
  inseam: z.number().positive().max(1_000).nullable().optional(),
  sleeve: z.number().positive().max(1_000).nullable().optional(),
  shoulder: z.number().positive().max(1_000).nullable().optional(),
  notes: z.string().trim().max(1_000).nullable().optional(),
});

const wardrobeItemFieldsSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  category: z.enum(ITEM_CATEGORIES),
  subcategory: optionalText(80),
  color: optionalText(60),
  brand: optionalText(80),
  size: optionalText(40),
  fit: optionalText(60),
  fabric: optionalText(160),
  seasons: z.array(z.enum(SEASONS)).max(SEASONS.length).optional(),
  styleTags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  formality: z.enum(FORMALITIES).optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  imageUrl: z.string().trim().max(6_000_000).optional(),
  imageAlt: z.string().trim().max(300).optional(),
  favorite: z.boolean().optional(),
});

const wardrobeItemRelationsSchema = z.object({
  /** Upserts the piece's primary photo metadata and mirrors it onto the item. */
  primaryImage: closetImageInputSchema.optional(),
  /** Upserts the optional tag/care-label photo; `null` removes it. */
  tagImage: closetImageInputSchema.nullable().optional(),
  /** Upserts the garment measurement record; `null` removes it. */
  garmentMeasurement: garmentMeasurementInputSchema.nullable().optional(),
});

export const createWardrobeItemSchema = wardrobeItemFieldsSchema
  .extend({
    /** Optional client-generated UUID so uploads and the create share an id. */
    id: z.string().uuid().optional(),
  })
  .extend(wardrobeItemRelationsSchema.shape)
  .strict();

export const updateWardrobeItemSchema = wardrobeItemFieldsSchema
  .partial()
  .extend(wardrobeItemRelationsSchema.shape)
  .strict();

export const listClosetQuerySchema = z.object({
  category: z.enum(ITEM_CATEGORIES).optional(),
  availability: z.enum(["all", ...ITEM_STATUSES]).optional(),
  sort: z.enum(["recent", "most-worn", "least-worn"]).optional(),
  query: z.string().max(120).optional(),
});

/** Payload for `POST /api/closet/analyze`; at least one field is required. */
export const analyzeGarmentInputSchema = z
  .object({
    garmentImageUrl: z.string().trim().max(2_000).optional(),
    garmentImageData: z.string().trim().max(2_000_000).optional(),
    tagImageUrl: z.string().trim().max(2_000).optional(),
    tagImageData: z.string().trim().max(2_000_000).optional(),
    textContext: z.string().trim().min(1).max(1_000).optional(),
  })
  .refine(
    (value) =>
      (value.garmentImageUrl ? 1 : 0) +
        (value.garmentImageData ? 1 : 0) +
        (value.textContext ? 1 : 0) >=
      1,
    {
      message: "Provide a garment photo URL, base64 data, or a description for analysis.",
    }
  )
  .refine(
    (value) =>
      (value.tagImageUrl ? 1 : 0) + (value.tagImageData ? 1 : 0) <= 1,
    {
      message: "Provide only one of tagImageUrl or tagImageData.",
    }
  );

export type ClosetImageInput = z.infer<typeof closetImageInputSchema>;
export type GarmentMeasurementInput = z.infer<
  typeof garmentMeasurementInputSchema
>;
export type CreateWardrobeItemInput = z.infer<typeof createWardrobeItemSchema>;
export type UpdateWardrobeItemInput = z.infer<typeof updateWardrobeItemSchema>;
export type AnalyzeGarmentInput = z.infer<typeof analyzeGarmentInputSchema>;
