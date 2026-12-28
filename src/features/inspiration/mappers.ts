import type { SavedInspiration } from "@/types/domain";

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Maps a `saved_inspiration` row into the camelCase domain type. */
export function mapSavedInspirationRow(
  row: Record<string, unknown>
): SavedInspiration {
  return {
    id: asString(row.id),
    userId: asString(row.user_id),
    title: asString(row.title),
    sourceName: asString(row.source_name),
    sourceUrl: asString(row.source_url),
    imageUrl: asString(row.image_url),
    imageAlt: asString(row.image_alt),
    notes: asNullableString(row.notes),
    matchedItemIds: Array.isArray(row.matched_item_ids)
      ? row.matched_item_ids.filter(
          (entry): entry is string => typeof entry === "string"
        )
      : [],
    isPreview: row.is_preview === true,
    createdAt: asString(row.created_at),
  };
}
