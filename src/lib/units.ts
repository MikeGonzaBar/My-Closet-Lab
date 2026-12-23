import type { Unit } from "@/types/domain";

/**
 * Unit conversion helpers.
 *
 * Canonical body measurements are stored in centimetres / kilograms; garment
 * measurements keep the unit the user entered them in. These helpers convert
 * for display and for form inputs.
 */

export const CM_PER_INCH = 2.54;
export const KG_PER_POUND = 0.45359237;

export function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function cmToIn(cm: number, decimals = 1): number {
  return roundTo(cm / CM_PER_INCH, decimals);
}

export function inToCm(inches: number, decimals = 1): number {
  return roundTo(inches * CM_PER_INCH, decimals);
}

export function kgToLb(kg: number, decimals = 1): number {
  return roundTo(kg / KG_PER_POUND, decimals);
}

export function lbToKg(pounds: number, decimals = 1): number {
  return roundTo(pounds * KG_PER_POUND, decimals);
}

/** Convert a length stored in `from` into `to` (used by the live unit toggle). */
export function convertLength(
  value: number,
  from: Unit,
  to: Unit,
  decimals = 1
): number {
  if (from === to) return roundTo(value, decimals);
  return from === "cm"
    ? cmToIn(value, decimals)
    : inToCm(value, decimals);
}

/** Convert a canonical centimetre value into the requested display unit. */
export function lengthFromCm(
  cm: number,
  unit: Unit,
  decimals = 1
): number {
  return unit === "in" ? cmToIn(cm, decimals) : roundTo(cm, decimals);
}

/** Convert a user-entered length into canonical centimetres. */
export function lengthToCm(
  value: number,
  unit: Unit,
  decimals = 2
): number {
  return unit === "in" ? inToCm(value, decimals) : roundTo(value, decimals);
}

/** Convert a canonical kilogram value into the display unit (in → lb). */
export function weightFromKg(
  kg: number,
  unit: Unit,
  decimals = 1
): number {
  return unit === "in" ? kgToLb(kg, decimals) : roundTo(kg, decimals);
}

/** Format "39.5 in" / "100.3 cm"; returns an em dash for missing values. */
export function formatLength(
  cm: number | null | undefined,
  unit: Unit,
  decimals = 1
): string {
  if (cm == null || !Number.isFinite(cm)) return "—";
  return `${lengthFromCm(cm, unit, decimals).toFixed(decimals)} ${unit}`;
}

/** Format a length already expressed in its own unit (e.g. garment entries). */
export function formatLengthInUnit(
  value: number | null | undefined,
  unit: Unit,
  decimals = 1
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${roundTo(value, decimals).toFixed(decimals)} ${unit}`;
}

/** Format body weight using the matching imperial/metric convention. */
export function formatWeight(
  kg: number | null | undefined,
  unit: Unit,
  decimals = 1
): string {
  if (kg == null || !Number.isFinite(kg)) return "—";
  const value = weightFromKg(kg, unit, decimals).toFixed(decimals);
  return unit === "in" ? `${value} lb` : `${value} kg`;
}
