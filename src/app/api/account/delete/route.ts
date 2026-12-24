import { createClient } from "@/lib/supabase/server";

export async function POST() {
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

  // Delete owned data in dependency order. RLS ensures only the
  // authenticated user's rows are affected.
  const [measurementsError, preferencesError, profileError] =
    await Promise.all([
      supabase
        .from("body_measurements")
        .delete()
        .eq("user_id", user.id)
        .then((r) => r.error),
      supabase.from("style_preferences").delete().eq("user_id", user.id).then((r) => r.error),
      supabase.from("profiles").delete().eq("id", user.id).then((r) => r.error),
    ]);

  const error = measurementsError || preferencesError || profileError;

  if (error) {
    return new Response(
      JSON.stringify({ error: `Deletion failed: ${error.message}` }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  return new Response(
    JSON.stringify({ success: true, message: "Account data deleted." }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}