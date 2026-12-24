import { createClient } from "@/lib/supabase/server";

export async function GET() {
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

  const [profile, preferences, measurements] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single(),
    supabase.from("style_preferences").select("*").eq("user_id", user.id).single(),
    supabase
      .from("body_measurements")
      .select("*")
      .eq("user_id", user.id)
      .order("recorded_at", { ascending: false }),
  ]);

  const bundle = {
    exportedAt: new Date().toISOString(),
    userId: user.id,
    profile: profile.error ? null : profile.data,
    preferences: preferences.error ? null : preferences.data,
    measurements: measurements.error ? null : measurements.data,
  };

  return new Response(JSON.stringify(bundle, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="my-closet-lab-account-data.json"',
    },
  });
}