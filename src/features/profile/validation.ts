import { z } from "zod";
import { UNITS } from "@/types/domain";

const requiredText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} is too long`);

const emailSchema = z
  .string()
  .trim()
  .min(3, "Enter a valid email address")
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address");

const preferenceList = z
  .array(z.string().trim().min(1, "Options cannot be blank").max(40))
  .max(30);

const positiveMeasurement = z
  .number()
  .finite()
  .positive("Measurements must be greater than zero.")
  .max(1_000)
  .nullable()
  .optional();

const recordedAtSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Enter a valid date and time.",
  });

const measurementFields = {
  recordedAt: recordedAtSchema.optional(),
  unit: z.enum(UNITS).optional(),
  heightCm: positiveMeasurement,
  weightKg: positiveMeasurement,
  chestCm: positiveMeasurement,
  waistCm: positiveMeasurement,
  hipCm: positiveMeasurement,
  inseamCm: positiveMeasurement,
  shoulderCm: positiveMeasurement,
  notes: z.string().trim().max(1_000).nullable().optional(),
};

export const updateProfileSchema = z
  .object({
    displayName: requiredText("Display name", 120).optional(),
    email: emailSchema.optional(),
    location: z.string().trim().max(120).nullable().optional(),
    unitPreference: z.enum(UNITS).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "No profile fields were provided.",
  });

export const updatePreferencesSchema = z
  .object({
    preferredStyles: preferenceList.optional(),
    avoidStyles: preferenceList.optional(),
    preferredFit: requiredText("Preferred fit", 40).optional(),
    preferredColors: preferenceList.optional(),
    avoidedColors: preferenceList.optional(),
    layering: z.enum(["minimal", "balanced", "layered"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "No preference fields were provided.",
  });

export const createBodyMeasurementSchema = z
  .object({
    ...measurementFields,
    unit: z.enum(UNITS),
  })
  .strict()
  .refine(
    (value) =>
      [
        value.heightCm,
        value.weightKg,
        value.chestCm,
        value.waistCm,
        value.hipCm,
        value.inseamCm,
        value.shoulderCm,
      ].some((entry) => typeof entry === "number"),
    { message: "Enter at least one measurement." }
  );

export const updateBodyMeasurementSchema = z
  .object(measurementFields)
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "No measurement fields were provided.",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
export type CreateBodyMeasurementInput = z.infer<
  typeof createBodyMeasurementSchema
>;
export type UpdateBodyMeasurementInput = z.infer<
  typeof updateBodyMeasurementSchema
>;
