import { z } from "zod";

/** Upserts the garment measurement record; `null` removes it. */
export const garmentMeasurementInputSchema = z.object({
  /** Chest in cm. */
  chest: z.number().int().positive().optional(),
  /** Waist in cm. */
  waist: z.number().int().positive().optional(),
  /** Length in cm. */
  length: z.number().int().positive().optional(),
  /** Inseam in cm. */
  inseam: z.number().int().positive().optional(),
  /** Sleeve length in cm. */
  sleeve: z.number().int().positive().optional(),
  /** Shoulder width in cm. */
  shoulder: z.number().int().positive().optional(),
  /** Notes about the measurement. */
  notes: z.string().trim().max(500).optional(),
});

/** Fields that control categorization and display of a wardrobe item. */
const wardrobeItemFieldsSchema = z.object({
  /** Free-form display name of the item. */
  name: z.string().trim().max(200).optional(),
  /** Controllled vocabulary. */
  category: z.enum(["tops", "bottoms", "outerwear", "footwear", "one-piece", "accessories", "base-layers"] as const).optional(),
  /** Optional subcategory (e.g. "Henley", "Cardigan"). */
  subcategory: z.string().trim().max(100).optional(),
  /** Color of the item. */
  color: z.string().trim().max(100).optional(),
  /** Brand of the item. */
  brand: z.string().trim().max(200).optional(),
  /** Numeric size. */
  size: z.string().trim().max(50).optional(),
  /** Fabric composition. */
  fabric: z.string().trim().max(500).optional(),
  /** Fit description. */
  fit: z.string().trim().max(100).optional(),
  /** Season(s) the item is worn. */
  seasons: z.array(z.enum(["spring", "summer", "fall", "winter"] as const)).optional(),
  /** Free-form style tags, comma-separated. */
  styleTags: z.string().trim().max(500).optional(),
  /** Formality level. */
  formality: z.enum(["casual", "smart-casual", "business-casual", "formal"] as const).optional(),
  /** Item status. */
  status: z.enum(["available", "laundry", "repair", "packed", "archived"] as const).optional(),
  /** Optional garment measurement record. */
  garmentMeasurement: garmentMeasurementInputSchema.nullable().optional(),
});

/** Optional client-generated UUID so uploads and the create share an id. */
export const createWardrobeItemSchema = wardrobeItemFieldsSchema
  .extend({
    /** Optional client-generated UUID so uploads and the create share an id. */
    id: z.string().uuid().optional(),
  })
  .extend({
    /** Relations to other records. */
    relations: z.object({
      /** Item images. */
      itemImages: z.array(
        z.object({
          /** Private Storage object path inside the `closet-images` bucket. */
          storagePath: z.string().trim().min(1).max(400).optional(),
          /** Private Storage path of the 480px WebP thumbnail. */
          thumbnailPath: z.string().trim().min(1).max(400).optional(),
          /** Legacy/public sample URL used by local prototype rows. */
          url: z.string().trim().max(6_000_000).optional(),
          /** Alt text for the image. */
          alt: z.string().trim().max(300).optional(),
          /** Width in pixels. */
          width: z.number().int().positive().max(20_000).nullable().optional(),
          /** Height in pixels. */
          height: z.number().int().positive().max(20_000).nullable().optional(),
          /** Thumbnail width in pixels. */
          thumbnailWidth: z
            .number()
            .int()
            .positive()
            .max(20_000)
            .nullable()
            .optional(),
          /** Thumbnail height in pixels. */
          thumbnailHeight: z
            .number()
            .int()
            .positive()
            .max(20_000)
            .nullable()
            .optional(),
        })
      ),
      /** Garment measurements. */
      garmentMeasurements: z.array(garmentMeasurementInputSchema).optional(),
    }),
  })
  .strict();

/** Partial update schema for wardrobe items. */
export const updateWardrobeItemSchema = wardrobeItemFieldsSchema
  .partial()
  .extend({
    /** Relations to other records (partial update). */
    relations: z.object({
      itemImages: z
        .array(
          z.object({
            storagePath: z.string().trim().min(1).max(400).optional(),
            thumbnailPath: z.string().trim().min(1).max(400).optional(),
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
        )
        .optional(),
      garmentMeasurements: z.array(garmentMeasurementInputSchema).optional(),
    }),
  })
  .strict();

/** Query parameters for listing closet items. */
export const listClosetQuerySchema = z.object({
  category: z.enum(["tops", "bottoms", "outerwear", "footwear", "one-piece", "accessories", "base-layers"] as const).optional(),
  availability: z.enum(["all", "available", "laundry", "repair", "packed", "archived"] as const).optional(),
  sort: z.enum(["recent", "most-worn", "least-worn"] as const).optional(),
  query: z.string().max(120).optional(),
});

/** At least one field required for garment analysis. */
export const analyzeGarmentInputSchema = z
  .object({
    garmentImageUrl: z.string().trim().url().max(2000).optional(),
    tagImageUrl: z.string().trim().url().max(2000).optional(),
    textContext: z.string().trim().min(1).max(1000).optional(),
  })
  .refine((data) => data.garmentImageUrl || data.textContext, {
    message: "Provide a garment photo or a description for analysis.",
  });

/** Types exported for consumers. */
export type ClosetImageInput = z.infer<typeof closetImageInputSchema>;
export type GarmentMeasurementInput = z.infer<
  typeof garmentMeasurementInputSchema
>;
export type CreateWardrobeItemInput = z.infer<typeof createWardrobeItemSchema>;
export type UpdateWardrobeItemInput = z.infer<typeof updateWardrobeItemSchema>;
export type ListClosetQueryInput = z.infer<typeof listClosetQuerySchema>;
export type AnalyzeGarmentInput = z.infer<typeof analyzeGarmentInputSchema>;
