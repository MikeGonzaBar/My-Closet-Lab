import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import {
  cleanupUser,
  createAdminClient,
  launchBrowser,
  loadTestEnvironment,
  SET_INPUT_HELPER,
  sleep,
  TEST_PASSWORD,
} from "../helpers/browser-driver.mjs";

const env = loadTestEnvironment();
const BASE_URL = env.BASE_URL;
const PASSWORD = TEST_PASSWORD;
const admin = createAdminClient(env);

const WEATHER_FIXTURE = {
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
};

async function createTempUser(label) {
  const suffix = `${Date.now()}.${randomUUID().slice(0, 8)}`;
  const email = `phase8.e2e.${suffix}.${label}@example.com`;
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: "Phase 8 Browser" },
  });
  assert.ifError(error);
  assert.ok(created.user, "temp user created");
  return { userId: created.user.id, email };
}

async function assertServerUp() {
  const server = await fetch(`${BASE_URL}/login`).catch(() => null);
  assert.ok(
    server && server.ok,
    `Expected the app at ${BASE_URL} (start the build and set TEST_BASE_URL)`
  );
}

test("Phase 8 live Discover saved inspiration flow persists, reloads, and removes", async () => {
  await assertServerUp();
  const { userId, email } = await createTempUser("discover");
  const session = await launchBrowser();
  const { evaluate, waitFor, navigate } = session;

  try {
    await session.setViewport(1440, 900, false);
    await session.login(email, PASSWORD);
    await navigate(`${BASE_URL}/discover`);
    await waitFor(
      async () =>
        (await evaluate("document.querySelector('main h1')?.textContent")) ===
        "Discover",
      15000,
      "discover heading"
    );

    const previewState = await evaluate(`(() => {
      const text = document.body.textContent || "";
      return {
        sampleCount: (text.match(/Sample preview/g) || []).length,
        visualOnlyCount: (text.match(/Visual reference only, not a purchase or sizing match/g) || []).length,
        savedHeading: !!document.getElementById("saved-inspiration-heading"),
      };
    })()`);
    assert.ok(previewState.sampleCount >= 4, "sample previews are labelled");
    assert.ok(
      previewState.visualOnlyCount >= 4,
      "preview cards carry the visual-reference disclaimer"
    );
    assert.equal(previewState.savedHeading, false, "no saved cards initially");

    const initial = await evaluate(`(async () => {
      const response = await fetch("/api/inspiration");
      return { status: response.status, data: await response.json() };
    })()`);
    assert.equal(initial.status, 200, "initial inspiration GET status");
    assert.deepEqual(initial.data.items, [], "saved inspiration starts empty");

    const saveUrl =
      "https://www.vogue.com/article/fall-layers?utm_source=e2e";
    const note = "Layered tailoring for fall";
    const submitted = await evaluate(`(() => {
      ${SET_INPUT_HELPER}
      const section = document.querySelector('section[aria-label="Save inspiration link"]');
      const form = section?.querySelector("form");
      const inputs = form ? Array.from(form.querySelectorAll("input")) : [];
      if (inputs.length < 2) return false;
      setVal(inputs[0], ${JSON.stringify(saveUrl)});
      setVal(inputs[1], ${JSON.stringify(note)});
      form.querySelector('button[type="submit"]')?.click();
      return true;
    })()`);
    assert.ok(submitted, "inspiration form submitted");
    await session.waitForNotice("Link saved to your inspiration.");

    const savedCard = await waitFor(
      async () =>
        await evaluate(`(() => {
          const section = document.querySelector('section[aria-labelledby="saved-inspiration-heading"]');
          const card = section?.querySelector("article");
          if (!card) return null;
          return {
            text: card.textContent || "",
            previewLabel: card.textContent?.includes("Sample preview") ?? false,
            removeLabel: card.querySelector("button")?.getAttribute("aria-label") || "",
          };
        })()`),
      10000,
      "saved inspiration card"
    );
    assert.ok(
      savedCard.text.includes("Saved inspiration"),
      "card is labelled as saved inspiration"
    );
    assert.ok(
      savedCard.text.includes("www.vogue.com"),
      "saved card shows hostname source"
    );
    assert.ok(savedCard.text.includes(note), "saved card shows note");
    assert.equal(savedCard.previewLabel, false, "saved card is not a preview");

    const previewsStillLabelled = await evaluate(`(() => {
      const text = document.body.textContent || "";
      return {
        sampleCount: (text.match(/Sample preview/g) || []).length,
        visualOnlyCount: (text.match(/Visual reference only, not a purchase or sizing match/g) || []).length,
      };
    })()`);
    assert.ok(
      previewsStillLabelled.sampleCount >= 4,
      "sample previews stay labelled alongside saved links"
    );
    assert.ok(
      previewsStillLabelled.visualOnlyCount >= 4,
      "sample preview disclaimers remain visible"
    );

    // Reload and confirm the link came back from Supabase, not local state.
    await navigate(`${BASE_URL}/discover`);
    await waitFor(
      async () =>
        (await evaluate("document.querySelector('main h1')?.textContent")) ===
        "Discover",
      15000,
      "discover heading after reload"
    );
    const clickedSavedTab = await evaluate(`(() => {
      const tab = Array.from(document.querySelectorAll('[role="tab"]')).find(
        (entry) => (entry.textContent || "").trim() === "Saved Inspiration"
      );
      if (!tab) return false;
      tab.click();
      return true;
    })()`);
    assert.ok(clickedSavedTab, "Saved Inspiration tab clicked");
    const reloadedCard = await waitFor(
      async () =>
        await evaluate(`(() => {
          const card = document.querySelector('section[aria-labelledby="saved-inspiration-heading"] article');
          if (!card) return null;
          return { text: card.textContent || "" };
        })()`),
      10000,
      "persisted saved card after reload"
    );
    assert.ok(
      reloadedCard.text.includes("www.vogue.com") &&
        reloadedCard.text.includes(note),
      "saved link persisted across reload"
    );

    const rows = await admin
      .from("saved_inspiration")
      .select("id, user_id, title, source_name, source_url, notes, is_preview")
      .eq("user_id", userId);
    assert.ifError(rows.error);
    assert.equal(rows.data.length, 1, "one saved_inspiration row persisted");
    assert.equal(rows.data[0].source_name, "www.vogue.com");
    assert.equal(rows.data[0].source_url, saveUrl);
    assert.equal(rows.data[0].notes, note);
    assert.equal(rows.data[0].is_preview, false);
    assert.ok(
      !rows.data.some((row) => row.source_url.includes("example.com/editorial")),
      "no preview entries were persisted"
    );

    const exported = await evaluate(`(async () => {
      const response = await fetch("/api/profile/export");
      const data = await response.json();
      return { status: response.status, saved: data.savedInspiration };
    })()`);
    assert.equal(exported.status, 200, "export status");
    assert.equal(
      exported.saved.length,
      1,
      "export includes exactly the saved link"
    );
    assert.equal(exported.saved[0].source_url, saveUrl);
    assert.ok(
      !exported.saved.some((row) =>
        String(row.source_url || "").includes("example.com/editorial")
      ),
      "previews are never exported"
    );

    const removed = await evaluate(`(() => {
      const card = document.querySelector('section[aria-labelledby="saved-inspiration-heading"] article');
      const button = card?.querySelector("button");
      if (!button) return false;
      button.click();
      return true;
    })()`);
    assert.ok(removed, "saved card remove button clicked");
    await session.waitForNotice("Saved inspiration removed.");

    const emptyState = await waitFor(
      async () =>
        await evaluate(`(() => {
          const savedHeading = document.getElementById("saved-inspiration-heading");
          if (savedHeading) return null;
          const heading = Array.from(document.querySelectorAll("h2")).find(
            (entry) => (entry.textContent || "").trim() === "No saved inspiration yet"
          );
          return heading ? true : null;
        })()`),
      10000,
      "empty saved inspiration state"
    );
    assert.equal(emptyState, true, "empty state shown after removal");

    const afterDelete = await admin
      .from("saved_inspiration")
      .select("id")
      .eq("user_id", userId);
    assert.ifError(afterDelete.error);
    assert.equal(afterDelete.data.length, 0, "saved_inspiration row removed");
    assert.deepEqual(
      session.getErrors(),
      [],
      "Discover flow produced zero browser errors"
    );
    console.log(
      "E2E PASS discover: save -> reload persisted -> export -> remove -> empty"
    );
  } finally {
    await session.close();
    await cleanupUser(admin, userId);
  }
});

test("Phase 8 Home weather UI renders fixtures and degrades without weather", async () => {
  await assertServerUp();
  const { userId, email } = await createTempUser("weather");
  const session = await launchBrowser();
  const { evaluate, waitFor, navigate } = session;

  let weatherMode = "live_fixture";
  let handledWeatherRequests = 0;
  const interceptErrors = [];

  async function fulfillWeather(requestId, payload) {
    await session.send("Fetch.fulfillRequest", {
      requestId,
      responseCode: 200,
      responseHeaders: [{ name: "Content-Type", value: "application/json" }],
      body: Buffer.from(JSON.stringify(payload)).toString("base64"),
    });
  }

  async function handleWeather(requestId) {
    if (weatherMode === "live_fixture") {
      await fulfillWeather(requestId, {
        weather: WEATHER_FIXTURE,
        reason: null,
        location: "Austin",
      });
      return;
    }
    if (weatherMode === "location_missing") {
      await fulfillWeather(requestId, {
        weather: null,
        reason: "location_missing",
      });
      return;
    }
    if (weatherMode === "unavailable") {
      await fulfillWeather(requestId, {
        weather: null,
        reason: "unavailable",
      });
      return;
    }
    if (weatherMode === "network_failure") {
      await session.send("Fetch.failRequest", {
        requestId,
        errorReason: "Aborted",
      });
      return;
    }
    throw new Error(`unknown weather mode ${weatherMode}`);
  }

  try {
    await session.setViewport(1440, 900, false);
    session.allowFailedRequestsContaining("/api/weather");
    session.addListener((message) => {
      if (message.method !== "Fetch.requestPaused") return;
      const { requestId, request } = message.params;
      if (!request.url.includes("/api/weather")) {
        void session.send("Fetch.continueRequest", { requestId }).catch(() => {});
        return;
      }
      void handleWeather(requestId)
        .then(() => {
          handledWeatherRequests += 1;
        })
        .catch((error) => {
          interceptErrors.push(error?.message || String(error));
        });
    });
    await session.send("Fetch.enable", {
      patterns: [
        { urlPattern: "*/api/weather*", requestStage: "Request" },
      ],
    });

    await session.login(email, PASSWORD);

    const profileUpdate = await evaluate(`(async () => {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: "Austin", unitPreference: "in" }),
      });
      return response.status;
    })()`);
    assert.equal(profileUpdate, 200, "profile location updated for weather test");

    async function goHomeAndAwaitWeather(mode, label) {
      weatherMode = mode;
      const before = handledWeatherRequests;
      await navigate(`${BASE_URL}/`);
      await waitFor(
        async () => handledWeatherRequests > before,
        15000,
        `${label}: weather request handled`
      );
      await waitFor(
        async () => await evaluate("!!document.getElementById('home-greeting')"),
        15000,
        `${label}: home greeting`
      );
      await sleep(350);
    }

    // Fahrenheit live fixture.
    await goHomeAndAwaitWeather("live_fixture", "fahrenheit");
    const fahrenheitHome = await evaluate(`(() => {
      const greeting = document.querySelector('section[aria-labelledby="home-greeting"]');
      return {
        text: greeting?.textContent || "",
        alert: !!document.querySelector('[role="alert"]'),
      };
    })()`);
    assert.ok(
      fahrenheitHome.text.includes("Austin · 58°F Partly Cloudy"),
      `Home shows live weather line (got: ${fahrenheitHome.text})`
    );
    assert.ok(
      fahrenheitHome.text.includes("light layers for a mild day"),
      "Home shows weather layers copy"
    );
    assert.equal(fahrenheitHome.alert, false, "no dashboard alert for weather");

    // Metric profile preference renders Celsius from the same fixture.
    const metricUpdate = await evaluate(`(async () => {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ unitPreference: "cm" }),
      });
      return response.status;
    })()`);
    assert.equal(metricUpdate, 200, "profile unit updated to metric");
    await goHomeAndAwaitWeather("live_fixture", "metric");
    const metricHome = await evaluate(`(() => {
      const greeting = document.querySelector('section[aria-labelledby="home-greeting"]');
      return greeting?.textContent || "";
    })()`);
    assert.ok(
      metricHome.includes("Austin · 14°C Partly Cloudy"),
      `Home shows metric weather line (got: ${metricHome})`
    );

    // Graceful fallbacks: dashboard still renders, weather copy is omitted.
    for (const [mode, label] of [
      ["location_missing", "location missing"],
      ["unavailable", "weather unavailable"],
      ["network_failure", "weather network failure"],
    ]) {
      await goHomeAndAwaitWeather(mode, label);
      const fallbackHome = await evaluate(`(() => {
        const greeting = document.querySelector('section[aria-labelledby="home-greeting"]');
        const heading = document.getElementById("home-greeting");
        return {
          greetingText: greeting?.textContent || "",
          headingText: heading?.textContent || "",
          alert: !!document.querySelector('[role="alert"]'),
          bodyText: document.body.textContent || "",
        };
      })()`);
      assert.ok(
        fallbackHome.headingText.includes("Friend") ||
          fallbackHome.headingText.length > 0,
        `${label}: greeting still renders`
      );
      assert.ok(
        !fallbackHome.greetingText.includes("°F") &&
          !fallbackHome.greetingText.includes("°C") &&
          !fallbackHome.greetingText.includes("Partly Cloudy") &&
          !fallbackHome.greetingText.includes("Austin ·"),
        `${label}: weather line omitted`
      );
      assert.ok(
        !fallbackHome.greetingText.includes("layers"),
        `${label}: weather layers copy omitted`
      );
      assert.equal(
        fallbackHome.alert,
        false,
        `${label}: no alert rendered for weather fallback`
      );
    }

    assert.deepEqual(
      interceptErrors,
      [],
      "weather interception handlers completed without errors"
    );
    assert.deepEqual(
      session.getErrors(),
      [],
      "weather scenarios produced zero unexpected browser errors"
    );
    console.log(
      "E2E PASS weather: Fahrenheit, Celsius, missing location, unavailable, and network failure"
    );
  } finally {
    await session.close();
    await cleanupUser(admin, userId);
  }
});
