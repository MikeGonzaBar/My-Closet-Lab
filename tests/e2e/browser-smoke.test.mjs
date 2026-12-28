import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const { createClient } = require("@supabase/supabase-js");

function loadEnvFile() {
  try {
    const file = fileURLToPath(new URL("../../.env.local", import.meta.url));
    const parsed = {};
    for (const rawLine of readFileSync(file, "utf8")
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*=/.test(line)) continue;
      const index = line.indexOf("=");
      let value = line.slice(index + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      parsed[line.slice(0, index)] = value;
    }
    return parsed;
  } catch {
    return {};
  }
}

for (const [key, value] of Object.entries(loadEnvFile())) {
  if (process.env[key] === undefined) process.env[key] = value;
}

const BASE_URL = (process.env.TEST_BASE_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(
  /\/+$/,
  ""
);
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || "";
const PASSWORD = "Phase3D-E2E-Pass!42";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

assert.ok(SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL is required");
assert.ok(ANON_KEY, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required");
assert.ok(
  SERVICE_KEY,
  "SUPABASE_SECRET_KEY is required (set it in .env.local, never commit it)"
);

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

test("Phase 3D live /profile browser flow across desktop/mobile and light/dark", async () => {
  const server = await fetch(`${BASE_URL}/login`).catch(() => null);
  assert.ok(
    server && server.ok,
    `Expected the app at ${BASE_URL} (start the build and set TEST_BASE_URL)`
  );

  const browserPath = findBrowser();
  assert.ok(
    browserPath,
    "No Edge/Chrome binary found; set BROWSER_PATH for the E2E test"
  );

  const profileDir = mkdtempSync(join(tmpdir(), "mcl-e2e-"));
  const debugPort = 9300 + Math.floor(Math.random() * 400);
  const browser = spawn(
    browserPath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let ws;
  let nextId = 0;
  const pending = new Map();
  const listeners = [];
  let errors = [];
  const createdIds = [];

  function send(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text ||
          "evaluate failed"
      );
    }
    return result.result?.value;
  }

  async function waitFor(fn, timeout = 20000, label = "condition") {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const value = await fn();
      if (value) return value;
      await sleep(150);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  async function cleanupUser(userId) {
    try {
      const bucket = admin.storage.from("closet-images");
      const paths = [];
      async function walk(prefix) {
        let offset = 0;
        while (true) {
          const { data, error } = await bucket.list(prefix, {
            limit: 100,
            offset,
          });
          if (error || !data || data.length === 0) break;
          for (const entry of data) {
            const full = `${prefix}/${entry.name}`;
            if (entry.id) paths.push(full);
            else await walk(full);
          }
          if (data.length < 100) break;
          offset += data.length;
        }
      }
      await walk(userId);
      if (paths.length > 0) await bucket.remove(paths);
    } catch {
      // Best-effort cleanup; the auth delete below still runs.
    }
    try {
      await admin.auth.admin.deleteUser(userId);
    } catch {
      // User may already have been deleted through the browser flow.
    }
  }

  const setInputHelper = `
    const setVal = (el, value) => {
      const proto = el.tagName === "SELECT"
        ? HTMLSelectElement.prototype
        : el.tagName === "TEXTAREA"
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
      el.dispatchEvent(new Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    };
  `;

  async function navigate(url) {
    await send("Page.navigate", { url });
    await sleep(250);
    await waitFor(
      async () => (await evaluate("document.readyState")) === "complete",
      20000,
      url
    );
    await sleep(700);
  }

  async function clickTheme(name) {
    const clicked = await evaluate(`(() => {
      const radio = Array.from(document.querySelectorAll('[role="radio"]')).find((button) => {
        const label = (button.getAttribute("aria-label") || button.textContent || "").trim().toLowerCase();
        const rect = button.getBoundingClientRect();
        return label.startsWith(${JSON.stringify(name)}) && rect.width > 0 && rect.height > 0;
      });
      if (!radio) return false;
      radio.click();
      return true;
    })()`);
    assert.ok(clicked, `theme control for ${name} exists`);
  }

  async function waitForNotice(text) {
    await waitFor(
      async () =>
        await evaluate(`(() => {
          const status = document.querySelector('[role="status"]');
          return !!status && (status.textContent || "").includes(${JSON.stringify(text)});
        })()`),
      15000,
      `notice "${text}"`
    );
  }

  try {
    await waitFor(async () => {
      try {
        const response = await fetch(
          `http://127.0.0.1:${debugPort}/json/version`
        );
        return response.ok;
      } catch {
        return false;
      }
    }, 15000, "browser devtools endpoint");

    const targetResponse = await fetch(
      `http://127.0.0.1:${debugPort}/json/new?about:blank`,
      { method: "PUT" }
    );
    const target = await targetResponse.json();
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve);
      ws.addEventListener("error", reject);
    });
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id) {
        const waiter = pending.get(message.id);
        if (waiter) {
          pending.delete(message.id);
          if (message.error) waiter.reject(new Error(JSON.stringify(message.error)));
          else waiter.resolve(message.result);
        }
        return;
      }
      for (const listener of listeners) listener(message);
    });

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Log.enable");
    await send("Network.enable");

    listeners.push((message) => {
      if (message.method === "Runtime.exceptionThrown") {
        errors.push(
          `exception: ${message.params?.exceptionDetails?.text ?? "unknown"}`
        );
      } else if (
        message.method === "Runtime.consoleAPICalled" &&
        message.params.type === "error"
      ) {
        errors.push(
          `console: ${(message.params.args ?? [])
            .map((arg) => arg.value ?? arg.description ?? "")
            .join(" ")
            .slice(0, 200)}`
        );
      } else if (
        message.method === "Log.entryAdded" &&
        message.params.entry.level === "error"
      ) {
        errors.push(`log: ${message.params.entry.text.slice(0, 200)}`);
      } else if (
        message.method === "Network.responseReceived" &&
        message.params.response.status === 422
      ) {
        errors.push(`network: 422 on ${message.params.response.url}`);
      } else if (
        message.method === "Network.loadingFailed" &&
        !message.params.canceled
      ) {
        errors.push(
          `network: ${message.params.errorText} ${message.params.type}`
        );
      }
    });

    const scenarios = [
      {
        name: "desktop-light",
        width: 1440,
        height: 900,
        mobile: false,
        theme: "light",
        bg: "rgb(255, 248, 243)",
      },
      {
        name: "desktop-dark",
        width: 1440,
        height: 900,
        mobile: false,
        theme: "dark",
        bg: "rgb(25, 18, 9)",
      },
      {
        name: "mobile-light",
        width: 390,
        height: 844,
        mobile: true,
        theme: "light",
        bg: "rgb(255, 248, 243)",
      },
      {
        name: "mobile-dark",
        width: 390,
        height: 844,
        mobile: true,
        theme: "dark",
        bg: "rgb(25, 18, 9)",
      },
    ];

    for (const scenario of scenarios) {
      errors = [];
      const suffix = `${Date.now()}.${randomUUID().slice(0, 8)}`;
      const email = `phase3d.e2e.${suffix}.${scenario.name}@example.com`;
      const { data: created, error: createError } =
        await admin.auth.admin.createUser({
          email,
          password: PASSWORD,
          email_confirm: true,
          user_metadata: { display_name: "Phase 3D Browser" },
        });
      assert.ifError(createError);
      const userId = created.user.id;
      createdIds.push(userId);

      await send("Emulation.setDeviceMetricsOverride", {
        width: scenario.width,
        height: scenario.height,
        deviceScaleFactor: scenario.mobile ? 2 : 1,
        mobile: scenario.mobile,
      });
      await send("Emulation.setTouchEmulationEnabled", {
        enabled: scenario.mobile,
      });

      await navigate(`${BASE_URL}/login`);
      const loginResult = await evaluate(`(() => {
        ${setInputHelper}
        const emailInput = document.querySelector('input[type="email"]');
        const passwordInput = document.querySelector('input[type="password"]');
        if (!emailInput || !passwordInput) return "missing-form";
        setVal(emailInput, ${JSON.stringify(email)});
        setVal(passwordInput, ${JSON.stringify(PASSWORD)});
        document.querySelector('button[type="submit"]')?.click();
        return "submitted";
      })()`);
      assert.equal(loginResult, "submitted", `${scenario.name}: login form`);
      await waitFor(
        async () => (await evaluate("location.pathname")) !== "/login",
        20000,
        `${scenario.name}: login redirect`
      );

      await navigate(`${BASE_URL}/profile`);
      await waitFor(
        async () =>
          await evaluate(`(() => {
            const heading = document.querySelector("main h1");
            return !!heading && heading.textContent.includes("Profile & settings");
          })()`),
        15000,
        `${scenario.name}: profile render`
      );

      await clickTheme(scenario.theme);
      await waitFor(
        async () =>
          (await evaluate("getComputedStyle(document.body).backgroundColor")) ===
          scenario.bg,
        10000,
        `${scenario.name}: theme background`
      );

      const displayName = `Phase 3D ${scenario.name}`;
      const profileEmail = `phase3d.${scenario.name}@example.com`;
      const filledAccount = await evaluate(`(() => {
        ${setInputHelper}
        const section = Array.from(document.querySelectorAll("section")).find(
          (entry) => entry.querySelector("h2")?.textContent?.trim() === "Account"
        );
        if (!section) return false;
        const inputs = Array.from(section.querySelectorAll("input"));
        if (inputs.length < 3) return false;
        setVal(inputs[0], ${JSON.stringify(displayName)});
        setVal(inputs[1], ${JSON.stringify(profileEmail)});
        setVal(inputs[2], "Austin");
        const select = section.querySelector("select");
        if (!select) return false;
        setVal(select, "cm");
        return true;
      })()`);
      assert.ok(filledAccount, `${scenario.name}: account fields filled`);
      await sleep(150);
      await evaluate(`(() => {
        const button = Array.from(document.querySelectorAll("button")).find((entry) =>
          (entry.textContent || "").includes("Save account")
        );
        button?.click();
      })()`);
      await waitForNotice("Profile saved.");

      const filledPreferences = await evaluate(`(() => {
        ${setInputHelper}
        const section = Array.from(document.querySelectorAll("section")).find(
          (entry) => entry.querySelector("h2")?.textContent?.trim() === "Style preferences"
        );
        if (!section) return false;
        const fit = section.querySelector("select");
        if (!fit) return false;
        setVal(fit, "Relaxed");
        const styleField = Array.from(section.querySelectorAll("fieldset")).find(
          (entry) => entry.querySelector("legend")?.textContent?.trim() === "Preferred styles"
        );
        const styleChip = Array.from(styleField?.querySelectorAll("button") ?? []).find(
          (button) => (button.textContent || "").trim() === "Minimalist"
        );
        const colorField = Array.from(section.querySelectorAll("fieldset")).find(
          (entry) => entry.querySelector("legend")?.textContent?.trim() === "Preferred colors"
        );
        const colorChip = Array.from(colorField?.querySelectorAll("button") ?? []).find(
          (button) => (button.textContent || "").trim() === "Indigo"
        );
        if (!styleChip || !colorChip) return false;
        if (styleChip.getAttribute("aria-pressed") !== "true") styleChip.click();
        if (colorChip.getAttribute("aria-pressed") !== "true") colorChip.click();
        return true;
      })()`);
      assert.ok(filledPreferences, `${scenario.name}: preferences filled`);
      await sleep(150);
      await evaluate(`(() => {
        const button = Array.from(document.querySelectorAll("button")).find((entry) =>
          (entry.textContent || "").includes("Save preferences")
        );
        button?.click();
      })()`);
      await waitForNotice("Style preferences saved.");

      const filledMeasurements = await evaluate(`(() => {
        ${setInputHelper}
        const values = { Height: "175", Weight: "70", Chest: "95", Waist: "80" };
        for (const [label, value] of Object.entries(values)) {
          const input = Array.from(document.querySelectorAll("input")).find(
            (entry) => (entry.getAttribute("aria-label") || "").startsWith(label + " in ")
          );
          if (!input) return false;
          setVal(input, value);
        }
        return true;
      })()`);
      assert.ok(
        filledMeasurements,
        `${scenario.name}: measurement fields filled`
      );
      await sleep(150);
      await evaluate(`(() => {
        const button = Array.from(document.querySelectorAll("button")).find((entry) =>
          (entry.textContent || "").includes("Save measurement record")
        );
        button?.click();
      })()`);
      await waitForNotice("Body measurements saved.");

      await evaluate(`(() => {
        const button = Array.from(document.querySelectorAll("button")).find((entry) =>
          (entry.textContent || "").includes("Export account data")
        );
        button?.click();
      })()`);
      await waitForNotice("Account data exported.");

      const exported = await evaluate(`(async () => {
        const response = await fetch("/api/profile/export");
        const data = await response.json();
        return {
          status: response.status,
          userId: data.userId,
          profileName: data.profile?.display_name,
          profileEmail: data.profile?.email,
          profileLocation: data.profile?.location,
          unitPreference: data.profile?.unit_preference,
          preferredFit: data.preferences?.preferred_fit,
          preferredStyles: data.preferences?.preferred_styles,
          preferredColors: data.preferences?.preferred_colors,
          measurements: Array.isArray(data.measurements) ? data.measurements.length : -1,
          heightCm: data.measurements?.[0]?.height_cm,
          wardrobeItems: Array.isArray(data.wardrobeItems) ? data.wardrobeItems.length : -1,
          itemImages: Array.isArray(data.itemImages) ? data.itemImages.length : -1,
          garmentMeasurements: Array.isArray(data.garmentMeasurements)
            ? data.garmentMeasurements.length
            : -1,
        };
      })()`);
      assert.equal(exported.status, 200, `${scenario.name}: export status`);
      assert.equal(exported.userId, userId, `${scenario.name}: export user`);
      assert.equal(exported.profileName, displayName);
      assert.equal(exported.profileEmail, profileEmail);
      assert.equal(exported.profileLocation, "Austin");
      assert.equal(exported.unitPreference, "cm");
      assert.equal(exported.preferredFit, "Relaxed");
      assert.ok(exported.preferredStyles.includes("Minimalist"));
      assert.ok(exported.preferredColors.includes("Indigo"));
      assert.ok(exported.measurements >= 1);
      assert.equal(Number(exported.heightCm), 175);
      assert.ok(exported.wardrobeItems >= 0);
      assert.ok(exported.itemImages >= 0);
      assert.ok(exported.garmentMeasurements >= 0);

      const layout = await evaluate(`(() => {
        const aside = document.querySelector("aside");
        const bottomNav = Array.from(document.querySelectorAll("nav")).find((nav) => {
          const rect = nav.getBoundingClientRect();
          return rect.width > 0 && rect.bottom > innerHeight - 120;
        });
        return {
          pathname: location.pathname,
          viewport: [innerWidth, innerHeight],
          bg: getComputedStyle(document.body).backgroundColor,
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          asideVisible: !!aside && aside.getBoundingClientRect().width > 0 && aside.getBoundingClientRect().left >= 0,
          bottomNavVisible: !!bottomNav,
        };
      })()`);
      assert.equal(layout.pathname, "/profile");
      assert.deepEqual(layout.viewport, [scenario.width, scenario.height]);
      assert.equal(layout.bg, scenario.bg);
      assert.ok(layout.overflowX <= 1, `${scenario.name}: no horizontal overflow`);
      if (scenario.mobile) {
        assert.equal(layout.asideVisible, false, `${scenario.name}: sidebar hidden`);
        assert.equal(layout.bottomNavVisible, true, `${scenario.name}: bottom nav visible`);
      } else {
        assert.equal(layout.asideVisible, true, `${scenario.name}: sidebar visible`);
      }

      await evaluate(`(() => {
        const button = Array.from(document.querySelectorAll("button")).find((entry) =>
          (entry.textContent || "").includes("Delete account data")
        );
        button?.click();
      })()`);
      await waitFor(
        async () => await evaluate('!!document.querySelector(\'[role="dialog"]\')'),
        10000,
        `${scenario.name}: delete dialog`
      );
      const initialDeleteState = await evaluate(`(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const button = Array.from(dialog?.querySelectorAll("button") ?? []).find(
          (entry) => (entry.textContent || "").includes("Delete account data")
        );
        return { disabled: !!button?.disabled, text: dialog?.textContent || "" };
      })()`);
      assert.equal(initialDeleteState.disabled, true);
      assert.ok(initialDeleteState.text.includes("photos"));

      await evaluate(`(() => {
        ${setInputHelper}
        const dialog = document.querySelector('[role="dialog"]');
        const input = dialog?.querySelector('input[type="text"]');
        if (!input) return false;
        setVal(input, "delete");
        return true;
      })()`);
      await sleep(150);
      const wrongConfirm = await evaluate(`(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const button = Array.from(dialog?.querySelectorAll("button") ?? []).find(
          (entry) => (entry.textContent || "").includes("Delete account data")
        );
        return { disabled: !!button?.disabled, text: dialog?.textContent || "" };
      })()`);
      assert.equal(wrongConfirm.disabled, true, `${scenario.name}: lowercase disabled`);
      assert.ok(
        wrongConfirm.text.includes('Type "DELETE" to confirm.'),
        `${scenario.name}: confirmation hint visible`
      );

      await evaluate(`(() => {
        ${setInputHelper}
        const dialog = document.querySelector('[role="dialog"]');
        const input = dialog?.querySelector('input[type="text"]');
        if (!input) return false;
        setVal(input, "DELETE");
        return true;
      })()`);
      await sleep(150);
      const enabledDelete = await evaluate(`(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const button = Array.from(dialog?.querySelectorAll("button") ?? []).find(
          (entry) => (entry.textContent || "").includes("Delete account data")
        );
        if (!button || button.disabled) return false;
        button.click();
        return true;
      })()`);
      assert.ok(enabledDelete, `${scenario.name}: delete button enabled`);
      await waitFor(
        async () => (await evaluate("location.pathname")) === "/login",
        20000,
        `${scenario.name}: redirect after account deletion`
      );

      const authUser = await admin.auth.admin.getUserById(userId);
      assert.ok(!authUser.data.user, `${scenario.name}: auth user removed`);
      const { data: profileRows, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .eq("id", userId);
      assert.ifError(profileError);
      assert.equal(profileRows.length, 0, `${scenario.name}: owned rows removed`);

      assert.deepEqual(errors, [], `${scenario.name}: zero browser errors`);
      console.log(
        `E2E PASS ${scenario.name}: ${layout.viewport.join("x")} ${layout.bg}, export ${exported.measurements} measurement(s), account deleted`
      );
    }
  } finally {
    try {
      ws?.close();
    } catch {
      // ignore socket close failures
    }
    try {
      spawnSync("taskkill", ["/pid", String(browser.pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } catch {
      // ignore process cleanup failures
    }
    try {
      browser.kill();
    } catch {
      // ignore
    }
    await sleep(300);
    try {
      rmSync(profileDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup failures
    }
    for (const id of createdIds) await cleanupUser(id);
  }
});
