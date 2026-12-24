import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const insertWardrobeItemSchema = z.object({
  name: z.string().min(1, "Name is required"),
  category: z.enum([
    "tops",
    "bottoms",
    "outerwear",
    "footwear",
    "one-piece",
    "accessories",
    "base-layers",
  ]),
  subcategory: z.string().optional(),
  color: z.string().optional(),
  brand: z.string().optional(),
  size: z.string().optional(),
  fit: z.string().optional(),
  fabric: z.string().optional(),
  seasons: z
    .array(
      z.enum(["spring", "summer", "fall", "winter"])
    )
    .optional(),
  styleTags: z.array(z.string()).optional(),
  formality: z.enum(["casual", "smart-casual", "formal"]).optional(),
  status: z
    .enum(["available", "laundry", "repair", "packed", "archived"])
    .optional(),
  imageUrl: z.string().optional(),
  imageAlt: z.string().optional(),
  favorite: z.boolean().optional(),
});

const listSchema = z.object({
  category: z
    .enum([
      "tops",
      "bottoms",
      "outerwear",
      "footwear",
      "one-piece",
      "accessories",
      "base-layers",
    ])
    .optional(),
  availability: z
    .enum(["all", "available", "laundry", "repair", "packed", "archived"])
    .optional(),
  sort: z.enum(["recent", "most-worn", "least-worn"]).optional(),
  query: z.string().optional(),
});

interface WardrobeItemRow {
  id: string;
  user_id: string;
  name: string;
  category: string;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fit: string;
  fabric: string;
  seasons: string[];
  style_tags: string[];
  formality: string;
  status: string;
  image_url: string;
  image_alt: string;
  favorite: boolean;
  wear_count: number;
  last_worn_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  item_images: unknown;
  garment_measurements: unknown;
}

export async function GET(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const url = new URL(request.url);
  const parsed = listSchema.safeParse({
    category: url.searchParams.get("category") || undefined,
    availability: url.searchParams.get("availability") || undefined,
    sort: url.searchParams.get("sort") || undefined,
    query: url.searchParams.get("query") || undefined,
  });

  if (!parsed.success) {
    return new Response(JSON.stringify({ error: parsed.error.flatten() }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
  }

  let query = supabase
    .from("wardrobe_items")
    .select(
      "*, item_images(*), garment_measurements(*)"
    )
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
  if (parsed.data.query) {
    query = query.ilike("name", `%${parsed.data.query}%`);
  }

  const { data, error } = await query;

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Apply search across brand/color/etc. server-side (PostgREST ilike on name only).
  let items = data ?? [];
  if (parsed.data.query) {
    const q = parsed.data.query.toLowerCase();
    items = items.filter(
      (item: WardrobeItemRow) =>
        [item.brand, item.color, item.subcategory, item.fit, item.size, item.fabric]
          .join(" ")
          .toLowerCase()
          .includes(q) ||
        item.name.toLowerCase().includes(q)
    );
  }

  // Sort server-side if not already ordered by created_at
  if (parsed.data.sort) {
    items = [...items].sort((a: WardrobeItemRow, b: WardrobeItemRow) => {
      if (parsed.data!.sort === "most-worn") {
        return (b.wear_count ?? 0) - (a.wear_count ?? 0) || b.created_at.localeCompare(a.created_at);
      }
      if (parsed.data!.sort === "least-worn") {
        return (a.wear_count ?? 0) - (b.wear_count ?? 0) || a.name.localeCompare(b.name);
      }
      return b.created_at.localeCompare(a.created_at);
    });
  }

  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const body = await request.json();
  const parsed = insertWardrobeItemSchema.safeParse(body);

  if (!parsed.success) {
    return new Response(JSON.stringify({ error: parsed.error.flatten() }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
  }

  const now = new Date().toISOString();
  const {
    data: item,
    error: itemError,
  } = await supabase
    .from("wardrobe_items")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      category: parsed.data.category,
      subcategory: parsed.data.subcategory ?? "",
      color: parsed.data.color ?? "",
      brand: parsed.data.brand ?? "",
      size: parsed.data.size ?? "",
      fit: parsed.data.fit ?? "",
      fabric: parsed.data.fabric ?? "",
      seasons: parsed.data.seasons ?? [],
      style_tags: parsed.data.styleTags ?? [],
      formality: parsed.data.formality ?? "casual",
      status: parsed.data.status ?? "available",
      image_url: parsed.data.imageUrl ?? "",
      image_alt: parsed.data.imageAlt ?? "",
      favorite: parsed.data.favorite ?? false,
      wear_count: 0,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (itemError) {
    return new Response(JSON.stringify({ error: itemError.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ item }), {
    status: 201,
    headers: { "Content-Type": "application/json" },
  });
}