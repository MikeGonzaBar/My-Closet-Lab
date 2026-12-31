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

const UPLOAD_MAX_EDGE = 2048;

function replaceFileExtension(name: string, extension: string): string {
  const base = name.replace(/\.[^.]+$/, "") || "photo";
  return `${base}.${extension}`;
}

async function maybeResizeUploadImage(file: File): Promise<File> {
  const normalized = normalizeClosetImageFile(file);
  if (
    normalized.type === "image/heic" ||
    normalized.type === "image/heif"
  ) {
    return normalized;
  }

  const objectUrl = URL.createObjectURL(normalized);
  try {
    const image = await loadImage(objectUrl);
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    const longestEdge = Math.max(naturalWidth, naturalHeight);
    if (!naturalWidth || !naturalHeight || longestEdge <= UPLOAD_MAX_EDGE) {
      return normalized;
    }

    const scale = UPLOAD_MAX_EDGE / longestEdge;
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return normalized;

    ctx.drawImage(image, 0, 0, width, height);
    const targetMime =
      normalized.type === "image/png" ? "image/png" : "image/jpeg";
    const extension = targetMime === "image/png" ? "png" : "jpg";

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetMime, 0.88)
    );
    if (!blob || blob.size === 0 || blob.size >= normalized.size) {
      return normalized;
    }

    return new File([blob], replaceFileExtension(normalized.name, extension), {
      type: targetMime,
      lastModified: normalized.lastModified,
    });
  } catch {
    return normalized;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Uploads one photo to private Storage via the owner-scoped upload route. */
export async function uploadClosetImage(
  file: File,
  itemId: string,
  kind: "primary" | "tag"
): Promise<UploadedClosetImage> {
  const preparedFile = await maybeResizeUploadImage(file);
  const formData = new FormData();
  formData.append("file", preparedFile, preparedFile.name || "photo");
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

export const GARMENT_ANALYSIS_MAX_DIMENSION = 768;
export const TAG_ANALYSIS_MAX_DIMENSION = 1280;
const ANALYSIS_MAX_DATA_URL_LENGTH = 2_000_000;

const analysisDataUrlCache = new WeakMap<
  File,
  Map<number, Promise<string | undefined>>
>();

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

function encodeImageToAnalysisDataUrl(
  image: HTMLImageElement,
  maxDimension: number
): string | undefined {
  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) return undefined;

  const scale = Math.min(
    1,
    maxDimension / Math.max(naturalWidth, naturalHeight)
  );
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;

  ctx.drawImage(image, 0, 0, width, height);
  for (const quality of [0.85, 0.7]) {
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length <= ANALYSIS_MAX_DATA_URL_LENGTH) {
      return dataUrl;
    }
  }
  return undefined;
}

function cacheAnalysisDataUrl(
  file: File,
  maxDimension: number,
  promise: Promise<string | undefined>
): Promise<string | undefined> {
  let byDimension = analysisDataUrlCache.get(file);
  if (!byDimension) {
    byDimension = new Map();
    analysisDataUrlCache.set(file, byDimension);
  }
  byDimension.set(maxDimension, promise);
  return promise;
}

/**
 * Reads image dimensions and prepares a cached resized JPEG `data:` URL in a
 * single browser decode pass. HEIC/HEIF files that the browser cannot decode
 * return `dimensions: null` without throwing, matching `readClosetImageDimensions`.
 */
export async function prepareClosetImageForClient(
  file: File,
  maxDimension: number = GARMENT_ANALYSIS_MAX_DIMENSION
): Promise<{
  dimensions: PhotoDimensions | null;
  analysisDataUrl: string | undefined;
}> {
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
    const encoded = encodeImageToAnalysisDataUrl(image, maxDimension);
    const analysisDataUrl =
      encoded ??
      (await readFileAsDataUrl(file).then((fallback) =>
        fallback && fallback.length <= ANALYSIS_MAX_DATA_URL_LENGTH
          ? fallback
          : undefined
      ));
    void cacheAnalysisDataUrl(
      file,
      maxDimension,
      Promise.resolve(analysisDataUrl)
    );
    return { dimensions: { width, height }, analysisDataUrl };
  } catch (error) {
    if (file.type === "image/heic" || file.type === "image/heif") {
      return { dimensions: null, analysisDataUrl: undefined };
    }
    throw error;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Converts a local image File into a cached, resized JPEG `data:` URL suitable
 * for `POST /api/closet/analyze` (staying within the 2M-char payload limit).
 */
export function fileToAnalysisDataUrl(
  file: File,
  maxDimension: number = TAG_ANALYSIS_MAX_DIMENSION
): Promise<string | undefined> {
  const cached = analysisDataUrlCache.get(file)?.get(maxDimension);
  if (cached) return cached;

  const promise = (async () => {
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await loadImage(objectUrl);
      const encoded = encodeImageToAnalysisDataUrl(image, maxDimension);
      if (encoded) return encoded;
      const fallback = await readFileAsDataUrl(file);
      return fallback && fallback.length <= ANALYSIS_MAX_DATA_URL_LENGTH
        ? fallback
        : undefined;
    } catch {
      const fallback = await readFileAsDataUrl(file);
      return fallback && fallback.length <= ANALYSIS_MAX_DATA_URL_LENGTH
        ? fallback
        : undefined;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  })();

  return cacheAnalysisDataUrl(file, maxDimension, promise);
}
