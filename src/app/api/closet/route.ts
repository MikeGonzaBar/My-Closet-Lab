import { createClient } from "@/lib/supabase/server";
import {
  createWardrobeItemSchema,
  listClosetQuerySchema,
} from "@/features/closet/validation";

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
  let items = data ?? [];
  const search = parsed.data.query?.trim().toLowerCase();
  if (search) {
    items = items.filter((row: Record<string, unknown>) => {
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
    items = [...items].sort(
      (a: Record<string, unknown>, b: Record<string, unknown>) => {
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
      }
    );
  }

  return json({ items }, 200);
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
  const itemId = crypto.randomUUID();
  const status = input.status ?? "available";
  const primary = input.primaryImage;
  const tag = input.tagImage ?? null;
  const garmentMeasurement = input.garmentMeasurement ?? null;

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
    image_url: primary?.url ?? input.imageUrl ?? "",
    image_alt: primary?.alt ?? input.imageAlt ?? "",
    favorite: input.favorite ?? false,
    wear_count: 0,
    last_worn_at: null,
    archived_at: status === "archived" ? now : null,
    created_at: now,
    updated_at: now,
  };

  const imageRows: Record<string, unknown>[] = [];
  if (primary) {
    imageRows.push({
      user_id: userId,
      item_id: itemId,
      storage_path: primary.storagePath ?? `local/${itemId}/primary`,
      url: primary.url,
      alt: primary.alt ?? input.imageAlt ?? input.name,
      is_primary: true,
      width: primary.width ?? null,
      height: primary.height ?? null,
      created_at: now,
    });
  }
  if (tag) {
    imageRows.push({
      user_id: userId,
      item_id: itemId,
      storage_path: tag.storagePath ?? `local/${itemId}/tag`,
      url: tag.url,
      alt: tag.alt ?? `Care label photo for ${input.name}`,
      is_primary: false,
      width: tag.width ?? null,
      height: tag.height ?? null,
      created_at: now,
    });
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
  // deletes the newly created item (cascading to any rows already written) so
  // the UI never reports a partially saved piece as a success.
  async function rollbackCreate(): Promise<boolean> {
    const { error: rollbackError } = await supabase
      .from("wardrobe_items")
      .delete()
      .eq("id", itemId)
      .eq("user_id", userId);
    return !rollbackError;
  }

  const { data: insertedItem, error: itemError } = await supabase
    .from("wardrobe_items")
    .insert(insertRow)
    .select()
    .single();

  if (itemError || !insertedItem) {
    return json(
      { error: `Could not save item: ${itemError?.message ?? "unknown error"}` },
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

  return json(
    {
      item: {
        ...insertedItem,
        item_images: insertedImages,
        garment_measurements: insertedMeasurements,
      },
    },
    201
  );
}
