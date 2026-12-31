import type { PhotoDimensions } from "@/lib/image-upload";
import { isOwnedClosetStoragePath } from "@/lib/storage/closet-paths";
import type {
  Formality,
  GarmentMeasurement,
  ItemCategory,
  ItemImage,
  ItemStatus,
  Season,
  Unit,
  WardrobeItem,
} from "@/types/domain";

export const MEASUREMENT_FIELDS = [
  { key: "chest", label: "Chest" },
  { key: "waist", label: "Waist" },
  { key: "length", label: "Length" },
  { key: "inseam", label: "Inseam" },
  { key: "sleeve", label: "Sleeve" },
  { key: "shoulder", label: "Shoulder" },
] as const;

export type MeasurementField = (typeof MEASUREMENT_FIELDS)[number]["key"];

export type ErrorKey =
  | "photo"
  | "tagPhoto"
  | "name"
  | "subcategory"
  | "color"
  | "brand"
  | "size"
  | "seasons"
  | "measurements";

export type FormErrors = Partial<Record<ErrorKey, string>>;

export type AiStatus = "idle" | "scanning" | "applied" | "refreshed";

export interface AiState {
  status: AiStatus;
  confidence: number | null;
}

export interface ItemDraft {
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fabric: string;
  fit: string;
  seasons: Season[];
  styleTags: string;
  formality: Formality;
  status: ItemStatus;
}

export interface MeasurementDraft {
  unit: Unit;
  chest: string;
  waist: string;
  length: string;
  inseam: string;
  sleeve: string;
  shoulder: string;
  notes: string;
}

export type PhotoMeta = PhotoDimensions;

export interface StoredImageRef {
  userId: string;
  storagePath: string | null;
  thumbnailPath: string | null;
  thumbnailWidth: number | null;
  thumbnailHeight: number | null;
}

export const SUBCATEGORY_SUGGESTIONS = [
  "Henley",
  "Cardigan",
  "Flannel shirt",
  "Sweater",
  "Denim jacket",
  "Shirt jacket",
  "Coat",
  "Chinos",
  "Jeans",
  "Trousers",
  "Chukka boots",
  "Loafers",
  "Dress",
  "Jumpsuit",
  "Belt",
  "Scarf",
  "Tank",
  "Long-sleeve crew",
];

export const FIT_OPTIONS = [
  "Slim",
  "Regular",
  "Relaxed",
  "Oversized",
  "Standard",
  "Slim-Straight",
];

export const ERROR_ORDER: ErrorKey[] = [
  "photo",
  "tagPhoto",
  "name",
  "subcategory",
  "color",
  "brand",
  "size",
  "seasons",
  "measurements",
];

export function numberToInput(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

export function parseMeasurement(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

export function storedImageRefFromExisting(
  image: ItemImage | null
): StoredImageRef | null {
  if (!image) return null;
  return {
    userId: image.userId,
    storagePath: isOwnedClosetStoragePath(image.userId, image.storagePath)
      ? image.storagePath
      : null,
    thumbnailPath: isOwnedClosetStoragePath(image.userId, image.thumbnailPath)
      ? image.thumbnailPath
      : null,
    thumbnailWidth: image.thumbnailWidth,
    thumbnailHeight: image.thumbnailHeight,
  };
}

export function photoMetaFromExisting(
  image: ItemImage | null
): PhotoMeta | null {
  if (!image || image.width === null || image.height === null) return null;
  return { width: image.width, height: image.height };
}

export interface SaveItemPayload {
  id?: string;
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fit: string;
  fabric: string;
  seasons: Season[];
  styleTags: string[];
  formality: Formality;
  status: ItemStatus;
  imageUrl: string;
  imageAlt: string;
  favorite: boolean;
  primaryImage: {
    storagePath?: string;
    thumbnailPath?: string;
    url: string;
    alt: string;
    width: number | null;
    height: number | null;
    thumbnailWidth?: number | null;
    thumbnailHeight?: number | null;
  };
  tagImage: {
    storagePath?: string;
    thumbnailPath?: string;
    url: string;
    alt: string;
    width: number | null;
    height: number | null;
    thumbnailWidth?: number | null;
    thumbnailHeight?: number | null;
  } | null;
  garmentMeasurement: {
    unit: Unit;
    chest: number | null;
    waist: number | null;
    length: number | null;
    inseam: number | null;
    sleeve: number | null;
    shoulder: number | null;
    notes: string | null;
  } | null;
}

export function buildInitialDraft(item: WardrobeItem | null): ItemDraft {
  return {
    name: item?.name ?? "",
    category: item?.category ?? "outerwear",
    subcategory: item?.subcategory ?? "",
    color: item?.color ?? "",
    brand: item?.brand ?? "",
    size: item?.size ?? "",
    fabric: item?.fabric ?? "",
    fit: item?.fit ?? "Regular",
    seasons: item ? [...item.seasons] : [],
    styleTags: item ? item.styleTags.join(", ") : "",
    formality: item?.formality ?? "casual",
    status: item?.status ?? "available",
  };
}

export function buildInitialMeasurement(
  measurement: GarmentMeasurement | null,
  unitPreference: Unit
): MeasurementDraft {
  return {
    unit: measurement?.unit ?? unitPreference,
    chest: numberToInput(measurement?.chest),
    waist: numberToInput(measurement?.waist),
    length: numberToInput(measurement?.length),
    inseam: numberToInput(measurement?.inseam),
    sleeve: numberToInput(measurement?.sleeve),
    shoulder: numberToInput(measurement?.shoulder),
    notes: measurement?.notes ?? "",
  };
}
