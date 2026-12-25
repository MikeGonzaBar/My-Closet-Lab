export const CLOSET_IMAGE_BUCKET = "closet-images";

export type ClosetImageKind = "primary" | "tag";

/**
 * True when `path` is an object inside the user's own Storage folder.
 * Private paths always start with `<auth.uid()>/...` and never contain
 * traversal segments.
 */
export function isOwnedClosetStoragePath(
  userId: string,
  path: unknown
): path is string {
  return (
    typeof userId === "string" &&
    userId.length > 0 &&
    typeof path === "string" &&
    path.length > userId.length + 1 &&
    path.startsWith(`${userId}/`) &&
    !path.includes("..") &&
    !path.includes("\\")
  );
}

const UUID_TOKEN =
  "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Validates the exact owner/item/kind upload layout for private Storage paths:
 * `<user_id>/<item_id>/<kind>/<uuid>.webp`. This prevents a save from attaching
 * another item's (or kind's) media and then pruning it during cleanup.
 */
export function isClosetImageStoragePath(
  userId: string,
  itemId: string,
  kind: ClosetImageKind,
  path: unknown
): path is string {
  if (
    !userId ||
    !itemId ||
    typeof path !== "string" ||
    path.length > 400
  ) {
    return false;
  }
  const prefix = `${escapeRegExp(userId)}/${escapeRegExp(itemId)}/${kind}/`;
  return new RegExp(`^${prefix}${UUID_TOKEN}\\.webp$`).test(path);
}

/** True when `thumbnailPath` is the `-thumb.webp` sibling of `storagePath`. */
export function isClosetImageThumbnailPath(
  userId: string,
  itemId: string,
  kind: ClosetImageKind,
  storagePath: string,
  thumbnailPath: unknown
): thumbnailPath is string {
  return (
    isClosetImageStoragePath(userId, itemId, kind, storagePath) &&
    thumbnailPath === storagePath.replace(/\.webp$/, "-thumb.webp")
  );
}

/**
 * Builds unique object paths inside `closet-images/<user_id>/<item_id>/<kind>/`.
 * A fresh UUID per upload keeps previous objects intact until the database
 * write succeeds (so a failed save can roll back without overwriting media).
 */
export function buildClosetImageUploadPaths(
  userId: string,
  itemId: string,
  kind: ClosetImageKind
): { storagePath: string; thumbnailPath: string } {
  const token = crypto.randomUUID();
  const base = `${userId}/${itemId}/${kind}`;
  return {
    storagePath: `${base}/${token}.webp`,
    thumbnailPath: `${base}/${token}-thumb.webp`,
  };
}
