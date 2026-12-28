import { createClient } from "@/lib/supabase/server";
import {
  getWeatherForLocation,
  loadProfileLocation,
} from "@/features/weather/open-meteo";
import type { WeatherResponse } from "@/features/weather/types";

function json(data: unknown, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
    },
  });
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "Unauthorized" }, 401);

  const location = (await loadProfileLocation(supabase, user.id))?.trim() ?? "";

  if (!location) {
    const payload: WeatherResponse = {
      weather: null,
      reason: "location_missing",
    };
    return json(payload, 200);
  }

  const result = await getWeatherForLocation(location);
  if (result.kind === "ok") {
    const payload: WeatherResponse = {
      weather: result.weather,
      reason: null,
      location,
    };
    return json(payload, 200);
  }
  if (result.kind === "not_found") {
    const payload: WeatherResponse = {
      weather: null,
      reason: "location_not_found",
      location,
    };
    return json(payload, 200);
  }

  const payload: WeatherResponse = {
    weather: null,
    reason: "unavailable",
    location,
  };
  return json(payload, 200);
}
