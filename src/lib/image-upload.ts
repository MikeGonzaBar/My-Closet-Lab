import { extractApiError } from "@/lib/api-error";

export interface PhotoDimensions {
  width: number;
  height: number;
}

export interface UploadedClosetImage {
  storagePath: string;
  thumbnailPath: string;
  width: number;
  height: number;
  thumbnailWidth: number;
  thumbnailHeight: number;
}

/** Matches the 10 MB private bucket limit and server-side processing limit. */
export const CLIENT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;

type AllowedImageMime = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

const EXTENSION_TO_MIME: Record<string, AllowedImageMime> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
  heif: "image/heif",
};

function inferImageMime(file: File): string {
  const declared = file.type.toLowerCase();
  if (declared === "image/jpg") return "image/jpeg";
  if (
    (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(declared)
  ) {
    return declared;
  }
  if (!declared || declared === "application/octet-stream") {
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    return EXTENSION_TO_MIME[extension] ?? declared;
  }
  return declared;
}

/**
 * Some browsers report an empty or `image/jpg` MIME type for camera/HEIC
 * files. Normalize the multipart part so the server allowlist sees the real
 * image type; the bytes always stay untouched.
 */
export function normalizeClosetImageFile(file: File): File {
  const type = inferImageMime(file);
  if (!type || type === file.type) return file;
  return new File([file], file.name, { type, lastModified: file.lastModified });
}

/** Returns a user-facing error message, or null when the file may upload. */
export function validateClosetImageFile(file: File): string | null {
  const type = inferImageMime(file);
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(type)) {
    return "Choose a JPEG, PNG, WebP, or HEIC photo.";
  }
  if (file.size === 0) {
    return "That photo is empty. Choose another image.";
  }
  if (file.size > CLIENT_IMAGE_MAX_BYTES) {
    return "That photo is over 10 MB. Choose a smaller image.";
  }
  return null;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new Error(
          "We couldn't read that photo. Choose a valid JPEG, PNG, WebP, or HEIC photo."
        )
      );
    image.src = src;
  });
}

/**
 * Reads the displayed dimensions of a selected photo for metadata. HEIC/HEIF
 * files may not decode in every browser; the server still processes those, so
 * this returns null instead of rejecting them.
 */
export async function readClosetImageDimensions(
  file: File
): Promise<PhotoDimensions | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) {
      throw new Error(
        "We couldn't read that photo. Choose a valid JPEG, PNG, WebP, or HEIC photo."
      );
    }
    return { width, height };
  } catch (error) {
    if (file.type === "image/heic" || file.type === "image/heif") {
      return null;
    }
    throw error;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function parseUploadedImage(data: unknown): UploadedClosetImage {
  const image = (data as { image?: Record<string, unknown> } | null)?.image;
  const storagePath = image?.storagePath;
  const thumbnailPath = image?.thumbnailPath;
  const width = image?.width;
  const height = image?.height;
  const thumbnailWidth = image?.thumbnailWidth;
  const thumbnailHeight = image?.thumbnailHeight;
  if (
    typeof storagePath !== "string" ||
    typeof thumbnailPath !== "string" ||
    typeof width !== "number" ||
    typeof height !== "number" ||
    typeof thumbnailWidth !== "number" ||
    typeof thumbnailHeight !== "number"
  ) {
    throw new Error("We couldn't upload that photo. Please try again.");
  }
  return {
    storagePath,
    thumbnailPath,
    width,
    height,
    thumbnailWidth,
    thumbnailHeight,
  };
}

/** Uploads one photo to private Storage via the owner-scoped upload route. */
export async function uploadClosetImage(
  file: File,
  itemId: string,
  kind: "primary" | "tag"
): Promise<UploadedClosetImage> {
  const formData = new FormData();
  formData.append("file", normalizeClosetImageFile(file), file.name || "photo");
  formData.append("itemId", itemId);
  formData.append("kind", kind);

  let response: Response;
  try {
    response = await fetch("/api/closet/upload", {
      method: "POST",
      body: formData,
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to upload that photo. Check your connection and try again."
    );
  }

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      extractApiError(data) ??
        "We couldn't upload that photo. Please try again."
    );
  }
  return parseUploadedImage(data);
}

/**
 * Best-effort cleanup for objects uploaded during a save that did not finish.
 * The server refuses to remove paths that are already attached to an item, so
 * this is safe to call even when the save response was lost.
 */
export async function removeStagedClosetUploads(paths: string[]): Promise<void> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return;
  try {
    await fetch("/api/closet/upload", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paths: unique }),
    });
  } catch {
    // Best-effort cleanup only; the save error is already shown to the user.
  }
}

const ANALYSIS_MAX_DIMENSION = 1280;
const ANALYSIS_MAX_DATA_URL_LENGTH = 2_000_000;

function readFileAsDataUrl(file: File): Promise<string | undefined> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : undefined);
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

/**
 * Converts a local image File into a resized JPEG `data:` URL suitable for
 * `POST /api/closet/analyze` (staying within the 2M-char payload limit).
 */
export async function fileToAnalysisDataUrl(
  file: File
): Promise<string | undefined> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) return undefined;

    const scale = Math.min(
      1,
      ANALYSIS_MAX_DIMENSION / Math.max(naturalWidth, naturalHeight)
    );
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const fallback = await readFileAsDataUrl(file);
      return fallback && fallback.length <= ANALYSIS_MAX_DATA_URL_LENGTH
        ? fallback
        : undefined;
    }

    ctx.drawImage(image, 0, 0, width, height);
    for (const quality of [0.85, 0.7]) {
      const dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= ANALYSIS_MAX_DATA_URL_LENGTH) {
        return dataUrl;
      }
    }
    return undefined;
  } catch {
    const fallback = await readFileAsDataUrl(file);
    return fallback && fallback.length <= ANALYSIS_MAX_DATA_URL_LENGTH
      ? fallback
      : undefined;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
