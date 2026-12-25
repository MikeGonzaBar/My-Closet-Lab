import { createClient } from "@/lib/supabase/server";
import {
  createWardrobeItemSchema,
  listClosetQuerySchema,
} from "@/features/closet/validation";
import {
  collectClosetInputStoragePaths,
  existingClosetStoragePaths,
  isOwnedClosetStoragePath,
  removeUnreferencedClosetStoragePaths,
  withSignedClosetRows,
} from "@/lib/storage/closet-images";
import {
  isClosetImageStoragePath,
  isClosetImageThumbnailPath,
} from "@/lib/storage/closet-paths";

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

export async function GET(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return json({ error: "Unauthorized" }, 401);
  }

  const url = new URL(request.url);
  const parsed = listClosetQuerySchema.safeParse({
    category: url.searchParams.get("category") || undefined,
    availability: url.searchParams.get("availability") || undefined,
    sort: url.searchParams.get("sort") || undefined,
    query: url.searchParams.get("query") || undefined,
  });

  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  let query = supabase
    .from("wardrobe_items")
    .select("*, item_images(*), garment_measurements(*)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (parsed.data.category) {
    query = query.eq("category", parsed.data.category);
  }
  if (parsed.data.availability) {
    if (parsed.data.availability === "all") {
      query = query.neq("status", "archived");
    } else {
      query = query.eq("status", parsed.data.availability);
    }
  }

  const { data, error } = await query;

  if (error) {
    return json({ error: error.message }, 500);
  }

  // Search runs in JS so every descriptive field (brand, color, fabric, fit,
  // size, subcategory, name) is matched consistently without PostgREST filter
  // syntax leaking user input.
  let items = (data ?? []) as Record<string, unknown>[];
  const search = parsed.data.query?.trim().toLowerCase();
  if (search) {
    items = items.filter((row) => {
      const haystack = [
        row.name,
        row.brand,
        row.color,
        row.fabric,
        row.subcategory,
        row.fit,
        row.size,
      ]
        .filter((value): value is string => typeof value === "string")
        .join(" ")
        .toLowerCase();
      return haystack.includes(search);
    });
  }

  if (parsed.data.sort) {
    const sort = parsed.data.sort;
    items = [...items].sort((a, b) => {
      const aCount = typeof a.wear_count === "number" ? a.wear_count : 0;
      const bCount = typeof b.wear_count === "number" ? b.wear_count : 0;
      const aCreated = typeof a.created_at === "string" ? a.created_at : "";
      const bCreated = typeof b.created_at === "string" ? b.created_at : "";
      if (sort === "most-worn") {
        return bCount - aCount || bCreated.localeCompare(aCreated);
      }
      if (sort === "least-worn") {
        const aName = typeof a.name === "string" ? a.name : "";
        const bName = typeof b.name === "string" ? b.name : "";
        return aCount - bCount || aName.localeCompare(bName);
      }
      return bCreated.localeCompare(aCreated);
    });
  }

  // Storage-backed image rows are returned with short-lived signed URLs; the
  // stored private paths themselves are never exposed as public URLs.
  const signedItems = await withSignedClosetRows(supabase, items);
  return json({ items: signedItems }, 200);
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

  const body = await readJsonBody(request);
  if (body === null) {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const parsed = createWardrobeItemSchema.safeParse(body);
  if (!parsed.success) {
    return json({ error: parsed.error.flatten() }, 422);
  }

  const userId = user.id;
  const input = parsed.data;
  const now = new Date().toISOString();
  const itemId = input.id ?? crypto.randomUUID();
  const status = input.status ?? "available";
  const primary = input.primaryImage;
  const tag = input.tagImage ?? null;
  const garmentMeasurement = input.garmentMeasurement ?? null;

  // Claiming an existing item id must fail before any Storage cleanup so a
  // crafted retry can never prune the original item's media.
  const { data: existingItem, error: existingError } = await supabase
    .from("wardrobe_items")
    .select("id")
    .eq("id", itemId)
    .maybeSingle();
  if (existingError) {
    return json({ error: "We couldn't check that item id right now." }, 500);
  }
  if (existingItem) {
    return json({ error: "An item with that id already exists." }, 409);
  }

  // Private upload paths must live in this item's own Storage folder for the
  // matching primary/tag kind, with a matching thumbnail sibling. This stops
  // saves from attaching (and later pruning) another item's media.
  for (const [kind, image] of [
    ["primary", primary],
    ["tag", tag],
  ] as const) {
    if (!image) continue;
    if (
      image.storagePath !== undefined &&
      !isClosetImageStoragePath(userId, itemId, kind, image.storagePath)
    ) {
      return json({ error: "Invalid image storage path." }, 422);
    }
    if (
      image.thumbnailPath !== undefined &&
      (image.storagePath === undefined ||
        !isClosetImageThumbnailPath(
          userId,
          itemId,
          kind,
          image.storagePath,
          image.thumbnailPath
        ))
    ) {
      return json({ error: "Invalid image storage path." }, 422);
    }
  }

  const uploadedPaths = collectClosetInputStoragePaths([primary, tag], userId);
  const existingUploads = await existingClosetStoragePaths(
    supabase,
    uploadedPaths
  );
  if (!existingUploads) {
    return json({ error: "We couldn't verify the uploaded photos right now." }, 500);
  }
  if (uploadedPaths.some((path) => !existingUploads.has(path))) {
    return json(
      { error: "One of the photos didn't finish uploading. Please try again." },
      422
    );
  }

  const primaryStorageBacked = Boolean(
    primary &&
      primary.storagePath !== undefined &&
      isOwnedClosetStoragePath(userId, primary.storagePath)
  );

  const insertRow: Record<string, unknown> = {
    id: itemId,
    user_id: userId,
    name: input.name,
    category: input.category,
    subcategory: input.subcategory ?? "",
    color: input.color ?? "",
    brand: input.brand ?? "",
    size: input.size ?? "",
    fit: input.fit ?? "",
    fabric: input.fabric ?? "",
    seasons: input.seasons ?? [],
    style_tags: input.styleTags ?? [],
    formality: input.formality ?? "casual",
    status,
    image_url: primary
      ? primaryStorageBacked
        ? ""
        : (primary.url ?? "")
      : (input.imageUrl ?? ""),
    image_alt: primary?.alt ?? input.imageAlt ?? "",
    favorite: input.favorite ?? false,
    wear_count: 0,
    last_worn_at: null,
    archived_at: status === "archived" ? now : null,
    created_at: now,
    updated_at: now,
  };

  function buildImageRow(
    image: NonNullable<typeof primary>,
    isPrimary: boolean,
    fallbackStoragePath: string,
    fallbackAlt: string
  ): Record<string, unknown> {
    const storageBacked = isOwnedClosetStoragePath(userId, image.storagePath);
    return {
      user_id: userId,
      item_id: itemId,
      storage_path: storageBacked ? image.storagePath : fallbackStoragePath,
      thumbnail_path: storageBacked ? (image.thumbnailPath ?? null) : null,
      url: storageBacked ? "" : (image.url ?? ""),
      alt: image.alt ?? fallbackAlt,
      is_primary: isPrimary,
      width: image.width ?? null,
      height: image.height ?? null,
      thumbnail_width: storageBacked ? (image.thumbnailWidth ?? null) : null,
      thumbnail_height: storageBacked ? (image.thumbnailHeight ?? null) : null,
      created_at: now,
    };
  }

  const imageRows: Record<string, unknown>[] = [];
  if (primary) {
    imageRows.push(
      buildImageRow(
        primary,
        true,
        `local/${itemId}/primary`,
        input.imageAlt ?? input.name
      )
    );
  }
  if (tag) {
    imageRows.push(
      buildImageRow(
        tag,
        false,
        `local/${itemId}/tag`,
        `Care label photo for ${input.name}`
      )
    );
  }

  const measurementRow: Record<string, unknown> | null = garmentMeasurement
    ? {
        user_id: userId,
        item_id: itemId,
        unit: garmentMeasurement.unit,
        chest: garmentMeasurement.chest ?? null,
        waist: garmentMeasurement.waist ?? null,
        length: garmentMeasurement.length ?? null,
        inseam: garmentMeasurement.inseam ?? null,
        sleeve: garmentMeasurement.sleeve ?? null,
        shoulder: garmentMeasurement.shoulder ?? null,
        notes: garmentMeasurement.notes ?? null,
        created_at: now,
      }
    : null;

  // Deterministic multi-step write with compensation: a failed child insert
  // deletes the newly created item (cascading to any rows already written) and
  // removes any Storage objects uploaded for this save, so the UI never reports
  // a partially saved piece as a success.
  async function rollbackCreate(): Promise<boolean> {
    const { error: rollbackError } = await supabase
      .from("wardrobe_items")
      .delete()
      .eq("id", itemId)
      .eq("user_id", userId);
    if (rollbackError) return false;
    await removeUnreferencedClosetStoragePaths(supabase, userId, uploadedPaths);
    return true;
  }

  const { data: insertedItem, error: itemError } = await supabase
    .from("wardrobe_items")
    .insert(insertRow)
    .select()
    .single();

  if (itemError || !insertedItem) {
    await removeUnreferencedClosetStoragePaths(supabase, userId, uploadedPaths);
    return json(
      {
        error: `Could not save item: ${itemError?.message ?? "unknown error"}`,
        rolledBack: true,
      },
      500
    );
  }

  let insertedImages: unknown[] = [];
  if (imageRows.length > 0) {
    const { data: images, error: imagesError } = await supabase
      .from("item_images")
      .insert(imageRows)
      .select();
    if (imagesError) {
      const rolledBack = await rollbackCreate();
      return json(
        {
          error: `Could not save item photos: ${imagesError.message}${
            rolledBack ? "" : " Some changes may not have been rolled back."
          }`,
          rolledBack,
        },
        500
      );
    }
    insertedImages = images ?? [];
  }

  let insertedMeasurements: unknown[] = [];
  if (measurementRow) {
    const { data: measurements, error: measurementError } = await supabase
      .from("garment_measurements")
      .insert(measurementRow)
      .select();
    if (measurementError) {
      const rolledBack = await rollbackCreate();
      return json(
        {
          error: `Could not save garment measurements: ${measurementError.message}${
            rolledBack ? "" : " Some changes may not have been rolled back."
          }`,
          rolledBack,
        },
        500
      );
    }
    insertedMeasurements = measurements ?? [];
  }

  const [signedItem] = await withSignedClosetRows(supabase, [
    {
      ...(insertedItem as Record<string, unknown>),
      item_images: insertedImages,
      garment_measurements: insertedMeasurements,
    },
  ]);

  return json({ item: signedItem }, 201);
}
