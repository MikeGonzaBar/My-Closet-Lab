export interface ProcessedImage {
  dataUrl: string;
  width: number;
  height: number;
}

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_EDGE = 1200;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new Error(
          "We couldn't read that photo. Try a JPEG, PNG, or WebP under 20 MB."
        )
      );
    image.src = src;
  });
}

/**
 * Reads a user-selected photo, scales it down and re-encodes it as a compact
 * data URL so the local mock database can persist uploads inside
 * `localStorage`.
 */
export async function readCompressedImage(
  file: File,
  maxEdge: number = MAX_IMAGE_EDGE
): Promise<ProcessedImage> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file to use as the garment photo.");
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("That photo is over 20 MB. Choose a smaller image.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await loadImage(objectUrl);
    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) {
      throw new Error(
        "We couldn't read that photo. Try a JPEG, PNG, or WebP under 20 MB."
      );
    }

    const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
    const width = Math.max(1, Math.round(naturalWidth * scale));
    const height = Math.max(1, Math.round(naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Your browser couldn't prepare that photo for preview.");
    }
    context.drawImage(image, 0, 0, width, height);

    let dataUrl = canvas.toDataURL("image/webp", 0.82);
    if (!dataUrl.startsWith("data:image/")) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    }
    if (!dataUrl.startsWith("data:image/")) {
      throw new Error("Your browser couldn't prepare that photo for preview.");
    }

    return { dataUrl, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
