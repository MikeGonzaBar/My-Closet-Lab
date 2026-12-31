import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CLOSET_IMAGE_BUCKET,
  buildClosetImageUploadPaths,
  isOwnedClosetStoragePath,
  type ClosetImageKind,
} from "@/lib/storage/closet-paths";

export {
  CLOSET_IMAGE_BUCKET,
  buildClosetImageUploadPaths,
  isOwnedClosetStoragePath,
  type ClosetImageKind,
};

export const CLOSET_IMAGE_SIGNED_URL_TTL_SECONDS = 900;
const SIGNED_URL_CACHE_TTL_MS = 10 * 60 * 1000;
const SIGNED_URL_CACHE_MAX_ENTRIES = 5_000;

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function getCachedSignedUrl(path: string, now: number): string | null {
  const entry = signedUrlCache.get(path);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    signedUrlCache.delete(path);
    return null;
  }
  return entry.url;
}

function setCachedSignedUrl(path: string, url: string, now: number): void {
  if (signedUrlCache.size >= SIGNED_URL_CACHE_MAX_ENTRIES) {
    const oldestKey = signedUrlCache.keys().next().value;
    if (oldestKey !== undefined) signedUrlCache.delete(oldestKey);
  }
  signedUrlCache.set(path, {
    url,
    expiresAt: now + SIGNED_URL_CACHE_TTL_MS,
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function collectClosetInputStoragePaths(
  images: Array<
    | { storagePath?: string; thumbnailPath?: string }
    | null
    | undefined
  >,
  userId: string
): string[] {
  const paths: string[] = [];
  for (const image of images) {
    if (!image) continue;
    if (isOwnedClosetStoragePath(userId, image.storagePath)) {
      paths.push(image.storagePath);
    }
    if (isOwnedClosetStoragePath(userId, image.thumbnailPath)) {
      paths.push(image.thumbnailPath);
    }
  }
  return [...new Set(paths)];
}

export function collectClosetRowStoragePaths(
  rows: unknown[],
  userId: string
): string[] {
  const paths: string[] = [];
  for (const row of rows) {
    const record = asRecord(row);
    const images = Array.isArray(record?.item_images)
      ? (record?.item_images as unknown[])
      : [];
    for (const image of images) {
      const imageRecord = asRecord(image);
      if (!imageRecord) continue;
      if (isOwnedClosetStoragePath(userId, imageRecord.storage_path)) {
        paths.push(imageRecord.storage_path);
      }
      if (isOwnedClosetStoragePath(userId, imageRecord.thumbnail_path)) {
        paths.push(imageRecord.thumbnail_path);
      }
    }
  }
  return [...new Set(paths)];
}

/**
 * Returns which of `paths` currently exist in the private bucket using
 * owner-scoped signing (no bytes are downloaded). `null` means the check
 * itself failed.
 */
export async function existingClosetStoragePaths(
  supabase: SupabaseClient,
  paths: string[]
): Promise<Set<string> | null> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return new Set();
  const { data, error } = await supabase.storage
    .from(CLOSET_IMAGE_BUCKET)
    .createSignedUrls(unique, 60);
  if (error || !Array.isArray(data)) return null;
  const found = new Set<string>();
  for (const entry of data) {
    if (
      entry &&
      typeof entry.path === "string" &&
      typeof entry.signedUrl === "string" &&
      entry.signedUrl &&
      !entry.error
    ) {
      found.add(entry.path);
    }
  }
  return found;
}

/** All private Storage paths currently referenced by the user's `item_images`. */
export async function getReferencedClosetStoragePaths(
  supabase: SupabaseClient,
  userId: string
): Promise<Set<string> | null> {
  const { data, error } = await supabase
    .from("item_images")
    .select("storage_path, thumbnail_path")
    .eq("user_id", userId);
  if (error) return null;
  const referenced = new Set<string>();
  for (const row of data ?? []) {
    if (typeof row.storage_path === "string") referenced.add(row.storage_path);
    if (typeof row.thumbnail_path === "string") {
      referenced.add(row.thumbnail_path);
    }
  }
  return referenced;
}

/**
 * Removes only paths not referenced by any saved `item_images` row. Used for
 * failure cleanup so a crafted request that reuses an existing item's media
 * paths can never delete that item's files.
 */
export async function removeUnreferencedClosetStoragePaths(
  supabase: SupabaseClient,
  userId: string,
  paths: string[]
): Promise<boolean> {
  const referenced = await getReferencedClosetStoragePaths(supabase, userId);
  if (!referenced) return false;
  return removeClosetStoragePaths(
    supabase,
    paths.filter((path) => !referenced.has(path))
  );
}

export async function removeClosetStoragePaths(
  supabase: SupabaseClient,
  paths: string[]
): Promise<boolean> {
  const unique = [...new Set(paths.filter(Boolean))];
  for (const path of unique) {
    signedUrlCache.delete(path);
  }
  // Storage remove accepts at most 1000 keys; chunk to keep requests small.
  for (let index = 0; index < unique.length; index += 100) {
    const { error } = await supabase.storage
      .from(CLOSET_IMAGE_BUCKET)
      .remove(unique.slice(index, index + 100));
    if (error) return false;
  }
  return true;
}

/**
 * Lists every object path under the owner's private `closet-images/<userId>/`
 * folder. `null` means the listing failed.
 */
export async function listOwnedClosetStoragePaths(
  supabase: SupabaseClient,
  userId: string
): Promise<string[] | null> {
  const paths: string[] = [];

  async function walk(prefix: string): Promise<boolean> {
    let offset = 0;
    while (true) {
      const { data, error } = await supabase.storage
        .from(CLOSET_IMAGE_BUCKET)
        .list(prefix, { limit: 100, offset });
      if (error) return false;
      if (!data || data.length === 0) return true;

      for (const entry of data) {
        const full = `${prefix}/${entry.name}`;
        if (entry.id) {
          paths.push(full);
        } else if (!(await walk(full))) {
          return false;
        }
      }

      if (data.length < 100) return true;
      offset += data.length;
    }
  }

  if (!(await walk(userId))) return null;
  return [...new Set(paths)];
}

/**
 * Replaces stored private paths with short-lived signed URLs on API response
 * rows. Nothing is written back to the database. Legacy rows (static sample
 * paths, local prototype paths, or Phase 3B data URLs) keep their stored URL.
 */
export async function withSignedClosetRows<
  T extends Record<string, unknown>,
>(supabase: SupabaseClient, rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;

  const pathSet = new Set<string>();
  for (const row of rows) {
    const userId = typeof row.user_id === "string" ? row.user_id : null;
    if (!userId) continue;
    const images = Array.isArray(row.item_images) ? row.item_images : [];
    for (const image of images) {
      const record = asRecord(image);
      if (!record) continue;
      if (isOwnedClosetStoragePath(userId, record.storage_path)) {
        pathSet.add(record.storage_path);
      }
      if (isOwnedClosetStoragePath(userId, record.thumbnail_path)) {
        pathSet.add(record.thumbnail_path);
      }
    }
  }

  const signedByPath = new Map<string, string>();
  if (pathSet.size > 0) {
    const now = Date.now();
    const uncachedPaths: string[] = [];
    for (const path of pathSet) {
      const cached = getCachedSignedUrl(path, now);
      if (cached) {
        signedByPath.set(path, cached);
      } else {
        uncachedPaths.push(path);
      }
    }

    if (uncachedPaths.length > 0) {
      const { data, error } = await supabase.storage
        .from(CLOSET_IMAGE_BUCKET)
        .createSignedUrls(uncachedPaths, CLOSET_IMAGE_SIGNED_URL_TTL_SECONDS);
      if (!error && Array.isArray(data)) {
        for (const entry of data) {
          if (
            entry &&
            typeof entry.path === "string" &&
            typeof entry.signedUrl === "string" &&
            entry.signedUrl &&
            !entry.error
          ) {
            signedByPath.set(entry.path, entry.signedUrl);
            setCachedSignedUrl(entry.path, entry.signedUrl, now);
          }
        }
      }
    }
  }

  return rows.map((row) => {
    const rowUserId = typeof row.user_id === "string" ? row.user_id : null;
    const images = Array.isArray(row.item_images) ? row.item_images : [];

    const signedImages = images.map((image) => {
      const record = asRecord(image);
      if (!record) return image;
      const userId =
        typeof record.user_id === "string" ? record.user_id : rowUserId;
      const storagePath =
        typeof record.storage_path === "string" ? record.storage_path : "";
      const thumbnailPath =
        typeof record.thumbnail_path === "string"
          ? record.thumbnail_path
          : null;

      if (userId && isOwnedClosetStoragePath(userId, storagePath)) {
        return {
          ...record,
          url: signedByPath.get(storagePath) ?? "",
          thumbnail_url:
            thumbnailPath && isOwnedClosetStoragePath(userId, thumbnailPath)
              ? (signedByPath.get(thumbnailPath) ?? null)
              : null,
        };
      }

      return { ...record, thumbnail_url: null };
    });

    const primary =
      signedImages
        .map((image) => asRecord(image))
        .find((image) => image && image.is_primary === true) ?? null;
    const primaryUrl =
      primary && typeof primary.url === "string" && primary.url
        ? primary.url
        : null;
    const primaryAlt =
      primary && typeof primary.alt === "string" && primary.alt
        ? primary.alt
        : null;
    const thumbnailUrl =
      primary && typeof primary.thumbnail_url === "string"
        ? primary.thumbnail_url
        : null;

    return {
      ...row,
      item_images: signedImages,
      image_url:
        primaryUrl ??
        (typeof row.image_url === "string" ? row.image_url : ""),
      image_thumbnail_url: thumbnailUrl,
      image_alt:
        typeof row.image_alt === "string" && row.image_alt
          ? row.image_alt
          : (primaryAlt ?? ""),
    };
  });
}
