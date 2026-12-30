import assert from "node:assert/strict";
import test from "node:test";
import {
  celsiusFromFahrenheit,
  formatWeatherTemperature,
  resolveOutfitWeatherSummary,
  weatherCodeToCondition,
  weatherLayersHint,
  weatherRecommendationContext,
  weatherSummary,
} from "../../src/features/weather/format";
import type { WeatherSnapshot } from "../../src/features/weather/types";

function snapshot(overrides: Partial<WeatherSnapshot> = {}): WeatherSnapshot {
  return {
    location: "Austin",
    resolvedLocation: "Austin, Texas",
    temperatureF: 58,
    temperatureC: 14.4,
    apparentF: 58,
    apparentC: 14.4,
    highF: 65,
    highC: 18.3,
    lowF: 45,
    lowC: 7.2,
    condition: "Partly Cloudy",
    weatherCode: 2,
    isDay: true,
    observedAt: "2026-12-27T15:00",
    ...overrides,
  };
}

test("WMO weather codes map to short display labels", () => {
  assert.equal(weatherCodeToCondition(0), "Clear");
  assert.equal(weatherCodeToCondition(2), "Partly Cloudy");
  assert.equal(weatherCodeToCondition(3), "Overcast");
  assert.equal(weatherCodeToCondition(45), "Foggy");
  assert.equal(weatherCodeToCondition(61), "Rain");
  assert.equal(weatherCodeToCondition(71), "Snow");
  assert.equal(weatherCodeToCondition(95), "Thunderstorm");
  assert.equal(weatherCodeToCondition(1234), "Current Conditions");
});

test("temperature conversion and formatting use degrees and unit preference", () => {
  assert.equal(celsiusFromFahrenheit(32), 0);
  assert.equal(celsiusFromFahrenheit(212), 100);
  assert.equal(celsiusFromFahrenheit(58), 14.4);

  assert.equal(formatWeatherTemperature(58), "58°F");
  assert.equal(formatWeatherTemperature(58, "in"), "58°F");
  assert.equal(formatWeatherTemperature(58, "cm"), "14°C");

  assert.equal(weatherSummary(snapshot()), "58°F Partly Cloudy");
  assert.equal(
    weatherSummary(snapshot({ condition: "Clear", temperatureF: 68 })),
    "68°F Clear"
  );
});

test("layers hint reacts to precipitation and apparent temperature bands", () => {
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Thunderstorm", apparentF: 80 })),
    "weather-ready layers for a wintry day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Rain", apparentF: 50 })),
    "rain-ready layers for a cool day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Drizzle", apparentF: 65 })),
    "rain-ready layers for a mild day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Clear", apparentF: 35 })),
    "warm layers for a cold day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Clear", apparentF: 50 })),
    "layers for a cool day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Clear", apparentF: 60 })),
    "light layers for a mild day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Clear", apparentF: 75 })),
    "breathable pieces for a warm day"
  );
  assert.equal(
    weatherLayersHint(snapshot({ condition: "Clear", apparentF: 85 })),
    "airy pieces for a hot day"
  );
});

test("outfit weather summary falls back from stored copy to batch context to source default", () => {
  assert.equal(
    resolveOutfitWeatherSummary(
      "Cool 58°F Partly Cloudy",
      "Ignored batch context",
      "daily"
    ),
    "Cool 58°F Partly Cloudy",
    "stored summary wins"
  );
  assert.equal(
    resolveOutfitWeatherSummary("", "Cool evening (54°F)", "custom"),
    "Cool evening (54°F)",
    "blank stored summary falls back to batch context"
  );
  assert.equal(
    resolveOutfitWeatherSummary("   ", undefined, "daily"),
    "All-season Edit",
    "daily default when both are missing"
  );
  assert.equal(
    resolveOutfitWeatherSummary(null, "  ", "custom"),
    "Wardrobe Edit",
    "custom default when both are missing"
  );
});

test("recommendation context emits engine-recognizable weather keywords", () => {
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 30.4, condition: "Snow" })
    ),
    "Cold 30°F Snow"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 58, condition: "Partly Cloudy" })
    ),
    "Cool 58°F Partly Cloudy"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 70, condition: "Overcast" })
    ),
    "Mild 70°F Overcast"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 85, condition: "Clear" })
    ),
    "Sunny 85°F Clear"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 50, condition: "Rain" })
    ),
    "Cool 50°F Rain"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 44, condition: "Clear" })
    ),
    "Cold 44°F Clear"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 62, condition: "Clear" })
    ),
    "Mild 62°F Clear"
  );
  assert.equal(
    weatherRecommendationContext(
      snapshot({ temperatureF: 81, condition: "Clear" })
    ),
    "Sunny 81°F Clear"
  );
});
