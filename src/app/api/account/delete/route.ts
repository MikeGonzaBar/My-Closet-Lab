import {
  listOwnedClosetStoragePaths,
  removeClosetStoragePaths,
} from "@/lib/storage/closet-images";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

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

const OWNED_TABLES = [
  { table: "saved_inspiration", column: "user_id" },
  { table: "outfit_feedback", column: "user_id" },
  { table: "item_events", column: "user_id" },
  { table: "outfit_items", column: "user_id" },
  { table: "outfits", column: "user_id" },
  { table: "occasion_requests", column: "user_id" },
  { table: "recommendation_batches", column: "user_id" },
  { table: "garment_measurements", column: "user_id" },
  { table: "item_images", column: "user_id" },
  { table: "wardrobe_items", column: "user_id" },
  { table: "body_measurements", column: "user_id" },
  { table: "style_preferences", column: "user_id" },
  { table: "profiles", column: "id" },
] as const;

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
  const confirmation =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { confirmation?: unknown }).confirmation
      : undefined;

  if (confirmation !== "DELETE") {
    return json(
      { error: 'Type "DELETE" to confirm account deletion.' },
      400
    );
  }

  const userId = user.id;

  // Delete private media before rows so a Storage failure never leaves
  // orphaned objects behind a closed account. Both steps are owner-scoped.
  const mediaPaths = await listOwnedClosetStoragePaths(supabase, userId);
  if (!mediaPaths) {
    return json(
      { error: "Could not load your photos for deletion. Nothing was deleted." },
      500
    );
  }

  if (mediaPaths.length > 0) {
    const removed = await removeClosetStoragePaths(supabase, mediaPaths);
    if (!removed) {
      return json(
        {
          error:
            "Could not delete all of your photos. Your account was not closed; please try again.",
        },
        500
      );
    }
  }

  // Delete owned rows in dependency order (RLS also limits each statement to
  // the authenticated user). A failure stops before closing the sign-in
  // account so the user can retry without an orphaned auth user.
  for (const { table, column } of OWNED_TABLES) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq(column, userId);
    if (error) {
      return json(
        {
          error: `Could not delete your account data (${table}): ${error.message}`,
        },
        500
      );
    }
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return json(
      {
        error:
          "Your data was cleared, but your sign-in account could not be closed because server credentials are missing.",
      },
      500
    );
  }

  const { error: deleteUserError } = await admin.auth.admin.deleteUser(userId);
  if (deleteUserError) {
    return json(
      {
        error: `Your data was cleared, but your sign-in account could not be closed: ${deleteUserError.message}`,
      },
      500
    );
  }

  // Clear the now-deleted session cookies on the response.
  try {
    await supabase.auth.signOut();
  } catch {
    // Session cookies are also cleared client-side after a successful response.
  }

  return json({ success: true, message: "Account deleted." }, 200);
}
