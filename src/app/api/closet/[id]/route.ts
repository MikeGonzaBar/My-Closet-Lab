import { createClient } from "@/lib/supabase/server";
import { z } from "zod";

const updateWardrobeItemSchema = z.object({
  name: z.string().min(1).optional(),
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
  subcategory: z.string().optional(),
  color: z.string().optional(),
  brand: z.string().optional(),
  size: z.string().optional(),
  fit: z.string().optional(),
  fabric: z.string().optional(),
  seasons: z.array(z.enum(["spring", "summer", "fall", "winter"])).optional(),
  styleTags: z.array(z.string()).optional(),
  formality: z.enum(["casual", "smart-casual", "formal"]).optional(),
  status: z
    .enum(["available", "laundry", "repair", "packed", "archived"])
    .optional(),
  imageUrl: z.string().optional(),
  imageAlt: z.string().optional(),
  favorite: z.boolean().optional(),
});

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
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { id } = await params;

  const { data, error } = await supabase
    .from("wardrobe_items")
    .select("*, item_images(*), garment_measurements(*)")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!data) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ item: data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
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
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { id } = await params;
  const body = await request.json();
  const parsed = updateWardrobeItemSchema.safeParse(body);

  if (!parsed.success) {
    return new Response(JSON.stringify({ error: parsed.error.flatten() }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
  }

  const updateData: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (parsed.data.name !== undefined) updateData.name = parsed.data.name;
  if (parsed.data.category !== undefined)
    updateData.category = parsed.data.category;
  if (parsed.data.subcategory !== undefined)
    updateData.subcategory = parsed.data.subcategory;
  if (parsed.data.color !== undefined) updateData.color = parsed.data.color;
  if (parsed.data.brand !== undefined) updateData.brand = parsed.data.brand;
  if (parsed.data.size !== undefined) updateData.size = parsed.data.size;
  if (parsed.data.fit !== undefined) updateData.fit = parsed.data.fit;
  if (parsed.data.fabric !== undefined) updateData.fabric = parsed.data.fabric;
  if (parsed.data.seasons !== undefined)
    updateData.seasons = parsed.data.seasons;
  if (parsed.data.styleTags !== undefined)
    updateData.style_tags = parsed.data.styleTags;
  if (parsed.data.formality !== undefined)
    updateData.formality = parsed.data.formality;
  if (parsed.data.status !== undefined) {
    updateData.status = parsed.data.status;
    if (parsed.data.status === "archived") {
      updateData.archived_at = new Date().toISOString();
    } else if (parsed.data.status === "available") {
      updateData.archived_at = null;
    }
  }
  if (parsed.data.imageUrl !== undefined)
    updateData.image_url = parsed.data.imageUrl;
  if (parsed.data.imageAlt !== undefined)
    updateData.image_alt = parsed.data.imageAlt;
  if (parsed.data.favorite !== undefined)
    updateData.favorite = parsed.data.favorite;

  const { data, error } = await supabase
    .from("wardrobe_items")
    .update(updateData)
    .eq("id", id)
    .eq("user_id", user.id)
    .select()
    .single();

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!data) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ item: data }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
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
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { id } = await params;

  const { data, error } = await supabase
    .from("wardrobe_items")
    .update({
      status: "archived",
      archived_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id)
    .select()
    .single();

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!data) {
    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ item: data, archived: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}