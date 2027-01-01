import { createClient } from "@/lib/supabase/server";
import { updateWardrobeItemSchema } from "@/features/closet/validation";
import {
  collectClosetInputStoragePaths,
  collectClosetRowStoragePaths,
  existingClosetStoragePaths,
  isOwnedClosetStoragePath,
  removeClosetStoragePaths,
  removeUnreferencedClosetStoragePaths,
  withSignedClosetRows,
} from "@/lib/storage/closet-images";
import {
  isClosetImageStoragePath,
  isClosetImageThumbnailPath,
} from "@/lib/storage/closet-paths";

type Row = Record<string, unknown>;

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is Row =>
      Boolean(entry) && typeof entry === "object" && !Array.isArray(entry)
  );
}

function pick(row: Row, columns: readonly string[]): Row {
  const picked: Row = {};
  for (const column of columns) {
    if (column in row) picked[column] = row[column];
  }
  return picked;
}

const ITEM_SNAPSHOT_COLUMNS = [
  "name",
  "category",
  "subcategory",
  "color",
  "brand",
  "size",
  "fit",
  "fabric",
  "seasons",
  "style_tags",
  "formality",
  "status",
  "image_url",
  "image_alt",
  "favorite",
  "wear_count",
  "last_worn_at",
  "archived_at",
  "updated_at",
] as const;

const IMAGE_SNAPSHOT_COLUMNS = [
  "id",
  "user_id",
  "item_id",
  "storage_path",
  "url",
  "alt",
  "is_primary",
  "width",
  "height",
  "thumbnail_path",
  "thumbnail_width",
  "thumbnail_height",
  "created_at",
] as const;

const MEASUREMENT_SNAPSHOT_COLUMNS = [
  "id",
  "user_id",
  "item_id",
  "unit",
  "chest",
  "waist",
  "length",
  "inseam",
  "sleeve",
  "shoulder",
  "notes",
  "created_at",
] as const;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const userId = user.id;

  const { id } = await params;

  const { data, error } = await supabase
    .from("wardrobe_items")
    .select("*, item_images(*), garment_measurements(*)")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    return json({ error: error.message }, 500);
  }

  if (!data) {
    return json({ error: "Not found" }, 404);
  }

  const [signedItem] = await withSignedClosetRows(supabase, [data as Row]);
  return json({ item: signedItem }, 200);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const userId = user.id;

  const { id } = await params;
  const body = await readJsonBody(request);
  if (body === null) {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = updateWardrobeItemSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }
  const input = parsed.data;

  // Private media paths may only use this item's own Storage folder for the
  // matching kind, with a matching thumbnail sibling.
  for (const [kind, image] of [
    ["primary", input.primaryImage],
    ["tag", input.tagImage],
  ] as const) {
    if (!image) continue;
    if (
      image.storagePath !== undefined &&
      !isClosetImageStoragePath(userId, id, kind, image.storagePath)
    ) {
      return json({ error: "Invalid image storage path." }, 422);
    }
    if (
      image.thumbnailPath !== undefined &&
      (image.storagePath === undefined ||
        !isClosetImageThumbnailPath(
          userId,
          id,
          kind,
          image.storagePath,
          image.thumbnailPath
        ))
    ) {
      return json({ error: "Invalid image storage path." }, 422);
    }
  }

  // Snapshot the owned item with its photo / measurement rows so a failed
  // child write can be rolled back instead of leaving a partial save behind.
  const { data: beforeData, error: loadError } = await supabase
    .from("wardrobe_items")
    .select("*, item_images(*), garment_measurements(*)")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (loadError) {
    return json({ error: loadError.message }, 500);
  }
  if (!beforeData) {
    return json({ error: "Not found" }, 404);
  }

  const before = beforeData as Row;
  const beforeImages = rows(before.item_images);
  const beforeMeasurements = rows(before.garment_measurements);
  const primaryRow =
    beforeImages.find((image) => image.is_primary === true) ?? null;
  const tagRow =
    beforeImages.find((image) => image.is_primary !== true) ?? null;
  const measurementRow = beforeMeasurements[0] ?? null;
  const beforeName = typeof before.name === "string" ? before.name : "piece";

  const oldStoragePaths = collectClosetRowStoragePaths([before], userId);
  const oldStoragePathSet = new Set(oldStoragePaths);
  const inputStoragePaths = collectClosetInputStoragePaths(
    [input.primaryImage, input.tagImage],
    userId
  );
  // Objects uploaded for this save (not already referenced by the snapshot).
  const stagedStoragePaths = inputStoragePaths.filter(
    (path) => !oldStoragePathSet.has(path)
  );
  if (stagedStoragePaths.length > 0) {
    const existingUploads = await existingClosetStoragePaths(
      supabase,
      stagedStoragePaths
    );
    if (!existingUploads) {
      return json(
        { error: "We couldn't verify the uploaded photos right now." },
        500
      );
    }
    if (stagedStoragePaths.some((path) => !existingUploads.has(path))) {
      return json(
        {
          error: "One of the photos didn't finish uploading. Please try again.",
        },
        422
      );
    }
  }

  async function rollback(): Promise<boolean> {
    const { error: itemError } = await supabase
      .from("wardrobe_items")
      .update(pick(before, ITEM_SNAPSHOT_COLUMNS))
      .eq("id", id)
      .eq("user_id", userId);
    if (itemError) return false;

    const { error: clearImagesError } = await supabase
      .from("item_images")
      .delete()
      .eq("item_id", id)
      .eq("user_id", userId);
    if (clearImagesError) return false;
    if (beforeImages.length > 0) {
      const { error: restoreImagesError } = await supabase
        .from("item_images")
        .insert(beforeImages.map((row) => pick(row, IMAGE_SNAPSHOT_COLUMNS)));
      if (restoreImagesError) return false;
    }

    const { error: clearMeasurementsError } = await supabase
      .from("garment_measurements")
      .delete()
      .eq("item_id", id)
      .eq("user_id", userId);
    if (clearMeasurementsError) return false;
    if (beforeMeasurements.length > 0) {
      const { error: restoreMeasurementsError } = await supabase
        .from("garment_measurements")
        .insert(
          beforeMeasurements.map((row) =>
            pick(row, MEASUREMENT_SNAPSHOT_COLUMNS)
          )
        );
      if (restoreMeasurementsError) return false;
    }

    // The snapshot is intact again, so staged uploads have no DB references.
    await removeUnreferencedClosetStoragePaths(
      supabase,
      userId,
      stagedStoragePaths
    );
    return true;
  }

  const now = new Date().toISOString();
  const itemUpdate: Row = { updated_at: now };

  if (input.name !== undefined) itemUpdate.name = input.name;
  if (input.category !== undefined) itemUpdate.category = input.category;
  if (input.subcategory !== undefined)
    itemUpdate.subcategory = input.subcategory;
  if (input.color !== undefined) itemUpdate.color = input.color;
  if (input.brand !== undefined) itemUpdate.brand = input.brand;
  if (input.size !== undefined) itemUpdate.size = input.size;
  if (input.fit !== undefined) itemUpdate.fit = input.fit;
  if (input.fabric !== undefined) itemUpdate.fabric = input.fabric;
  if (input.seasons !== undefined) itemUpdate.seasons = input.seasons;
  if (input.styleTags !== undefined)
    itemUpdate.style_tags = input.styleTags;
  if (input.formality !== undefined) itemUpdate.formality = input.formality;
  if (input.imageUrl !== undefined) itemUpdate.image_url = input.imageUrl;
  if (input.imageAlt !== undefined) itemUpdate.image_alt = input.imageAlt;
  if (input.favorite !== undefined) itemUpdate.favorite = input.favorite;
  if (input.primaryImage) {
    const primaryPrivate =
      input.primaryImage.storagePath !== undefined &&
      isOwnedClosetStoragePath(userId, input.primaryImage.storagePath);
    itemUpdate.image_url = primaryPrivate
      ? ""
      : (input.primaryImage.url ?? "");
    if (input.primaryImage.alt !== undefined) {
      itemUpdate.image_alt = input.primaryImage.alt;
    }
  }
  if (input.status !== undefined) {
    itemUpdate.status = input.status;
    if (input.status === "archived") {
      itemUpdate.archived_at =
        before.status === "archived" && typeof before.archived_at === "string"
          ? before.archived_at
          : now;
    } else {
      itemUpdate.archived_at = null;
    }
  }

  const { error: updateError } = await supabase
    .from("wardrobe_items")
    .update(itemUpdate)
    .eq("id", id)
    .eq("user_id", userId);

  if (updateError) {
    return json({ error: updateError.message }, 500);
  }

  /**
   * Builds the column values for a primary/tag image row. Private Storage
   * images keep their owner-scoped paths, blank the stored URL column, and
   * refresh thumbnail metadata; legacy/sample images fall back to a `local/`
   * storage path plus their stored URL.
   */
  function buildImageValues(
    image: NonNullable<typeof input.primaryImage>,
    existingRow: Row | null,
    kind: "primary" | "tag",
    fallbackAlt: string
  ): Row {
    const privateBacked =
      image.storagePath !== undefined &&
      isOwnedClosetStoragePath(userId, image.storagePath);
    const pathChanged =
      privateBacked &&
      (!existingRow || image.storagePath !== existingRow.storage_path);
    const values: Row = {
      url: privateBacked ? "" : (image.url ?? ""),
      alt:
        image.alt ??
        (typeof existingRow?.alt === "string" && existingRow.alt
          ? existingRow.alt
          : fallbackAlt),
      width:
        image.width !== undefined
          ? image.width
          : ((existingRow?.width as number | null | undefined) ?? null),
      height:
        image.height !== undefined
          ? image.height
          : ((existingRow?.height as number | null | undefined) ?? null),
    };

    if (privateBacked) {
      values.storage_path = image.storagePath;
      if (image.thumbnailPath !== undefined) {
        values.thumbnail_path = image.thumbnailPath;
      } else if (pathChanged) {
        values.thumbnail_path = null;
      }
      if (image.thumbnailWidth !== undefined) {
        values.thumbnail_width = image.thumbnailWidth;
      } else if (pathChanged) {
        values.thumbnail_width = null;
      }
      if (image.thumbnailHeight !== undefined) {
        values.thumbnail_height = image.thumbnailHeight;
      } else if (pathChanged) {
        values.thumbnail_height = null;
      }
    } else {
      values.storage_path = `local/${id}/${kind}`;
      values.thumbnail_path = null;
      values.thumbnail_width = null;
      values.thumbnail_height = null;
    }

    return values;
  }

  async function syncRelations(): Promise<string | null> {
    // Primary photo row
    if (input.primaryImage) {
      const primaryInput = input.primaryImage;
      const primaryAlt =
        primaryInput.alt ??
        input.imageAlt ??
        (typeof before.image_alt === "string" ? before.image_alt : "");
      if (primaryRow) {
        const imageUpdate = buildImageValues(
          primaryInput,
          primaryRow,
          "primary",
          primaryAlt
        );
        const { error } = await supabase
          .from("item_images")
          .update(imageUpdate)
          .eq("id", primaryRow.id)
          .eq("user_id", userId);
        if (error) return `Could not save the primary photo: ${error.message}`;
      } else {
        const imageInsert = buildImageValues(
          primaryInput,
          null,
          "primary",
          primaryAlt ||
            (typeof before.image_alt === "string" ? before.image_alt : "")
        );
        const { error } = await supabase.from("item_images").insert({
          user_id: userId,
          item_id: id,
          ...imageInsert,
          is_primary: true,
          created_at: now,
        });
        if (error) return `Could not save the primary photo: ${error.message}`;
      }
    } else if (input.imageUrl !== undefined || input.imageAlt !== undefined) {
      // Keep legacy imageUrl/imageAlt callers aligned with the image row.
      if (primaryRow) {
        const imageUpdate: Row = {};
        if (input.imageUrl !== undefined) imageUpdate.url = input.imageUrl;
        if (input.imageAlt !== undefined) imageUpdate.alt = input.imageAlt;
        if (Object.keys(imageUpdate).length > 0) {
          const { error } = await supabase
            .from("item_images")
            .update(imageUpdate)
            .eq("id", primaryRow.id)
            .eq("user_id", userId);
          if (error) {
            return `Could not update the primary photo: ${error.message}`;
          }
        }
      } else if (input.imageUrl !== undefined) {
        const { error } = await supabase.from("item_images").insert({
          user_id: userId,
          item_id: id,
          storage_path: `local/${id}/primary`,
          url: input.imageUrl,
          alt:
            input.imageAlt ??
            (typeof before.image_alt === "string" ? before.image_alt : ""),
          is_primary: true,
          width: null,
          height: null,
          created_at: now,
        });
        if (error) return `Could not save the primary photo: ${error.message}`;
      }
    }

    // Optional tag / care-label photo
    if (input.tagImage === null) {
      const { error } = await supabase
        .from("item_images")
        .delete()
        .eq("item_id", id)
        .eq("user_id", userId)
        .eq("is_primary", false);
      if (error) return `Could not remove the label photo: ${error.message}`;
    } else if (input.tagImage) {
      const tagInput = input.tagImage;
      const tagAlt =
        tagInput.alt ??
        (typeof tagRow?.alt === "string" && tagRow.alt
          ? tagRow.alt
          : `Care label photo for ${beforeName}`);
      if (tagRow) {
        const imageUpdate = buildImageValues(
          tagInput,
          tagRow,
          "tag",
          tagAlt
        );
        const { error } = await supabase
          .from("item_images")
          .update(imageUpdate)
          .eq("id", tagRow.id)
          .eq("user_id", userId);
        if (error) return `Could not save the label photo: ${error.message}`;
      } else {
        const imageInsert = buildImageValues(tagInput, null, "tag", tagAlt);
        const { error } = await supabase.from("item_images").insert({
          user_id: userId,
          item_id: id,
          ...imageInsert,
          is_primary: false,
          created_at: now,
        });
        if (error) return `Could not save the label photo: ${error.message}`;
      }
    }

    // Garment measurement record
    if (input.garmentMeasurement === null) {
      const { error } = await supabase
        .from("garment_measurements")
        .delete()
        .eq("item_id", id)
        .eq("user_id", userId);
      if (error) return `Could not remove garment measurements: ${error.message}`;
    } else if (input.garmentMeasurement) {
      const measurementInput = input.garmentMeasurement;
      const measurementData: Row = {
        unit: measurementInput.unit,
        chest: measurementInput.chest ?? null,
        waist: measurementInput.waist ?? null,
        length: measurementInput.length ?? null,
        inseam: measurementInput.inseam ?? null,
        sleeve: measurementInput.sleeve ?? null,
        shoulder: measurementInput.shoulder ?? null,
        notes: measurementInput.notes ?? null,
      };
      if (measurementRow) {
        const { error } = await supabase
          .from("garment_measurements")
          .update(measurementData)
          .eq("id", measurementRow.id)
          .eq("user_id", userId);
        if (error) {
          return `Could not save garment measurements: ${error.message}`;
        }
      } else {
        const { error } = await supabase.from("garment_measurements").insert({
          user_id: userId,
          item_id: id,
          ...measurementData,
          created_at: now,
        });
        if (error) {
          return `Could not save garment measurements: ${error.message}`;
        }
      }
    }

    return null;
  }

  const relationError = await syncRelations();
  if (relationError) {
    const rolledBack = await rollback();
    return json(
      {
        error: rolledBack
          ? relationError
          : `${relationError} Some changes may not have been rolled back.`,
        rolledBack,
      },
      500
    );
  }

  const { data: finalItem, error: finalError } = await supabase
    .from("wardrobe_items")
    .select("*, item_images(*), garment_measurements(*)")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (finalError || !finalItem) {
    return json(
      { error: finalError?.message ?? "Saved item could not be reloaded." },
      500
    );
  }

  // Remove replaced/removed private objects only after the database points at
  // the new set. Unsaved staged objects were already removed during rollback.
  const finalStoragePathSet = new Set(
    collectClosetRowStoragePaths([finalItem], userId)
  );
  const staleStoragePaths = oldStoragePaths.filter(
    (path) => !finalStoragePathSet.has(path)
  );
  if (staleStoragePaths.length > 0) {
    await removeClosetStoragePaths(supabase, staleStoragePaths);
  }

  const [signedItem] = await withSignedClosetRows(supabase, [
    finalItem as Row,
  ]);
  return json({ item: signedItem }, 200);
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const userId = user.id;

  const { id } = await params;
  const permanent =
    new URL(request.url).searchParams.get("permanent") === "true";

  if (permanent) {
    const { data: existing, error: fetchError } = await supabase
      .from("wardrobe_items")
      .select("id, status, item_images(storage_path, thumbnail_path)")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (fetchError) {
      return json({ error: fetchError.message }, 500);
    }

    if (!existing) {
      return json({ error: "Not found" }, 404);
    }

    if (existing.status !== "archived") {
      return json(
        { error: "Archive the item before deleting it permanently." },
        409
      );
    }

    const storagePaths = collectClosetRowStoragePaths([existing], userId);

    const { error: deleteError } = await supabase
      .from("wardrobe_items")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);

    if (deleteError) {
      return json({ error: deleteError.message }, 500);
    }

    if (storagePaths.length > 0) {
      await removeUnreferencedClosetStoragePaths(
        supabase,
        userId,
        storagePaths
      );
    }

    return json({ deleted: true, id }, 200);
  }

  const now = new Date().toISOString();

  const { data, error } = await supabase
    .from("wardrobe_items")
    .update({
      status: "archived",
      archived_at: now,
      updated_at: now,
    })
    .eq("id", id)
    .eq("user_id", userId)
    .select("*, item_images(*), garment_measurements(*)")
    .maybeSingle();

  if (error) {
    return json({ error: error.message }, 500);
  }

  if (!data) {
    return json({ error: "Not found" }, 404);
  }

  const [signedItem] = await withSignedClosetRows(supabase, [data as Row]);
  return json({ item: signedItem, archived: true }, 200);
}
