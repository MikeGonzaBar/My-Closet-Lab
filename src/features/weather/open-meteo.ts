import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  celsiusFromFahrenheit,
  weatherCodeToCondition,
} from "./format";
import type { WeatherLookupResult, WeatherSnapshot } from "./types";

const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const REQUEST_TIMEOUT_MS = 2500;
const SUCCESS_CACHE_TTL_MS = 15 * 60 * 1000;
const NOT_FOUND_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 100;

interface CacheEntry {
  expiresAt: number;
  result: WeatherLookupResult;
}

interface GeocodePlace {
  latitude: number;
  longitude: number;
  name: string;
  admin1?: string;
  country?: string;
}

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<WeatherLookupResult>>();

function normalizeKey(location: string): string {
  return location.trim().replace(/\s+/g, " ").toLowerCase();
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function remember(key: string, result: WeatherLookupResult, ttlMs: number) {
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + ttlMs, result });
}

async function fetchJson(
  url: URL
): Promise<{ ok: true; data: unknown } | { ok: false }> {
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!response.ok) return { ok: false };
    return { ok: true, data: await response.json() };
  } catch {
    return { ok: false };
  }
}

async function geocode(location: string): Promise<
  | { kind: "ok"; place: GeocodePlace }
  | { kind: "not_found" }
  | { kind: "error" }
> {
  const url = new URL(GEOCODE_URL);
  url.searchParams.set("name", location);
  url.searchParams.set("count", "1");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");

  const fetched = await fetchJson(url);
  if (!fetched.ok) return { kind: "error" };
  const payload = fetched.data;
  if (!payload || typeof payload !== "object") return { kind: "error" };

  const results = (payload as { results?: unknown }).results;
  if (results === undefined || results === null) return { kind: "not_found" };
  if (!Array.isArray(results)) return { kind: "error" };
  if (results.length === 0) return { kind: "not_found" };

  const first = results[0];
  if (!first || typeof first !== "object") return { kind: "error" };
  const record = first as Record<string, unknown>;
  const latitude = asFiniteNumber(record.latitude);
  const longitude = asFiniteNumber(record.longitude);
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (latitude === null || longitude === null || !name) {
    return { kind: "error" };
  }

  return {
    kind: "ok",
    place: {
      latitude,
      longitude,
      name,
      admin1:
        typeof record.admin1 === "string" && record.admin1.trim()
          ? record.admin1.trim()
          : undefined,
      country:
        typeof record.country === "string" && record.country.trim()
          ? record.country.trim()
          : undefined,
    },
  };
}

async function fetchForecast(
  place: GeocodePlace
): Promise<WeatherLookupResult> {
  const url = new URL(FORECAST_URL);
  url.searchParams.set("latitude", String(place.latitude));
  url.searchParams.set("longitude", String(place.longitude));
  url.searchParams.set(
    "current",
    "temperature_2m,apparent_temperature,weather_code,is_day"
  );
  url.searchParams.set("daily", "temperature_2m_max,temperature_2m_min");
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("temperature_unit", "fahrenheit");

  const fetched = await fetchJson(url);
  if (!fetched.ok) return { kind: "error" };
  const payload = fetched.data;
  if (!payload || typeof payload !== "object") return { kind: "error" };

  const record = payload as Record<string, unknown>;
  const current =
    record.current && typeof record.current === "object"
      ? (record.current as Record<string, unknown>)
      : null;
  if (!current) return { kind: "error" };

  const temperatureF = asFiniteNumber(current.temperature_2m);
  if (temperatureF === null) return { kind: "error" };
  const apparentF =
    asFiniteNumber(current.apparent_temperature) ?? temperatureF;
  const weatherCode = asFiniteNumber(current.weather_code) ?? -1;
  const isDay = current.is_day === 1 || current.is_day === true;

  const daily =
    record.daily && typeof record.daily === "object"
      ? (record.daily as Record<string, unknown>)
      : null;
  const dailyMax = Array.isArray(daily?.temperature_2m_max)
    ? asFiniteNumber(daily.temperature_2m_max[0])
    : null;
  const dailyMin = Array.isArray(daily?.temperature_2m_min)
    ? asFiniteNumber(daily.temperature_2m_min[0])
    : null;
  const highF = dailyMax ?? temperatureF;
  const lowF = dailyMin ?? temperatureF;

  const resolvedLocation = [place.name, place.admin1 ?? place.country]
    .filter((part): part is string => Boolean(part))
    .join(", ");

  const weather: WeatherSnapshot = {
    location: "",
    resolvedLocation,
    temperatureF,
    temperatureC: celsiusFromFahrenheit(temperatureF),
    apparentF,
    apparentC: celsiusFromFahrenheit(apparentF),
    highF,
    highC: celsiusFromFahrenheit(highF),
    lowF,
    lowC: celsiusFromFahrenheit(lowF),
    condition: weatherCodeToCondition(weatherCode),
    weatherCode,
    isDay,
    observedAt:
      typeof current.time === "string"
        ? current.time
        : new Date().toISOString(),
  };

  return { kind: "ok", weather };
}

async function lookup(location: string): Promise<WeatherLookupResult> {
  const geocoded = await geocode(location);
  if (geocoded.kind === "not_found") return { kind: "not_found" };
  if (geocoded.kind === "error") return { kind: "error" };

  const forecast = await fetchForecast(geocoded.place);
  if (forecast.kind !== "ok") return forecast;
  return {
    kind: "ok",
    weather: { ...forecast.weather, location },
  };
}

/**
 * Resolves a profile location label to current weather using Open-Meteo's
 * keyless geocoding and forecast APIs. Results are cached in memory and
 * concurrent lookups for the same place share one request. Network failures
 * are reported as `{ kind: "error" }` and never cached.
 */
export async function getWeatherForLocation(
  location: string
): Promise<WeatherLookupResult> {
  const trimmed = location.trim().replace(/\s+/g, " ");
  if (!trimmed) return { kind: "not_found" };

  const key = normalizeKey(trimmed);
  const cached = cache.get(key);
  if (cached) {
    if (cached.expiresAt > Date.now()) return cached.result;
    cache.delete(key);
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const request = lookup(trimmed)
    .then((result) => {
      if (result.kind === "ok") {
        remember(key, result, SUCCESS_CACHE_TTL_MS);
      } else if (result.kind === "not_found") {
        remember(key, result, NOT_FOUND_CACHE_TTL_MS);
      }
      return result;
    })
    .catch((): WeatherLookupResult => ({ kind: "error" }))
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, request);
  return request;
}

/** Reads the signed-in user's stored profile location, or null when unset. */
export async function loadProfileLocation(
  supabase: SupabaseClient,
  userId: string
): Promise<string | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("location")
    .eq("id", userId)
    .maybeSingle();
  if (error) return null;
  const location =
    data && typeof (data as Record<string, unknown>).location === "string"
      ? ((data as Record<string, unknown>).location as string).trim()
      : "";
  return location || null;
}
