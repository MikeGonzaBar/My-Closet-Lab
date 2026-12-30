import type { OutfitSource, Unit } from "@/types/domain";
import type { WeatherSnapshot } from "./types";

export const DEFAULT_DAILY_WEATHER_SUMMARY = "All-season Edit";
export const DEFAULT_CUSTOM_WEATHER_SUMMARY = "Wardrobe Edit";

/** Converts Fahrenheit to Celsius, rounded to one decimal place. */
export function celsiusFromFahrenheit(fahrenheit: number): number {
  return Math.round(((fahrenheit - 32) * (5 / 9)) * 10) / 10;
}

/** Maps a WMO weather interpretation code to a short display label. */
export function weatherCodeToCondition(code: number): string {
  if (code === 0) return "Clear";
  if (code === 1) return "Mostly Clear";
  if (code === 2) return "Partly Cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Foggy";
  if (code === 51 || code === 53 || code === 55) return "Drizzle";
  if (code === 56 || code === 57) return "Freezing Drizzle";
  if (code === 61 || code === 63 || code === 65) return "Rain";
  if (code === 66 || code === 67) return "Freezing Rain";
  if (code === 71 || code === 73 || code === 75 || code === 77) return "Snow";
  if (code === 80 || code === 81 || code === 82) return "Rain Showers";
  if (code === 85 || code === 86) return "Snow Showers";
  if (code === 95 || code === 96 || code === 99) return "Thunderstorm";
  return "Current Conditions";
}

/** Formats a temperature using the user's preferred unit (cm => metric). */
export function formatWeatherTemperature(
  fahrenheit: number,
  unit: Unit = "in"
): string {
  if (unit === "cm") {
    return `${Math.round(celsiusFromFahrenheit(fahrenheit))}°C`;
  }
  return `${Math.round(fahrenheit)}°F`;
}

/** "58°F Partly Cloudy" (or "14°C Partly Cloudy" for metric profiles). */
export function weatherSummary(
  weather: WeatherSnapshot,
  unit: Unit = "in"
): string {
  return `${formatWeatherTemperature(weather.temperatureF, unit)} ${weather.condition}`;
}

/**
 * Short lower-case phrase used in the Home intro copy, based on apparent
 * temperature bands and precipitation (thresholds are in Fahrenheit).
 */
export function weatherLayersHint(weather: WeatherSnapshot): string {
  const condition = weather.condition.toLowerCase();
  const temperature = weather.apparentF;

  if (
    condition.includes("snow") ||
    condition.includes("freezing") ||
    condition.includes("thunder")
  ) {
    return "weather-ready layers for a wintry day";
  }
  if (
    condition.includes("rain") ||
    condition.includes("drizzle") ||
    condition.includes("fog")
  ) {
    return temperature < 60
      ? "rain-ready layers for a cool day"
      : "rain-ready layers for a mild day";
  }
  if (temperature < 40) return "warm layers for a cold day";
  if (temperature < 55) return "layers for a cool day";
  if (temperature < 68) return "light layers for a mild day";
  if (temperature < 80) return "breathable pieces for a warm day";
  return "airy pieces for a hot day";
}

/**
 * Resolves the weather badge text for an outfit: its stored summary when
 * present, else the owning batch's weather context, else the source default
 * (used for legacy rows written before weather summaries were populated).
 */
export function resolveOutfitWeatherSummary(
  storedSummary: string | null | undefined,
  weatherContext: string | null | undefined,
  source: OutfitSource | string
): string {
  const stored = typeof storedSummary === "string" ? storedSummary.trim() : "";
  if (stored) return stored;
  const context =
    typeof weatherContext === "string" ? weatherContext.trim() : "";
  if (context) return context;
  return source === "daily"
    ? DEFAULT_DAILY_WEATHER_SUMMARY
    : DEFAULT_CUSTOM_WEATHER_SUMMARY;
}

/**
 * Weather context string passed to the recommendation engine for daily
 * batches. Keywords ("Cold", "Cool", "Mild", "Sunny") align with
 * `resolveWeatherSeasons` in `src/lib/recommendations/engine.ts`.
 */
export function weatherRecommendationContext(weather: WeatherSnapshot): string {
  const temperature = Math.round(weather.temperatureF);
  const condition = weather.condition;
  const lower = condition.toLowerCase();

  if (
    temperature < 45 ||
    lower.includes("snow") ||
    lower.includes("freezing")
  ) {
    return `Cold ${temperature}°F ${condition}`;
  }
  if (temperature < 62) {
    return `Cool ${temperature}°F ${condition}`;
  }
  if (temperature <= 80) {
    return `Mild ${temperature}°F ${condition}`;
  }
  return `Sunny ${temperature}°F ${condition}`;
}
