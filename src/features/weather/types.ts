/** Shared weather types for the live greeting line and daily batch context. */

export interface WeatherSnapshot {
  /** Profile location label used for the lookup (e.g. "Portland, OR"). */
  location: string;
  /** Resolved place label from geocoding (e.g. "Portland, Oregon"). */
  resolvedLocation: string;
  temperatureF: number;
  temperatureC: number;
  apparentF: number;
  apparentC: number;
  highF: number;
  highC: number;
  lowF: number;
  lowC: number;
  condition: string;
  weatherCode: number;
  isDay: boolean;
  /** Local observation time reported by the provider. */
  observedAt: string;
}

export type WeatherUnavailableReason =
  | "location_missing"
  | "location_not_found"
  | "unavailable";

export interface WeatherResponse {
  weather: WeatherSnapshot | null;
  reason: WeatherUnavailableReason | null;
  /** Echo of the stored profile location when one was used. */
  location?: string;
}

export type WeatherLookupResult =
  | { kind: "ok"; weather: WeatherSnapshot }
  | { kind: "not_found" }
  | { kind: "error" };
