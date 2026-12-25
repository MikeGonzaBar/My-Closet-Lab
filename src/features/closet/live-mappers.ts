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

/**
 * Row shapes returned by the live `/api/closet` endpoints (snake_case columns
 * with PostgREST-embedded `item_images` / `garment_measurements`).
 */
export interface ClosetItemRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fit: string;
  fabric: string;
  seasons: string[];
  style_tags: string[];
  formality: string;
  status: string;
  image_url: string;
  image_thumbnail_url?: string | null;
  image_alt: string;
  favorite: boolean;
  wear_count: number;
  last_worn_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  item_images?: unknown;
  garment_measurements?: unknown;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNumberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function mapClosetItem(row: ClosetItemRow): WardrobeItem {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    category: row.category as ItemCategory,
    subcategory: row.subcategory,
    color: row.color,
    brand: row.brand,
    size: row.size,
    fit: row.fit,
    fabric: row.fabric,
    seasons: Array.isArray(row.seasons) ? (row.seasons as Season[]) : [],
    styleTags: Array.isArray(row.style_tags) ? row.style_tags : [],
    formality: row.formality as Formality,
    status: row.status as ItemStatus,
    imageUrl: row.image_url,
    ...(typeof row.image_thumbnail_url === "string" && row.image_thumbnail_url
      ? { thumbnailUrl: row.image_thumbnail_url }
      : {}),
    imageAlt: row.image_alt,
    favorite: row.favorite,
    wearCount: row.wear_count,
    lastWornAt: row.last_worn_at,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapClosetMeasurementRow(
  row: unknown
): GarmentMeasurement | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = asString(r.id);
  const itemId = asString(r.item_id);
  if (!id || !itemId) return null;
  return {
    id,
    userId: asString(r.user_id),
    itemId,
    unit: (r.unit === "cm" ? "cm" : "in") as Unit,
    chest: asNumberOrNull(r.chest),
    waist: asNumberOrNull(r.waist),
    length: asNumberOrNull(r.length),
    inseam: asNumberOrNull(r.inseam),
    sleeve: asNumberOrNull(r.sleeve),
    shoulder: asNumberOrNull(r.shoulder),
    notes: typeof r.notes === "string" ? r.notes : null,
    createdAt: asString(r.created_at),
  };
}

export function mapClosetImageRow(row: unknown): ItemImage | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const id = asString(r.id);
  const itemId = asString(r.item_id);
  const url = asString(r.url);
  const storagePath = asString(r.storage_path);
  if (!id || !itemId || (!url && !storagePath)) return null;
  return {
    id,
    userId: asString(r.user_id),
    itemId,
    storagePath,
    url,
    thumbnailPath:
      typeof r.thumbnail_path === "string" && r.thumbnail_path
        ? r.thumbnail_path
        : null,
    thumbnailUrl:
      typeof r.thumbnail_url === "string" && r.thumbnail_url
        ? r.thumbnail_url
        : null,
    thumbnailWidth: asNumberOrNull(r.thumbnail_width),
    thumbnailHeight: asNumberOrNull(r.thumbnail_height),
    alt: asString(r.alt),
    isPrimary: Boolean(r.is_primary),
    width: asNumberOrNull(r.width),
    height: asNumberOrNull(r.height),
    createdAt: asString(r.created_at),
  };
}

export interface ClosetItemDetail {
  item: WardrobeItem;
  measurement: GarmentMeasurement | null;
  existingImage: ItemImage | null;
  existingTagImage: ItemImage | null;
}

export function mapClosetItemDetail(row: ClosetItemRow): ClosetItemDetail {
  const images = asArray(row.item_images)
    .map(mapClosetImageRow)
    .filter((image): image is ItemImage => image !== null);
  const measurement =
    asArray(row.garment_measurements)
      .map(mapClosetMeasurementRow)
      .find((candidate): candidate is GarmentMeasurement => candidate !== null) ??
    null;

  return {
    item: mapClosetItem(row),
    measurement,
    existingImage: images.find((image) => image.isPrimary) ?? null,
    existingTagImage: images.find((image) => !image.isPrimary) ?? null,
  };
}

/** Collects the first measurement for each item id in a list response. */
export function collectMeasurementsByItem(
  rows: ClosetItemRow[]
): Record<string, GarmentMeasurement> {
  const measurements: Record<string, GarmentMeasurement> = {};
  for (const row of rows) {
    const mapped = mapClosetMeasurementRow(
      asArray(row.garment_measurements)[0]
    );
    if (mapped) measurements[row.id] = mapped;
  }
  return measurements;
}
