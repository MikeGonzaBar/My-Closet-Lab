import { z } from "zod";
import {
  CLOSET_IMAGE_BUCKET,
  buildClosetImageUploadPaths,
  getReferencedClosetStoragePaths,
  isOwnedClosetStoragePath,
  removeClosetStoragePaths,
} from "@/lib/storage/closet-images";
import {
  CLOSET_IMAGE_MAX_UPLOAD_BYTES,
  ClosetImageProcessingError,
  isAllowedClosetImageMime,
  isCompatibleClosetImageFilename,
  processClosetImage,
} from "@/lib/storage/image-processing";
import { createClient } from "@/lib/supabase/server";

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const uploadFieldsSchema = z.object({
  itemId: z.string().uuid(),
  kind: z.enum(["primary", "tag"]),
});

const cleanupSchema = z.object({
  paths: z.array(z.string().trim().min(1).max(400)).min(1).max(20),
});

async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }
  const userId = user.id;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return json({ error: "Invalid form data" }, 400);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return json({ error: "Choose a photo to upload." }, 422);
  }

  const parsed = uploadFieldsSchema.safeParse({
    itemId: formData.get("itemId"),
    kind: formData.get("kind"),
  });
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  if (file.size === 0) {
    return json({ error: "That photo is empty. Choose another image." }, 400);
  }
  if (file.size > CLOSET_IMAGE_MAX_UPLOAD_BYTES) {
    return json(
      { error: "That photo is over 10 MB. Choose a smaller image." },
      413
    );
  }
  if (!isAllowedClosetImageMime(file.type)) {
    return json({ error: "Choose a JPEG, PNG, WebP, or HEIC photo." }, 415);
  }
  if (!isCompatibleClosetImageFilename(file.name, file.type)) {
    return json(
      {
        error:
          "That file's name doesn't match its image type. Choose a JPEG, PNG, WebP, or HEIC photo.",
      },
      415
    );
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(await file.arrayBuffer());
  } catch {
    return json({ error: "We couldn't read that photo. Please try again." }, 400);
  }

  let processed;
  try {
    processed = await processClosetImage(buffer, file.type);
  } catch (error) {
    if (error instanceof ClosetImageProcessingError) {
      return json({ error: error.message }, error.status);
    }
    return json(
      { error: "We couldn't process that photo. Try another image." },
      500
    );
  }

  // Objects always live under the caller's own folder; the Storage policies
  // enforce that first path segment = auth.uid().
  const { storagePath, thumbnailPath } = buildClosetImageUploadPaths(
    userId,
    parsed.data.itemId,
    parsed.data.kind
  );
  const bucket = supabase.storage.from(CLOSET_IMAGE_BUCKET);

  const { error: originalError } = await bucket.upload(
    storagePath,
    processed.original,
    { contentType: "image/webp", cacheControl: "3600", upsert: false }
  );
  if (originalError) {
    return json({ error: "We couldn't upload that photo. Please try again." }, 500);
  }

  const { error: thumbnailError } = await bucket.upload(
    thumbnailPath,
    processed.thumbnail,
    { contentType: "image/webp", cacheControl: "3600", upsert: false }
  );
  if (thumbnailError) {
    await removeClosetStoragePaths(supabase, [storagePath]);
    return json(
      { error: "We couldn't prepare the photo preview. Please try again." },
      500
    );
  }

  // Private metadata only — no public URL and no database rows yet. The item
  // save route persists item_images after this upload succeeds.
  return json(
    {
      image: {
        storagePath,
        thumbnailPath,
        width: processed.width,
        height: processed.height,
        thumbnailWidth: processed.thumbnailWidth,
        thumbnailHeight: processed.thumbnailHeight,
      },
    },
    201
  );
}

/**
 * Removes previously uploaded objects from the caller's own folder (used to
 * clean up staged uploads when the client cannot complete the item save).
 */
export async function DELETE(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }
  const userId = user.id;

  const body = await readJsonBody(request);
  if (body === null) {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = cleanupSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  const uniquePaths = [...new Set(parsed.data.paths)];

  if (!uniquePaths.every((path) => isOwnedClosetStoragePath(userId, path))) {
    return json({ error: "You can only remove your own photos." }, 403);
  }

  // Refuse to delete objects still referenced by a saved closet item. Staged
  // uploads are unreferenced, while completed saves keep their media intact.
  const referenced = await getReferencedClosetStoragePaths(supabase, userId);
  if (!referenced) {
    return json({ error: "We couldn't check that upload right now." }, 500);
  }
  if (uniquePaths.some((path) => referenced.has(path))) {
    return json(
      { error: "That photo is still attached to a closet item." },
      409
    );
  }

  const removed = await removeClosetStoragePaths(supabase, uniquePaths);
  if (!removed) {
    return json({ error: "We couldn't clean up that upload." }, 500);
  }

  return json({ removed: uniquePaths.length }, 200);
}
