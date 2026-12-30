import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { createClient } = require("@supabase/supabase-js");

export const TEST_PASSWORD = "Phase3D-E2E-Pass!42";

export const SET_INPUT_HELPER = `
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

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function loadEnvFile() {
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

/** Loads `.env.local` defaults and validates the shared E2E environment. */
export function loadTestEnvironment() {
  for (const [key, value] of Object.entries(loadEnvFile())) {
    if (process.env[key] === undefined) process.env[key] = value;
  }

  const BASE_URL = (
    process.env.TEST_BASE_URL || "http://localhost:3000"
  ).replace(/\/+$/, "");
  const SUPABASE_URL = (
    process.env.NEXT_PUBLIC_SUPABASE_URL || ""
  ).replace(/\/+$/, "");
  const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "";
  const SERVICE_KEY = process.env.SUPABASE_SECRET_KEY || "";

  assert.ok(SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL is required");
  assert.ok(ANON_KEY, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required");
  assert.ok(
    SERVICE_KEY,
    "SUPABASE_SECRET_KEY is required (set it in .env.local, never commit it)"
  );

  return { BASE_URL, SUPABASE_URL, ANON_KEY, SERVICE_KEY };
}

export function createAdminClient(env) {
  return createClient(env.SUPABASE_URL, env.SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function findBrowser() {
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

/** Best-effort removal of a temp user's Storage objects and Auth account. */
export async function cleanupUser(admin, userId) {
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

/**
 * Launches a headless Edge/Chrome instance and connects a CDP session over
 * WebSocket. Tracks browser errors and allows test listeners (e.g. Fetch
 * interception) to subscribe to CDP events.
 */
export async function launchBrowser() {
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
  const errors = [];
  const allowedFailurePatterns = new Set();
  const requestUrls = new Map();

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

  async function setViewport(width, height, mobile = false) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: mobile ? 2 : 1,
      mobile,
    });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
  }

  async function login(email, password = TEST_PASSWORD) {
    await navigate(`${envBaseUrl()}/login`);
    const loginResult = await evaluate(`(() => {
      ${SET_INPUT_HELPER}
      const emailInput = document.querySelector('input[type="email"]');
      const passwordInput = document.querySelector('input[type="password"]');
      if (!emailInput || !passwordInput) return "missing-form";
      setVal(emailInput, ${JSON.stringify(email)});
      setVal(passwordInput, ${JSON.stringify(password)});
      document.querySelector('button[type="submit"]')?.click();
      return "submitted";
    })()`);
    assert.equal(loginResult, "submitted", "login form");
    await waitFor(
      async () => (await evaluate("location.pathname")) !== "/login",
      20000,
      "login redirect"
    );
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

  function addListener(listener) {
    listeners.push(listener);
  }

  function resetErrors() {
    errors.length = 0;
  }

  function getErrors() {
    return [...errors];
  }

  /** Allows expected network failures for URLs containing the pattern. */
  function allowFailedRequestsContaining(pattern) {
    allowedFailurePatterns.add(pattern);
  }

  function envBaseUrl() {
    return (process.env.TEST_BASE_URL || "http://localhost:3000").replace(
      /\/+$/,
      ""
    );
  }

  async function close() {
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
          if (message.error) {
            waiter.reject(new Error(JSON.stringify(message.error)));
          } else {
            waiter.resolve(message.result);
          }
        }
        return;
      }
      for (const listener of listeners) listener(message);
    });

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Log.enable");
    await send("Network.enable");

    addListener((message) => {
      if (message.method === "Network.requestWillBeSent") {
        requestUrls.set(
          message.params.requestId,
          message.params.request?.url ?? ""
        );
      } else if (message.method === "Runtime.exceptionThrown") {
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
        const entryUrl = message.params.entry.url ?? "";
        const expected = [...allowedFailurePatterns].some((pattern) =>
          entryUrl.includes(pattern)
        );
        if (!expected) {
          errors.push(`log: ${message.params.entry.text.slice(0, 200)}`);
        }
      } else if (
        message.method === "Network.responseReceived" &&
        message.params.response.status === 422
      ) {
        errors.push(`network: 422 on ${message.params.response.url}`);
      } else if (
        message.method === "Network.loadingFailed" &&
        !message.params.canceled
      ) {
        const url = requestUrls.get(message.params.requestId) ?? "";
        const expected = [...allowedFailurePatterns].some((pattern) =>
          url.includes(pattern)
        );
        if (!expected) {
          errors.push(
            `network: ${message.params.errorText} ${message.params.type}`
          );
        }
      }
    });
  } catch (error) {
    await close();
    throw error;
  }

  return {
    send,
    evaluate,
    waitFor,
    navigate,
    setViewport,
    login,
    waitForNotice,
    clickTheme,
    addListener,
    resetErrors,
    getErrors,
    allowFailedRequestsContaining,
    close,
  };
}
