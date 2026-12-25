import "server-only";
import sharp, { type Metadata } from "sharp";

export const CLOSET_IMAGE_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const CLOSET_IMAGE_MAX_DIMENSION = 12_000;
export const CLOSET_IMAGE_MAX_PIXELS = 50_000_000;
export const CLOSET_IMAGE_ORIGINAL_EDGE = 2048;
export const CLOSET_IMAGE_THUMBNAIL_EDGE = 480;

export const ALLOWED_CLOSET_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;

export type AllowedClosetImageMime =
  (typeof ALLOWED_CLOSET_IMAGE_MIME_TYPES)[number];

const MIME_TO_SHARP_FORMAT: Record<AllowedClosetImageMime, string> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heif",
  "image/heif": "heif",
};

export class ClosetImageProcessingError extends Error {
  status: number;

  constructor(message: string, status = 422) {
    super(message);
    this.name = "ClosetImageProcessingError";
    this.status = status;
  }
}

export interface ProcessedClosetImage {
  /** Optimized, EXIF/metadata-stripped WebP image (max edge 2048px). */
  original: Buffer;
  /** Optimized WebP thumbnail (max edge 480px). */
  thumbnail: Buffer;
  width: number;
  height: number;
  thumbnailWidth: number;
  thumbnailHeight: number;
}

const EXTENSION_TO_MIME: Record<string, AllowedClosetImageMime[]> = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  heic: ["image/heic", "image/heif"],
  heif: ["image/heic", "image/heif"],
};

export function isAllowedClosetImageMime(
  mime: string
): mime is AllowedClosetImageMime {
  return (ALLOWED_CLOSET_IMAGE_MIME_TYPES as readonly string[]).includes(mime);
}

/**
 * Rejects files whose filename extension disagrees with the declared MIME
 * type (e.g. a `.png` renamed to `.jpg`). Files with no extension are decided
 * by the declared MIME plus the decoded-format signature check.
 */
export function isCompatibleClosetImageFilename(
  filename: string,
  declaredMime: string
): boolean {
  const basename = filename.split(/[\\/]/).pop() ?? "";
  const lastDot = basename.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === basename.length - 1) return true;
  const extension = basename.slice(lastDot + 1).toLowerCase();
  const expected = EXTENSION_TO_MIME[extension];
  return Boolean(expected && expected.includes(declaredMime as AllowedClosetImageMime));
}

/**
 * Validates an uploaded image's declared MIME type against its decoded
 * format/dimensions, then re-encodes both the optimized original and a
 * thumbnail as WebP. Sharp does not copy EXIF/XMP/IPTC/GPS metadata unless
 * explicitly requested, so re-encoding strips EXIF/GPS.
 */
export async function processClosetImage(
  buffer: Buffer,
  declaredMime: string
): Promise<ProcessedClosetImage> {
  if (!isAllowedClosetImageMime(declaredMime)) {
    throw new ClosetImageProcessingError(
      "Choose a JPEG, PNG, WebP, or HEIC photo.",
      415
    );
  }
  if (buffer.length === 0) {
    throw new ClosetImageProcessingError(
      "That photo is empty. Choose another image.",
      400
    );
  }
  if (buffer.length > CLOSET_IMAGE_MAX_UPLOAD_BYTES) {
    throw new ClosetImageProcessingError(
      "That photo is over 10 MB. Choose a smaller image.",
      413
    );
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, {
      failOn: "error",
      limitInputPixels: CLOSET_IMAGE_MAX_PIXELS,
    }).metadata();
  } catch {
    throw new ClosetImageProcessingError(
      "We couldn't read that image. Choose a valid JPEG, PNG, WebP, or HEIC photo.",
      422
    );
  }

  const expectedFormat = MIME_TO_SHARP_FORMAT[declaredMime];
  if (!metadata.format || metadata.format !== expectedFormat) {
    throw new ClosetImageProcessingError(
      "The file contents don't match its image type.",
      415
    );
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (!width || !height) {
    throw new ClosetImageProcessingError(
      "We couldn't read that image's dimensions.",
      422
    );
  }
  if (
    width > CLOSET_IMAGE_MAX_DIMENSION ||
    height > CLOSET_IMAGE_MAX_DIMENSION ||
    width * height > CLOSET_IMAGE_MAX_PIXELS
  ) {
    throw new ClosetImageProcessingError(
      "That photo is too large. Choose an image up to 12,000 px on each side.",
      422
    );
  }

  try {
    const originalResult = await sharp(buffer, {
      failOn: "error",
      limitInputPixels: CLOSET_IMAGE_MAX_PIXELS,
    })
      .rotate()
      .resize({
        width: CLOSET_IMAGE_ORIGINAL_EDGE,
        height: CLOSET_IMAGE_ORIGINAL_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    const thumbnailResult = await sharp(originalResult.data, {
      failOn: "error",
    })
      .resize({
        width: CLOSET_IMAGE_THUMBNAIL_EDGE,
        height: CLOSET_IMAGE_THUMBNAIL_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 72, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    return {
      original: originalResult.data,
      thumbnail: thumbnailResult.data,
      width: originalResult.info.width,
      height: originalResult.info.height,
      thumbnailWidth: thumbnailResult.info.width,
      thumbnailHeight: thumbnailResult.info.height,
    };
  } catch {
    throw new ClosetImageProcessingError(
      "We couldn't process that image. Try another photo.",
      422
    );
  }
}
