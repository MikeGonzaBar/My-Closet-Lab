import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const { createServerClient } = require("@supabase/ssr");
const { createClient } = require("@supabase/supabase-js");
const sharp = require("sharp");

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

const fileEnv = loadEnvFile();
for (const [key, value] of Object.entries(fileEnv)) {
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
const PASSWORD = "Phase3D-Test-Pass!42";
const BUCKET = "closet-images";

function assertConfigured() {
  assert.ok(SUPABASE_URL, "NEXT_PUBLIC_SUPABASE_URL is required");
  assert.ok(ANON_KEY, "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is required");
  assert.ok(
    SERVICE_KEY,
    "SUPABASE_SECRET_KEY is required (set it in .env.local, never commit it)"
  );
}

function ok(condition, message) {
  assert.ok(condition, message);
}

function equal(actual, expected, message) {
  assert.equal(actual, expected, message);
}

function sameInstant(actual, expected, message) {
  assert.equal(
    typeof actual === "string" ? Date.parse(actual) : NaN,
    typeof expected === "string" ? Date.parse(expected) : NaN,
    message
  );
}

function expectStatus(response, expected, label) {
  const list = Array.isArray(expected) ? expected : [expected];
  assert.ok(
    list.includes(response.status),
    `${label}: expected ${list.join("/")}, got ${response.status}${
      response.data
        ? ` (${JSON.stringify(response.data).slice(0, 200)})`
        : ""
    }`
  );
}

async function api(
  path,
  { method = "GET", cookie, json, formData, headers = {} } = {}
) {
  const requestHeaders = { ...headers };
  if (cookie) requestHeaders.Cookie = cookie;
  let body;
  if (formData) {
    body = formData;
  } else if (json !== undefined) {
    requestHeaders["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: requestHeaders,
    body,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data, headers: response.headers };
}

async function rawApi(
  path,
  { method = "GET", cookie, body, contentType = "application/json" } = {}
) {
  const headers = { "Content-Type": contentType };
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(`${BASE_URL}${path}`, { method, headers, body });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

async function createUser(label, metadata = {}) {
  const suffix = `${Date.now()}.${randomUUID().slice(0, 8)}`;
  const email = `phase3d.${suffix}.${label}@example.com`;
  const result = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (result.error || !result.data.user) {
    throw new Error(`createUser(${label}) failed: ${result.error?.message}`);
  }
  return {
    id: result.data.user.id,
    email,
  };
}

async function signIn(email) {
  const jar = [];
  const client = createServerClient(SUPABASE_URL, ANON_KEY, {
    cookies: {
      getAll: () => jar.map((c) => ({ name: c.name, value: c.value })),
      setAll: (cookies) => {
        for (const cookie of cookies) {
          const index = jar.findIndex((c) => c.name === cookie.name);
          if (index >= 0) jar.splice(index, 1, cookie);
          else jar.push(cookie);
        }
      },
    },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (error || !data.user || !data.session) {
    throw new Error(`signIn failed: ${error?.message ?? "unknown"}`);
  }
  return {
    userId: data.user.id,
    accessToken: data.session.access_token,
    cookie: jar.map((c) => `${c.name}=${c.value}`).join("; "),
  };
}

async function uploadRaw({
  cookie,
  buffer,
  type,
  filename,
  itemId,
  kind,
  omitFile = false,
}) {
  const formData = new FormData();
  if (!omitFile) formData.append("file", new Blob([buffer], { type }), filename);
  if (itemId !== undefined) formData.append("itemId", itemId);
  if (kind !== undefined) formData.append("kind", kind);
  return api("/api/closet/upload", { method: "POST", cookie, formData });
}

function pathFor(userId, itemId, kind, token = randomUUID(), suffix = "") {
  return `${userId}/${itemId}/${kind}/${token}${suffix}.webp`;
}

function expectSignedStorageUrl(url, label) {
  ok(
    typeof url === "string" &&
      url.startsWith(`${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/`) &&
      url.includes("token="),
    `${label}: expected a short-lived signed Storage URL`
  );
}

function expectNoPublicOrInlineMedia(jsonText, label) {
  ok(
    !jsonText.includes("/object/public/"),
    `${label}: must not expose public Storage URLs`
  );
  ok(!jsonText.includes("data:image"), `${label}: must not persist data URLs`);
}

async function storageDownload({ accessToken, path }) {
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/authenticated/${BUCKET}/${path}?t=${Date.now()}-${randomUUID()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}`, apikey: ANON_KEY },
    }
  );
  const buffer = response.ok
    ? Buffer.from(await response.arrayBuffer())
    : null;
  return {
    status: response.status,
    ok: response.ok,
    contentType: response.headers.get("content-type") || "",
    buffer,
  };
}

async function storageSign({ accessToken, path, expiresIn = 60 }) {
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/sign/${BUCKET}/${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: ANON_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn }),
    }
  );
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data };
}

async function storageUploadDirect({ accessToken, path, buffer, type }) {
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: ANON_KEY,
        "Content-Type": type,
      },
      body: buffer,
    }
  );
  return { status: response.status, ok: response.ok };
}

async function storageDeleteDirect({ accessToken, path }) {
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}`, apikey: ANON_KEY },
    }
  );
  return { status: response.status, ok: response.ok };
}

async function rest(
  path,
  { method = "GET", accessToken, body, prefer } = {}
) {
  const headers = { apikey: ANON_KEY };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, ok: response.ok, data };
}

function expectRlsDenied(result, label) {
  ok(
    result.status >= 400,
    `${label}: expected denial, got ${result.status} (${JSON.stringify(result.data).slice(0, 200)})`
  );
}

function expectNoRowsAffected(result, label) {
  if (result.status >= 400) return;
  const rows = Array.isArray(result.data) ? result.data : [];
  equal(rows.length, 0, `${label}: expected 0 rows affected`);
}

async function restInsert(table, row, accessToken, label) {
  const result = await rest(table, {
    method: "POST",
    accessToken,
    body: row,
    prefer: "return=representation",
  });
  ok(
    result.status === 200 || result.status === 201,
    `${label}: expected insert success, got ${result.status} (${JSON.stringify(result.data).slice(0, 200)})`
  );
  return Array.isArray(result.data) ? result.data[0] : result.data;
}

async function listUserObjects(userId) {
  const paths = [];
  async function walk(prefix) {
    let offset = 0;
    while (true) {
      const { data, error } = await admin.storage
        .from(BUCKET)
        .list(prefix, { limit: 100, offset });
      if (error) throw new Error(`admin list failed: ${error.message}`);
      if (!data || data.length === 0) break;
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
  return paths;
}

async function removeUserObjects(userId) {
  const paths = await listUserObjects(userId);
  for (let index = 0; index < paths.length; index += 100) {
    const { error } = await admin.storage
      .from(BUCKET)
      .remove(paths.slice(index, index + 100));
    if (error) throw new Error(`cleanup remove failed: ${error.message}`);
  }
  return paths.length;
}

async function forceCleanupUser(userId) {
  try {
    await removeUserObjects(userId);
  } catch (error) {
    console.log(`cleanup storage warning: ${error.message}`);
  }
  try {
    await admin.auth.admin.deleteUser(userId);
  } catch {
    // User may already have been deleted through the API.
  }
}

async function makeFixtures() {
  const exifJpeg = await sharp({
    create: {
      width: 800,
      height: 600,
      channels: 3,
      background: { r: 180, g: 70, b: 50 },
    },
  })
    .withExif({
      IFD0: {
        Make: "ClosetLabTestCam",
        Model: "SecretModelX",
        ImageDescription: "SecretDescription",
      },
      IFD3: {
        GPSLatitudeRef: "S",
        GPSLatitude: "34/1 36/1 0/1",
        GPSLongitudeRef: "W",
        GPSLongitude: "58/1 22/1 0/1",
      },
    })
    .withMetadata({ orientation: 6 })
    .jpeg({ quality: 90 })
    .toBuffer();

  const replacementJpeg = await sharp({
    create: {
      width: 1000,
      height: 750,
      channels: 3,
      background: { r: 40, g: 90, b: 130 },
    },
  })
    .jpeg({ quality: 88 })
    .toBuffer();

  const tagPng = await sharp({
    create: {
      width: 1200,
      height: 900,
      channels: 4,
      background: { r: 240, g: 235, b: 220, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  const stagedWebp = await sharp({
    create: {
      width: 300,
      height: 200,
      channels: 3,
      background: { r: 20, g: 60, b: 100 },
    },
  })
    .webp({ quality: 80 })
    .toBuffer();

  const gifBytes = Buffer.from(
    "GIF89a\x01\x00\x01\x00\x80\x00\x00\x00\x00\x00\xff\xff\xff!\xf9\x04\x01\x00\x00\x00\x00,\x00\x00\x00\x00\x01\x00\x01\x00\x00\x02\x02D\x01\x00;",
    "latin1"
  );

  return { exifJpeg, replacementJpeg, tagPng, stagedWebp, gifBytes };
}

function baseItemPayload(overrides = {}) {
  return {
    name: "Phase 3D Linen Overshirt",
    category: "tops",
    subcategory: "Overshirt",
    color: "Oat",
    brand: "Atelier Test",
    size: "M",
    fit: "Relaxed",
    fabric: "Linen",
    seasons: ["spring", "summer"],
    styleTags: ["layering", "test"],
    formality: "smart-casual",
    status: "available",
    imageUrl: "",
    imageAlt: "Oat linen overshirt",
    favorite: false,
    ...overrides,
  };
}

assertConfigured();

const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

test("Phase 3D live account, closet, Storage, export, and deletion API", async (t) => {
  let userA;
  let userB;
  let firstMeasurementId = null;
  let outfitHistoryA = null;
  let outfitHistoryB = null;
  const createdIds = [];

  try {
    await t.test("test server is reachable", async () => {
      const response = await fetch(`${BASE_URL}/login`).catch(() => null);
      ok(
        response && response.ok,
        `Expected the app at ${BASE_URL} (set TEST_BASE_URL and start the production server first)`
      );
    });

    const fixtures = await makeFixtures();
    const createdA = await createUser("a", { display_name: "Phase 3D A" });
    const createdB = await createUser("b", { display_name: "Phase 3D B" });
    createdIds.push(createdA.id, createdB.id);
    userA = { ...createdA, ...(await signIn(createdA.email)) };
    userB = { ...createdB, ...(await signIn(createdB.email)) };
    equal(userA.userId, userA.id, "user A session matches created user");
    equal(userB.userId, userB.id, "user B session matches created user");

    await t.test("anonymous requests are rejected with 401", async () => {
      const checks = [
        ["GET", "/api/profile"],
        ["PATCH", "/api/profile", { displayName: "Anon" }],
        ["GET", "/api/preferences"],
        ["PATCH", "/api/preferences", { preferredFit: "Slim" }],
        ["GET", "/api/measurements"],
        ["POST", "/api/measurements", { unit: "cm", heightCm: 170 }],
        ["GET", `/api/measurements/${randomUUID()}`],
        ["GET", "/api/closet"],
        ["POST", "/api/closet", baseItemPayload()],
        ["GET", `/api/closet/${randomUUID()}`],
        ["DELETE", `/api/closet/${randomUUID()}`],
        ["POST", "/api/closet/analyze", { textContext: "Anon coat" }],
        ["POST", "/api/outfits/analyze", { prompt: "Anon dinner" }],
        ["GET", "/api/profile/export"],
        ["POST", "/api/account/delete", { confirmation: "DELETE" }],
      ];
      for (const [method, path, json] of checks) {
        const response = await api(path, { method, json });
        expectStatus(response, 401, `anonymous ${method} ${path}`);
      }
      const upload = await uploadRaw({
        buffer: fixtures.exifJpeg,
        type: "image/jpeg",
        filename: "anon.jpg",
        itemId: randomUUID(),
        kind: "primary",
      });
      expectStatus(upload, 401, "anonymous upload");
      const cleanup = await api("/api/closet/upload", {
        method: "DELETE",
        json: { paths: [pathFor(userA.id, randomUUID(), "primary")] },
      });
      expectStatus(cleanup, 401, "anonymous upload cleanup");
    });

    await t.test("profile GET/PATCH validates and isolates users", async () => {
      const initial = await api("/api/profile", { cookie: userA.cookie });
      expectStatus(initial, 200, "profile GET A");
      equal(initial.data.profile.id, userA.id, "profile row belongs to A");

      for (const [label, json] of [
        ["empty patch", {}],
        ["blank display name", { displayName: "   " }],
        ["invalid email", { email: "not-an-email" }],
        ["invalid unit", { unitPreference: "yards" }],
        ["unknown field", { displayName: "Valid", isAdmin: true }],
      ]) {
        const response = await api("/api/profile", {
          method: "PATCH",
          cookie: userA.cookie,
          json,
        });
        expectStatus(response, 422, `profile patch rejects ${label}`);
      }

      const saved = await api("/api/profile", {
        method: "PATCH",
        cookie: userA.cookie,
        json: {
          displayName: "Ava Phase Three",
          email: "ava.phase3@example.com",
          location: "Austin",
          unitPreference: "cm",
        },
      });
      expectStatus(saved, 200, "profile PATCH A");
      equal(saved.data.profile.display_name, "Ava Phase Three");
      equal(saved.data.profile.initials, "AP");
      equal(saved.data.profile.unit_preference, "cm");
      equal(saved.data.profile.location, "Austin");

      const reloaded = await api("/api/profile", { cookie: userA.cookie });
      expectStatus(reloaded, 200, "profile reload A");
      equal(reloaded.data.profile.email, "ava.phase3@example.com");

      const savedB = await api("/api/profile", {
        method: "PATCH",
        cookie: userB.cookie,
        json: {
          displayName: "Ben Phase Three",
          location: null,
          unitPreference: "in",
        },
      });
      expectStatus(savedB, 200, "profile PATCH B");
      equal(savedB.data.profile.display_name, "Ben Phase Three");

      const profileA = await api("/api/profile", { cookie: userA.cookie });
      equal(
        profileA.data.profile.display_name,
        "Ava Phase Three",
        "B's profile update did not change A"
      );
      const metadataA = await admin.auth.admin.getUserById(userA.id);
      equal(
        metadataA.data.user?.user_metadata?.display_name,
        "Ava Phase Three",
        "auth metadata mirrored A's live profile"
      );
    });

    await t.test("preferences GET/PATCH validates and isolates users", async () => {
      const initial = await api("/api/preferences", { cookie: userA.cookie });
      expectStatus(initial, 200, "preferences GET A");

      for (const [label, json] of [
        ["empty patch", {}],
        ["non-array styles", { preferredStyles: "Minimalist" }],
        ["blank preferred fit", { preferredFit: "  " }],
        ["unknown field", { preferredFit: "Slim", admin: true }],
      ]) {
        const response = await api("/api/preferences", {
          method: "PATCH",
          cookie: userA.cookie,
          json,
        });
        expectStatus(response, 422, `preferences patch rejects ${label}`);
      }

      const savedA = await api("/api/preferences", {
        method: "PATCH",
        cookie: userA.cookie,
        json: {
          preferredStyles: ["Minimalist", "Smart Casual"],
          avoidStyles: ["Neon"],
          preferredFit: "Relaxed",
          preferredColors: ["Indigo", "Oatmeal"],
          avoidedColors: ["Neon"],
        },
      });
      expectStatus(savedA, 200, "preferences PATCH A");
      equal(savedA.data.preferences.preferred_fit, "Relaxed");
      equal(savedA.data.preferences.preferred_styles.length, 2);

      const partial = await api("/api/preferences", {
        method: "PATCH",
        cookie: userA.cookie,
        json: { preferredFit: "Slim" },
      });
      expectStatus(partial, 200, "preferences partial PATCH A");
      equal(partial.data.preferences.preferred_fit, "Slim");
      equal(
        partial.data.preferences.preferred_styles.length,
        2,
        "partial preference patch preserved styles"
      );

      const savedB = await api("/api/preferences", {
        method: "PATCH",
        cookie: userB.cookie,
        json: {
          preferredStyles: ["Heritage"],
          avoidStyles: [],
          preferredFit: "Regular",
          preferredColors: ["Olive"],
          avoidedColors: ["Pastel pink"],
        },
      });
      expectStatus(savedB, 200, "preferences PATCH B");

      const reloadedA = await api("/api/preferences", {
        cookie: userA.cookie,
      });
      equal(
        reloadedA.data.preferences.preferred_colors.join(","),
        "Indigo,Oatmeal",
        "B's preferences did not change A"
      );
    });

    await t.test("measurements append history, validate, and isolate owners", async () => {
      const initial = await api("/api/measurements", { cookie: userA.cookie });
      expectStatus(initial, 200, "measurements GET A");
      ok(Array.isArray(initial.data.measurements), "measurements is an array");

      for (const [label, json] of [
        ["negative height", { unit: "cm", heightCm: -5 }],
        ["zero weight", { unit: "cm", weightKg: 0 }],
        ["no values", { unit: "cm", notes: "blank" }],
        ["invalid unit", { unit: "yards", heightCm: 170 }],
        ["string value", { unit: "cm", heightCm: "170" }],
        ["unknown field", { unit: "cm", heightCm: 170, userId: userB.id }],
        ["invalid recordedAt", { unit: "cm", heightCm: 170, recordedAt: "not-a-date" }],
      ]) {
        const response = await api("/api/measurements", {
          method: "POST",
          cookie: userA.cookie,
          json,
        });
        expectStatus(response, 422, `measurement create rejects ${label}`);
      }

      const first = await api("/api/measurements", {
        method: "POST",
        cookie: userA.cookie,
        json: {
          unit: "cm",
          heightCm: 170.5,
          weightKg: 65.2,
          chestCm: 92,
          waistCm: 74,
          notes: "first",
        },
      });
      expectStatus(first, 201, "measurement create A first");
      const firstId = first.data.measurement.id;
      firstMeasurementId = firstId;
      equal(first.data.measurement.user_id, userA.id);
      equal(Number(first.data.measurement.height_cm), 170.5);

      const futureRecordedAt = new Date(Date.now() + 60_000).toISOString();
      const second = await api("/api/measurements", {
        method: "POST",
        cookie: userA.cookie,
        json: {
          unit: "in",
          heightCm: 171,
          recordedAt: futureRecordedAt,
          notes: "second",
        },
      });
      expectStatus(second, 201, "measurement create A second");
      const secondId = second.data.measurement.id;
      ok(secondId !== firstId, "measurements append rather than overwrite");

      const list = await api("/api/measurements", { cookie: userA.cookie });
      expectStatus(list, 200, "measurements GET A after create");
      equal(list.data.measurements.length, 2, "history has two records");
      equal(list.data.measurements[0].id, secondId, "newest recorded_at first");

      const patched = await api(`/api/measurements/${firstId}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: { weightKg: 66.5, notes: "updated" },
      });
      expectStatus(patched, 200, "measurement PATCH own");
      equal(Number(patched.data.measurement.weight_kg), 66.5);
      equal(Number(patched.data.measurement.height_cm), 170.5);

      const invalidPatch = await api(`/api/measurements/${firstId}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: { waistCm: 0 },
      });
      expectStatus(invalidPatch, 422, "measurement PATCH rejects zero");

      const malformedPatch = await api("/api/measurements/not-a-uuid", {
        method: "PATCH",
        cookie: userA.cookie,
        json: { weightKg: 66 },
      });
      expectStatus(malformedPatch, 404, "measurement PATCH malformed id");
      const missingPatch = await api(`/api/measurements/${randomUUID()}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: { weightKg: 66 },
      });
      expectStatus(missingPatch, 404, "measurement PATCH missing id");

      const crossPatch = await api(`/api/measurements/${firstId}`, {
        method: "PATCH",
        cookie: userB.cookie,
        json: { weightKg: 99 },
      });
      expectStatus(crossPatch, 404, "measurement PATCH by other user");
      const crossGet = await api(`/api/measurements/${firstId}`, {
        cookie: userB.cookie,
      });
      expectStatus(crossGet, 404, "measurement GET by other user");
      const stillOwn = await api("/api/measurements", { cookie: userA.cookie });
      const unchanged = stillOwn.data.measurements.find(
        (row) => row.id === firstId
      );
      equal(Number(unchanged.weight_kg), 66.5, "other user's patch had no effect");

      const crossDelete = await api(`/api/measurements/${firstId}`, {
        method: "DELETE",
        cookie: userB.cookie,
      });
      expectStatus(crossDelete, 404, "measurement DELETE by other user");

      const listB = await api("/api/measurements", { cookie: userB.cookie });
      expectStatus(listB, 200, "measurements GET B");
      equal(
        listB.data.measurements.some((row) =>
          [firstId, secondId].includes(row.id)
        ),
        false,
        "B cannot list A's measurements"
      );

      const removed = await api(`/api/measurements/${secondId}`, {
        method: "DELETE",
        cookie: userA.cookie,
      });
      expectStatus(removed, 200, "measurement DELETE own");
      equal(removed.data.deletedId, secondId);

      const removedAgain = await api(`/api/measurements/${secondId}`, {
        method: "DELETE",
        cookie: userA.cookie,
      });
      expectStatus(removedAgain, 404, "measurement DELETE already deleted");
      const malformedDelete = await api("/api/measurements/nope", {
        method: "DELETE",
        cookie: userA.cookie,
      });
      expectStatus(malformedDelete, 404, "measurement DELETE malformed id");
    });

    const itemA = randomUUID();
    const itemB = randomUUID();
    let upPrimary;
    let upTag;
    let upReplacement;
    let upB;

    await t.test("private uploads validate, strip metadata, and isolate Storage", async () => {
      const missingFile = await uploadRaw({
        cookie: userA.cookie,
        itemId: itemA,
        kind: "primary",
        omitFile: true,
        buffer: Buffer.alloc(0),
        type: "image/jpeg",
        filename: "missing.jpg",
      });
      expectStatus(missingFile, 422, "upload missing file");

      const badMime = await uploadRaw({
        cookie: userA.cookie,
        buffer: fixtures.gifBytes,
        type: "image/gif",
        filename: "photo.gif",
        itemId: itemA,
        kind: "primary",
      });
      expectStatus(badMime, 415, "upload disallowed MIME");

      const mismatch = await uploadRaw({
        cookie: userA.cookie,
        buffer: fixtures.exifJpeg,
        type: "image/jpeg",
        filename: "photo.png",
        itemId: itemA,
        kind: "primary",
      });
      expectStatus(mismatch, 415, "upload extension mismatch");

      const corrupt = await uploadRaw({
        cookie: userA.cookie,
        buffer: Buffer.from("not an image", "utf8"),
        type: "image/jpeg",
        filename: "corrupt.jpg",
        itemId: itemA,
        kind: "primary",
      });
      expectStatus(corrupt, 422, "upload corrupt image");

      const oversized = await uploadRaw({
        cookie: userA.cookie,
        buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
        type: "image/jpeg",
        filename: "huge.jpg",
        itemId: itemA,
        kind: "primary",
      });
      expectStatus(oversized, 413, "upload over 10 MiB");
      equal(
        (await listUserObjects(userA.id)).length,
        0,
        "rejected uploads leave no Storage objects"
      );

      const primary = await uploadRaw({
        cookie: userA.cookie,
        buffer: fixtures.exifJpeg,
        type: "image/jpeg",
        filename: "garment.jpg",
        itemId: itemA,
        kind: "primary",
      });
      expectStatus(primary, 201, "upload valid JPEG");
      upPrimary = primary.data.image;
      ok(
        new RegExp(`^${userA.id}/${itemA}/primary/[0-9a-f-]{36}\\.webp$`).test(
          upPrimary.storagePath
        ),
        "owner/item/kind path layout"
      );
      equal(
        upPrimary.thumbnailPath,
        upPrimary.storagePath.replace(/\.webp$/, "-thumb.webp"),
        "thumbnail sibling path"
      );
      equal(upPrimary.width, 600, "orientation applied width");
      equal(upPrimary.height, 800, "orientation applied height");
      equal(upPrimary.thumbnailWidth, 360, "thumbnail width");
      equal(upPrimary.thumbnailHeight, 480, "thumbnail height");
      expectNoPublicOrInlineMedia(JSON.stringify(primary.data), "upload response");

      const ownerOriginal = await storageDownload({
        accessToken: userA.accessToken,
        path: upPrimary.storagePath,
      });
      ok(ownerOriginal.ok, "owner can download private original");
      const originalMeta = await sharp(ownerOriginal.buffer).metadata();
      equal(originalMeta.format, "webp", "processed original is WebP");
      equal(originalMeta.width, 600);
      equal(originalMeta.height, 800);
      equal(originalMeta.exif, undefined, "original EXIF stripped");
      const originalText = ownerOriginal.buffer.toString("latin1");
      for (const marker of [
        "ClosetLabTestCam",
        "SecretModelX",
        "SecretDescription",
        "GPSLatitude",
        "Exif",
      ]) {
        ok(
          !originalText.includes(marker),
          `processed original does not contain ${marker}`
        );
      }

      const ownerThumb = await storageDownload({
        accessToken: userA.accessToken,
        path: upPrimary.thumbnailPath,
      });
      ok(ownerThumb.ok, "owner can download thumbnail");
      const thumbMeta = await sharp(ownerThumb.buffer).metadata();
      equal(thumbMeta.format, "webp");
      equal(thumbMeta.width, 360);
      equal(thumbMeta.height, 480);
      equal(thumbMeta.exif, undefined, "thumbnail EXIF stripped");

      const anonymousPublic = await fetch(
        `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${upPrimary.storagePath}`
      );
      ok(!anonymousPublic.ok, "private bucket object is not public");

      const otherDownload = await storageDownload({
        accessToken: userB.accessToken,
        path: upPrimary.storagePath,
      });
      ok(!otherDownload.ok, "other user cannot download object");

      const otherSign = await storageSign({
        accessToken: userB.accessToken,
        path: upPrimary.storagePath,
      });
      ok(
        !(otherSign.status >= 200 && otherSign.status < 300),
        "other user cannot sign object"
      );

      const otherDelete = await storageDeleteDirect({
        accessToken: userB.accessToken,
        path: upPrimary.storagePath,
      });
      ok(!otherDelete.ok, "other user cannot delete object");
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upPrimary.storagePath,
          })
        ).ok,
        "owner object remains after other user's delete attempt"
      );

      const otherUpload = await storageUploadDirect({
        accessToken: userB.accessToken,
        path: pathFor(userA.id, randomUUID(), "primary"),
        buffer: fixtures.stagedWebp,
        type: "image/webp",
      });
      ok(!otherUpload.ok, "other user cannot upload into A's folder");

      const crossCleanup = await api("/api/closet/upload", {
        method: "DELETE",
        cookie: userB.cookie,
        json: { paths: [upPrimary.storagePath] },
      });
      expectStatus(crossCleanup, 403, "other user cannot clean up A's uploads");

      const tag = await uploadRaw({
        cookie: userA.cookie,
        buffer: fixtures.tagPng,
        type: "image/png",
        filename: "label.png",
        itemId: itemA,
        kind: "tag",
      });
      expectStatus(tag, 201, "upload valid PNG tag");
      upTag = tag.data.image;
      ok(
        upTag.storagePath.includes(`/${itemA}/tag/`),
        "tag stored under tag kind"
      );

      const userBUpload = await uploadRaw({
        cookie: userB.cookie,
        buffer: fixtures.exifJpeg,
        type: "image/jpeg",
        filename: "other-garment.jpg",
        itemId: itemB,
        kind: "primary",
      });
      expectStatus(userBUpload, 201, "upload valid B JPEG");
      upB = userBUpload.data.image;
      ok(
        upB.storagePath.startsWith(`${userB.id}/${itemB}/primary/`),
        "B's media lives in B's folder"
      );
    });

    await t.test("closet create validates private paths, persists signed reads, and isolates users", async () => {
      const nonexistentPath = pathFor(userA.id, itemA, "primary");
      const nonexistent = await api("/api/closet", {
        method: "POST",
        cookie: userA.cookie,
        json: baseItemPayload({
          id: itemA,
          primaryImage: {
            storagePath: nonexistentPath,
            thumbnailPath: nonexistentPath.replace(/\.webp$/, "-thumb.webp"),
            url: "",
            alt: "missing",
          },
        }),
      });
      expectStatus(nonexistent, 422, "create rejects nonexistent upload");

      const crossUser = await api("/api/closet", {
        method: "POST",
        cookie: userA.cookie,
        json: baseItemPayload({
          id: itemA,
          primaryImage: {
            storagePath: pathFor(userB.id, itemA, "primary"),
            url: "",
            alt: "cross",
          },
        }),
      });
      expectStatus(crossUser, 422, "create rejects other user's path");

      const wrongKind = await api("/api/closet", {
        method: "POST",
        cookie: userA.cookie,
        json: baseItemPayload({
          id: itemA,
          primaryImage: {
            storagePath: upTag.storagePath,
            thumbnailPath: upTag.thumbnailPath,
            url: "",
            alt: "wrong kind",
          },
        }),
      });
      expectStatus(wrongKind, 422, "create rejects tag path as primary");

      const invalidFields = await api("/api/closet", {
        method: "POST",
        cookie: userA.cookie,
        json: {
          id: itemA,
          name: "",
          category: "spacesuits",
          formality: "black-tie",
        },
      });
      expectStatus(invalidFields, 422, "create rejects invalid fields");

      const createA = await api("/api/closet", {
        method: "POST",
        cookie: userA.cookie,
        json: baseItemPayload({
          id: itemA,
          primaryImage: {
            storagePath: upPrimary.storagePath,
            thumbnailPath: upPrimary.thumbnailPath,
            width: upPrimary.width,
            height: upPrimary.height,
            thumbnailWidth: upPrimary.thumbnailWidth,
            thumbnailHeight: upPrimary.thumbnailHeight,
            url: "",
            alt: "Oat linen overshirt",
          },
          tagImage: {
            storagePath: upTag.storagePath,
            thumbnailPath: upTag.thumbnailPath,
            width: upTag.width,
            height: upTag.height,
            thumbnailWidth: upTag.thumbnailWidth,
            thumbnailHeight: upTag.thumbnailHeight,
            url: "",
            alt: "Care label",
          },
          garmentMeasurement: {
            unit: "cm",
            chest: 100,
            waist: 88,
            length: 74,
            notes: "Flat measurement",
          },
        }),
      });
      expectStatus(createA, 201, "create valid item A");
      const created = createA.data.item;
      equal(created.id, itemA);
      equal(created.user_id, userA.id);
      expectSignedStorageUrl(created.image_url, "item primary signed URL");
      expectSignedStorageUrl(
        created.image_thumbnail_url,
        "item thumbnail signed URL"
      );
      equal(created.item_images.length, 2, "two image rows persisted");
      const signedPrimary = created.item_images.find(
        (image) => image.is_primary === true
      );
      const signedTag = created.item_images.find(
        (image) => image.is_primary === false
      );
      expectSignedStorageUrl(signedPrimary.url, "primary image row signed URL");
      expectSignedStorageUrl(
        signedPrimary.thumbnail_url,
        "primary image thumbnail signed URL"
      );
      expectSignedStorageUrl(signedTag.url, "tag image row signed URL");
      equal(created.garment_measurements.length, 1, "measurement persisted");
      expectNoPublicOrInlineMedia(JSON.stringify(createA.data), "create response");

      const signedFetch = await fetch(created.image_thumbnail_url);
      ok(signedFetch.ok, "signed thumbnail URL fetches successfully");
      ok(
        (signedFetch.headers.get("content-type") || "").includes("image/webp"),
        "signed thumbnail returns WebP"
      );
      const tampered = await fetch(
        created.image_thumbnail_url.replace(/token=[^&]+/, "token=invalid")
      );
      ok(!tampered.ok, "tampered signed URL is rejected");

      const duplicate = await api("/api/closet", {
        method: "POST",
        cookie: userA.cookie,
        json: baseItemPayload({
          id: itemA,
          primaryImage: {
            storagePath: upPrimary.storagePath,
            thumbnailPath: upPrimary.thumbnailPath,
            url: "",
            alt: "duplicate",
          },
        }),
      });
      expectStatus(duplicate, 409, "duplicate item id rejected before cleanup");
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upPrimary.storagePath,
          })
        ).ok,
        "duplicate create did not remove original media"
      );

      const listA = await api("/api/closet", { cookie: userA.cookie });
      expectStatus(listA, 200, "closet GET A");
      equal(listA.data.items.length, 1, "A sees only their item");
      expectSignedStorageUrl(
        listA.data.items[0].image_thumbnail_url,
        "list signed thumbnail"
      );

      const listB = await api("/api/closet", { cookie: userB.cookie });
      expectStatus(listB, 200, "closet GET B");
      equal(listB.data.items.length, 0, "B sees none of A's items");

      const detailB = await api(`/api/closet/${itemA}`, {
        cookie: userB.cookie,
      });
      expectStatus(detailB, 404, "B cannot read A's item");
      const patchB = await api(`/api/closet/${itemA}`, {
        method: "PATCH",
        cookie: userB.cookie,
        json: { name: "Stolen" },
      });
      expectStatus(patchB, 404, "B cannot patch A's item");
      const deleteB = await api(`/api/closet/${itemA}`, {
        method: "DELETE",
        cookie: userB.cookie,
      });
      expectStatus(deleteB, 404, "B cannot archive A's item");

      const createB = await api("/api/closet", {
        method: "POST",
        cookie: userB.cookie,
        json: baseItemPayload({
          id: itemB,
          name: "Phase 3D Other Jacket",
          category: "outerwear",
          primaryImage: {
            storagePath: upB.storagePath,
            thumbnailPath: upB.thumbnailPath,
            width: upB.width,
            height: upB.height,
            thumbnailWidth: upB.thumbnailWidth,
            thumbnailHeight: upB.thumbnailHeight,
            url: "",
            alt: "B jacket",
          },
        }),
      });
      expectStatus(createB, 201, "create valid item B");
      equal(createB.data.item.id, itemB);
    });

    await t.test("AI analyze endpoints are auth-gated, validated, and advisory", async () => {
      for (const [label, json] of [
        ["empty body", {}],
        ["blank description", { textContext: "   " }],
        ["tag-only without garment", { tagImageUrl: "https://example.com/tag.jpg" }],
      ]) {
        const response = await api("/api/closet/analyze", {
          method: "POST",
          cookie: userA.cookie,
          json,
        });
        expectStatus(response, 422, `closet analyze rejects ${label}`);
      }

      for (const [label, json] of [
        ["empty prompt", { prompt: "   " }],
        ["non-string prompt", { prompt: 42 }],
        [
          "oversized item list",
          {
            prompt: "Dinner",
            itemIds: Array.from({ length: 201 }, () => randomUUID()),
          },
        ],
      ]) {
        const response = await api("/api/outfits/analyze", {
          method: "POST",
          cookie: userA.cookie,
          json,
        });
        expectStatus(response, 422, `outfits analyze rejects ${label}`);
      }

      const before = await api("/api/closet", { cookie: userA.cookie });
      expectStatus(before, 200, "closet list before analyze");

      const garment = await api("/api/closet/analyze", {
        method: "POST",
        cookie: userA.cookie,
        json: {
          garmentImageUrl: "https://example.com/coat.jpg",
          textContext: "Charcoal wool overcoat",
        },
      });
      expectStatus(garment, 200, "garment analyze accepts valid input");
      ok(
        garment.data && typeof garment.data.suggestion === "object",
        "garment analyze returns a suggestion"
      );
      equal(
        garment.data.suggestion.requiresReview,
        true,
        "garment suggestion requires review"
      );
      ok(
        typeof garment.data.provider === "string",
        "garment analyze reports provider"
      );
      equal(
        JSON.stringify(garment.data).includes("data:image"),
        false,
        "garment analyze echoes no inline media"
      );

      const request = await api("/api/outfits/analyze", {
        method: "POST",
        cookie: userA.cookie,
        json: { prompt: "Minimalist dinner, no denim", itemIds: [itemA] },
      });
      expectStatus(request, 200, "outfit request analyze accepts valid input");
      ok(
        request.data && typeof request.data.request === "object",
        "outfit analyze returns editable constraints"
      );
      equal(
        request.data.request.requiresReview,
        true,
        "outfit request requires review"
      );
      ok(
        Array.isArray(request.data.request.styles),
        "outfit request includes styles list"
      );
      ok(
        typeof request.data.provider === "string",
        "outfit analyze reports provider"
      );

      const after = await api("/api/closet", { cookie: userA.cookie });
      expectStatus(after, 200, "closet list after analyze");
      equal(
        after.data.items.length,
        before.data.items.length,
        "analyze endpoints do not persist wardrobe changes"
      );
    });

    await t.test("closet edit replaces media, removes tags, rolls back, and archives/restores", async () => {
      const replaceUpload = await uploadRaw({
        cookie: userA.cookie,
        buffer: fixtures.replacementJpeg,
        type: "image/jpeg",
        filename: "replacement.jpg",
        itemId: itemA,
        kind: "primary",
      });
      expectStatus(replaceUpload, 201, "upload replacement");
      upReplacement = replaceUpload.data.image;

      const invalidPatch = await api(`/api/closet/${itemA}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: { name: "" },
      });
      expectStatus(invalidPatch, 422, "PATCH rejects invalid payload");
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upPrimary.storagePath,
          })
        ).ok,
        "invalid PATCH leaves existing media intact"
      );

      const patched = await api(`/api/closet/${itemA}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: {
          name: "Phase 3D Replaced Overshirt",
          primaryImage: {
            storagePath: upReplacement.storagePath,
            thumbnailPath: upReplacement.thumbnailPath,
            width: upReplacement.width,
            height: upReplacement.height,
            thumbnailWidth: upReplacement.thumbnailWidth,
            thumbnailHeight: upReplacement.thumbnailHeight,
            url: "",
            alt: "Replacement overshirt",
          },
          tagImage: null,
        },
      });
      expectStatus(patched, 200, "PATCH replace primary and remove tag");
      const updated = patched.data.item;
      equal(updated.name, "Phase 3D Replaced Overshirt");
      equal(updated.item_images.length, 1, "tag image row removed");
      equal(updated.item_images[0].is_primary, true);
      equal(updated.item_images[0].storage_path, upReplacement.storagePath);
      expectSignedStorageUrl(updated.image_url, "replaced primary signed URL");
      expectSignedStorageUrl(
        updated.image_thumbnail_url,
        "replaced thumbnail signed URL"
      );

      const remainingObjects = await listUserObjects(userA.id);
      for (const path of [
        upPrimary.storagePath,
        upPrimary.thumbnailPath,
        upTag.storagePath,
        upTag.thumbnailPath,
      ]) {
        ok(
          !remainingObjects.includes(path) &&
            !(await storageDownload({ accessToken: userA.accessToken, path })).ok,
          `replaced/removed object deleted: ${path} (remaining: ${remainingObjects.join(", ")})`
        );
      }
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upReplacement.storagePath,
          })
        ).ok,
        "new replacement original remains"
      );
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upReplacement.thumbnailPath,
          })
        ).ok,
        "new replacement thumbnail remains"
      );

      const crossPathPatch = await api(`/api/closet/${itemA}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: {
          primaryImage: {
            storagePath: pathFor(userB.id, itemA, "primary"),
            url: "",
            alt: "cross",
          },
        },
      });
      expectStatus(crossPathPatch, 422, "PATCH rejects cross-owner path");

      const archived = await api(`/api/closet/${itemA}`, {
        method: "DELETE",
        cookie: userA.cookie,
      });
      expectStatus(archived, 200, "DELETE archives item");
      const dbArchived = await admin
        .from("wardrobe_items")
        .select("status, archived_at")
        .eq("id", itemA)
        .single();
      equal(dbArchived.data.status, "archived", "soft archive status");
      ok(dbArchived.data.archived_at, "archived_at set");
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upReplacement.storagePath,
          })
        ).ok,
        "archive retains private media"
      );

      const activeList = await api("/api/closet?availability=available", {
        cookie: userA.cookie,
      });
      expectStatus(activeList, 200, "active list after archive");
      equal(activeList.data.items.length, 0, "archived item leaves active list");
      const archivedList = await api("/api/closet?availability=archived", {
        cookie: userA.cookie,
      });
      expectStatus(archivedList, 200, "archived list");
      equal(archivedList.data.items.length, 1, "archived item visible in archive");

      const restored = await api(`/api/closet/${itemA}`, {
        method: "PATCH",
        cookie: userA.cookie,
        json: { status: "available" },
      });
      expectStatus(restored, 200, "restore item");
      equal(restored.data.item.archived_at, null, "archived_at cleared");
      const restoredList = await api("/api/closet?availability=available", {
        cookie: userA.cookie,
      });
      expectStatus(restoredList, 200, "active list after restore");
      equal(restoredList.data.items.length, 1, "restored item returns to active");
    });

    await t.test("outfit and history tables enforce owner-only RLS and child ownership", async () => {
      // Positive control: user A writes through owner-scoped tables.
      const batchA = await restInsert(
        "recommendation_batches",
        {
          user_id: userA.id,
          local_date: "2026-12-26",
          source: "daily",
          prompt: null,
          constraints: null,
        },
        userA.accessToken,
        "A inserts batch"
      );
      equal(batchA.user_id, userA.id, "A batch owned by A");

      const outfitA = await restInsert(
        "outfits",
        {
          user_id: userA.id,
          batch_id: batchA.id,
          title: "Oat Linen Edit",
          score: 82,
          reason: "Built from ready-to-wear pieces.",
          occasion: "Daily Rotation",
          weather_summary: "All-season Edit",
          source: "daily",
          is_saved: false,
        },
        userA.accessToken,
        "A inserts outfit"
      );
      equal(outfitA.batch_id, batchA.id, "A outfit linked to A batch");

      const outfitItemA = await restInsert(
        "outfit_items",
        {
          user_id: userA.id,
          outfit_id: outfitA.id,
          item_id: itemA,
          role: "top",
          sort_order: 0,
        },
        userA.accessToken,
        "A inserts outfit item"
      );
      equal(outfitItemA.item_id, itemA, "A outfit item linked to A item");

      const duplicateRole = await rest("outfit_items", {
        method: "POST",
        accessToken: userA.accessToken,
        body: {
          user_id: userA.id,
          outfit_id: outfitA.id,
          item_id: itemA,
          role: "top",
          sort_order: 1,
        },
      });
      expectRlsDenied(duplicateRole, "duplicate outfit role rejected");

      const eventA = await restInsert(
        "item_events",
        {
          user_id: userA.id,
          item_id: itemA,
          outfit_id: outfitA.id,
          type: "worn",
        },
        userA.accessToken,
        "A inserts item event"
      );

      const feedbackA = await restInsert(
        "outfit_feedback",
        {
          user_id: userA.id,
          outfit_id: outfitA.id,
          type: "like",
          note: "Great",
        },
        userA.accessToken,
        "A inserts feedback"
      );

      const requestA = await restInsert(
        "occasion_requests",
        {
          user_id: userA.id,
          prompt: "Dinner",
          constraints: { occasion: "Dinner" },
        },
        userA.accessToken,
        "A inserts occasion request"
      );

      const rowsA = [
        ["recommendation_batches", batchA.id, { prompt: "Hacked" }],
        ["outfits", outfitA.id, { is_saved: true }],
        ["outfit_items", outfitItemA.id, { sort_order: 9 }],
        ["item_events", eventA.id, { type: "rejected" }],
        ["outfit_feedback", feedbackA.id, { note: "Hacked" }],
        ["occasion_requests", requestA.id, { prompt: "Hacked" }],
      ];

      for (const [table, id] of rowsA) {
        const ownRead = await rest(`${table}?id=eq.${id}&select=id`, {
          accessToken: userA.accessToken,
        });
        equal(ownRead.status, 200, `A reads own ${table}`);
        equal(ownRead.data?.length, 1, `A reads own ${table} row`);
      }

      // Positive control: user B writes their own rows.
      const batchB = await restInsert(
        "recommendation_batches",
        {
          user_id: userB.id,
          local_date: "2026-12-26",
          source: "daily",
        },
        userB.accessToken,
        "B inserts batch"
      );
      const outfitB = await restInsert(
        "outfits",
        {
          user_id: userB.id,
          batch_id: batchB.id,
          title: "B Edit",
          score: 60,
          source: "daily",
        },
        userB.accessToken,
        "B inserts outfit"
      );
      const outfitItemB = await restInsert(
        "outfit_items",
        {
          user_id: userB.id,
          outfit_id: outfitB.id,
          item_id: itemB,
          role: "top",
          sort_order: 0,
        },
        userB.accessToken,
        "B inserts outfit item"
      );
      const eventB = await restInsert(
        "item_events",
        {
          user_id: userB.id,
          item_id: itemB,
          outfit_id: outfitB.id,
          type: "generated",
        },
        userB.accessToken,
        "B inserts item event"
      );
      const feedbackB = await restInsert(
        "outfit_feedback",
        {
          user_id: userB.id,
          outfit_id: outfitB.id,
          type: "save",
          note: null,
        },
        userB.accessToken,
        "B inserts feedback"
      );
      const requestB = await restInsert(
        "occasion_requests",
        {
          user_id: userB.id,
          prompt: "Weekend",
          constraints: {},
        },
        userB.accessToken,
        "B inserts occasion request"
      );

      outfitHistoryA = {
        batchId: batchA.id,
        outfitId: outfitA.id,
        outfitItemId: outfitItemA.id,
        eventId: eventA.id,
        feedbackId: feedbackA.id,
        requestId: requestA.id,
      };
      outfitHistoryB = {
        batchId: batchB.id,
        outfitId: outfitB.id,
        outfitItemId: outfitItemB.id,
        eventId: eventB.id,
        feedbackId: feedbackB.id,
        requestId: requestB.id,
      };

      // Cross-user reads return no rows.
      for (const [table, id] of rowsA) {
        const otherRead = await rest(`${table}?id=eq.${id}&select=*`, {
          accessToken: userB.accessToken,
        });
        equal(otherRead.status, 200, `B read ${table} status`);
        equal(otherRead.data?.length ?? 0, 0, `B cannot read A's ${table} row`);
      }
      for (const [table, id] of [
        ["recommendation_batches", batchB.id],
        ["outfits", outfitB.id],
      ]) {
        const otherRead = await rest(`${table}?id=eq.${id}&select=*`, {
          accessToken: userA.accessToken,
        });
        equal(otherRead.status, 200, `A read ${table} status`);
        equal(otherRead.data?.length ?? 0, 0, `A cannot read B's ${table} row`);
      }

      // Anonymous requests are denied on every outfit/history table.
      for (const [table] of rowsA) {
        const anonRead = await rest(`${table}?select=id`, {});
        ok(
          anonRead.status >= 400 ||
            (Array.isArray(anonRead.data) && anonRead.data.length === 0),
          `anon cannot read ${table}`
        );
      }
      const anonInsert = await rest("recommendation_batches", {
        method: "POST",
        body: {
          user_id: userA.id,
          local_date: "2026-12-26",
          source: "daily",
        },
      });
      expectRlsDenied(anonInsert, "anon cannot insert batch");

      // Cross-user writes and child-parent ownership checks.
      expectRlsDenied(
        await rest("recommendation_batches", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userA.id,
            local_date: "2026-12-26",
            source: "daily",
          },
        }),
        "B cannot spoof batch owner"
      );
      expectRlsDenied(
        await rest("outfits", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userB.id,
            batch_id: batchA.id,
            title: "Cross",
            score: 50,
            source: "daily",
          },
        }),
        "B cannot attach outfit to A's batch"
      );
      expectRlsDenied(
        await rest("outfits", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userA.id,
            batch_id: batchA.id,
            title: "Spoof",
            score: 50,
            source: "daily",
          },
        }),
        "B cannot create outfit as A"
      );
      expectRlsDenied(
        await rest("outfit_items", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userB.id,
            outfit_id: outfitA.id,
            item_id: itemB,
            role: "top",
            sort_order: 0,
          },
        }),
        "B cannot attach piece to A's outfit"
      );
      expectRlsDenied(
        await rest("outfit_items", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userB.id,
            outfit_id: outfitB.id,
            item_id: itemA,
            role: "bottom",
            sort_order: 1,
          },
        }),
        "B cannot use A's item in outfit"
      );
      expectRlsDenied(
        await rest("item_events", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userB.id,
            item_id: itemA,
            outfit_id: outfitB.id,
            type: "worn",
          },
        }),
        "B cannot reference A's item in event"
      );
      expectRlsDenied(
        await rest("item_events", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userB.id,
            item_id: itemB,
            outfit_id: outfitA.id,
            type: "worn",
          },
        }),
        "B cannot reference A's outfit in event"
      );
      expectRlsDenied(
        await rest("outfit_feedback", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userB.id,
            outfit_id: outfitA.id,
            type: "like",
          },
        }),
        "B cannot feedback A's outfit"
      );
      expectRlsDenied(
        await rest("occasion_requests", {
          method: "POST",
          accessToken: userB.accessToken,
          body: {
            user_id: userA.id,
            prompt: "Spoof",
            constraints: {},
          },
        }),
        "B cannot spoof occasion request owner"
      );

      // Cross-user updates/deletes affect 0 rows.
      for (const [table, id, patch] of rowsA) {
        const update = await rest(`${table}?id=eq.${id}`, {
          method: "PATCH",
          accessToken: userB.accessToken,
          body: patch,
          prefer: "return=representation",
        });
        expectNoRowsAffected(update, `B update of A's ${table}`);
        const del = await rest(`${table}?id=eq.${id}`, {
          method: "DELETE",
          accessToken: userB.accessToken,
          prefer: "return=representation",
        });
        expectNoRowsAffected(del, `B delete of A's ${table}`);
      }

      // History is append-only even for the owner.
      const ownerEventUpdate = await rest(`item_events?id=eq.${eventA.id}`, {
        method: "PATCH",
        accessToken: userA.accessToken,
        body: { type: "rejected" },
        prefer: "return=representation",
      });
      expectNoRowsAffected(ownerEventUpdate, "owner cannot update item_events");
      const ownerFeedbackUpdate = await rest(
        `outfit_feedback?id=eq.${feedbackA.id}`,
        {
          method: "PATCH",
          accessToken: userA.accessToken,
          body: { note: "Hacked" },
          prefer: "return=representation",
        }
      );
      expectNoRowsAffected(
        ownerFeedbackUpdate,
        "owner cannot update outfit_feedback"
      );

      // A's rows remain intact after all cross-user attempts.
      for (const [table, id] of rowsA) {
        const stillOwned = await rest(`${table}?id=eq.${id}&select=id`, {
          accessToken: userA.accessToken,
        });
        equal(stillOwned.status, 200, `A ${table} readable after B attempts`);
        equal(stillOwned.data?.length, 1, `A ${table} survived B attempts`);
      }
      const eventCheck = await rest(
        `item_events?id=eq.${eventA.id}&select=type`,
        { accessToken: userA.accessToken }
      );
      equal(eventCheck.data?.[0]?.type, "worn", "event type unchanged");
      const feedbackCheck = await rest(
        `outfit_feedback?id=eq.${feedbackA.id}&select=note`,
        { accessToken: userA.accessToken }
      );
      equal(feedbackCheck.data?.[0]?.note, "Great", "feedback note unchanged");
    });

    await t.test("account export includes only the signed-in user's complete data", async () => {
      const exportA = await api("/api/profile/export", { cookie: userA.cookie });
      expectStatus(exportA, 200, "export A");
      ok(
        (exportA.headers.get("content-disposition") || "").includes(
          "my-closet-lab-account-data.json"
        ),
        "export sends attachment filename"
      );
      equal(
        exportA.headers.get("cache-control"),
        "no-store",
        "export is not cached"
      );
      const textA = JSON.stringify(exportA.data);
      expectNoPublicOrInlineMedia(textA, "export A");
      ok(!textA.includes("/storage/v1/object/sign/"), "export mints no signed URLs");
      equal(exportA.data.userId, userA.id, "export userId is A");
      equal(exportA.data.profile.display_name, "Ava Phase Three");
      equal(exportA.data.preferences.preferred_fit, "Slim");
      equal(exportA.data.measurements.length, 1, "export includes measurement history");
      equal(exportA.data.measurements[0].id, firstMeasurementId, "remaining record exported");
      equal(exportA.data.wardrobeItems.length, 1, "export includes A's item");
      equal(exportA.data.wardrobeItems[0].id, itemA);
      equal(exportA.data.itemImages.length, 1, "export includes A's image metadata");
      equal(
        exportA.data.itemImages[0].storage_path,
        upReplacement.storagePath,
        "export image metadata uses private path"
      );
      equal(exportA.data.garmentMeasurements.length, 1, "export includes garment measurement");
      equal(exportA.data.recommendationBatches.length, 1, "export includes A's batch");
      equal(exportA.data.recommendationBatches[0].id, outfitHistoryA.batchId);
      equal(exportA.data.outfits.length, 1, "export includes A's outfit");
      equal(exportA.data.outfits[0].id, outfitHistoryA.outfitId);
      equal(exportA.data.outfitItems.length, 1, "export includes A's outfit item");
      equal(exportA.data.outfitItems[0].id, outfitHistoryA.outfitItemId);
      equal(exportA.data.itemEvents.length, 1, "export includes A's item event");
      equal(exportA.data.itemEvents[0].id, outfitHistoryA.eventId);
      equal(exportA.data.outfitFeedback.length, 1, "export includes A's feedback");
      equal(exportA.data.outfitFeedback[0].id, outfitHistoryA.feedbackId);
      equal(exportA.data.occasionRequests.length, 1, "export includes A's occasion request");
      equal(exportA.data.occasionRequests[0].id, outfitHistoryA.requestId);
      for (const forbidden of [
        userB.id,
        userB.email,
        "Ben Phase Three",
        itemB,
        "Phase 3D Other Jacket",
        upB.storagePath,
        outfitHistoryB.batchId,
        outfitHistoryB.outfitId,
        outfitHistoryB.outfitItemId,
        outfitHistoryB.eventId,
        outfitHistoryB.feedbackId,
        outfitHistoryB.requestId,
        "B Edit",
        "Weekend",
      ]) {
        ok(!textA.includes(forbidden), `A export must not contain B's ${forbidden}`);
      }

      const exportB = await api("/api/profile/export", { cookie: userB.cookie });
      expectStatus(exportB, 200, "export B");
      equal(exportB.data.userId, userB.id);
      equal(exportB.data.profile.display_name, "Ben Phase Three");
      equal(exportB.data.wardrobeItems.length, 1);
      equal(exportB.data.wardrobeItems[0].id, itemB);
      equal(exportB.data.measurements.length, 0, "B has no measurements");
      equal(exportB.data.recommendationBatches.length, 1, "export includes B's batch");
      equal(exportB.data.recommendationBatches[0].id, outfitHistoryB.batchId);
      equal(exportB.data.outfits.length, 1, "export includes B's outfit");
      equal(exportB.data.outfits[0].id, outfitHistoryB.outfitId);
      equal(exportB.data.outfitItems.length, 1, "export includes B's outfit item");
      equal(exportB.data.itemEvents.length, 1, "export includes B's item event");
      equal(exportB.data.outfitFeedback.length, 1, "export includes B's feedback");
      equal(exportB.data.occasionRequests.length, 1, "export includes B's occasion request");
      const textB = JSON.stringify(exportB.data);
      for (const forbidden of [
        userA.id,
        userA.email,
        "Ava Phase Three",
        itemA,
        upReplacement.storagePath,
        outfitHistoryA.batchId,
        outfitHistoryA.outfitId,
        outfitHistoryA.outfitItemId,
        outfitHistoryA.eventId,
        outfitHistoryA.feedbackId,
        outfitHistoryA.requestId,
        "Oat Linen Edit",
        "Dinner",
      ]) {
        ok(!textB.includes(forbidden), `B export must not contain A's ${forbidden}`);
      }

      // Create a B measurement so deletion covers every owned table too.
      const measureB = await api("/api/measurements", {
        method: "POST",
        cookie: userB.cookie,
        json: { unit: "in", weightKg: 80, notes: "B measurement" },
      });
      expectStatus(measureB, 201, "measurement create B");
    });

    await t.test("account deletion requires confirmation and removes all owned data and media", async () => {
      for (const [label, json] of [
        ["missing body", undefined],
        ["empty object", {}],
        ["wrong case", { confirmation: "delete" }],
        ["wrong word", { confirmation: "yes" }],
      ]) {
        const response = await api("/api/account/delete", {
          method: "POST",
          cookie: userB.cookie,
          json,
        });
        expectStatus(response, 400, `delete rejects ${label}`);
      }

      const stillThere = await api("/api/profile", { cookie: userB.cookie });
      expectStatus(stillThere, 200, "failed deletion keeps profile");
      ok(
        (
          await storageDownload({
            accessToken: userB.accessToken,
            path: upB.storagePath,
          })
        ).ok,
        "failed deletion keeps Storage media"
      );

      const deleted = await api("/api/account/delete", {
        method: "POST",
        cookie: userB.cookie,
        json: { confirmation: "DELETE" },
      });
      expectStatus(deleted, 200, "delete account B");
      equal(deleted.data.success, true);

      const afterProfile = await api("/api/profile", { cookie: userB.cookie });
      expectStatus(afterProfile, 401, "deleted user session rejected");

      const authUser = await admin.auth.admin.getUserById(userB.id);
      ok(!authUser.data.user, "auth user removed");

      for (const [table, column] of [
        ["outfit_feedback", "user_id"],
        ["item_events", "user_id"],
        ["outfit_items", "user_id"],
        ["outfits", "user_id"],
        ["occasion_requests", "user_id"],
        ["recommendation_batches", "user_id"],
        ["garment_measurements", "user_id"],
        ["item_images", "user_id"],
        ["wardrobe_items", "user_id"],
        ["body_measurements", "user_id"],
        ["style_preferences", "user_id"],
        ["profiles", "id"],
      ]) {
        const { data, error } = await admin
          .from(table)
          .select("*")
          .eq(column, userB.id);
        if (error) throw new Error(`query ${table} failed: ${error.message}`);
        equal(data.length, 0, `${table} rows deleted for B`);
      }
      equal(
        (await listUserObjects(userB.id)).length,
        0,
        "B's private Storage objects removed"
      );

      const signInDeleted = await createServerClient(SUPABASE_URL, ANON_KEY, {
        cookies: { getAll: () => [], setAll: () => {} },
      }).auth.signInWithPassword({ email: userB.email, password: PASSWORD });
      ok(signInDeleted.error, "deleted account cannot sign in");

      // User A's data and media are untouched by B's deletion.
      const profileA = await api("/api/profile", { cookie: userA.cookie });
      expectStatus(profileA, 200, "A remains after B deletion");
      equal(profileA.data.profile.display_name, "Ava Phase Three");
      const itemAStill = await api(`/api/closet/${itemA}`, {
        cookie: userA.cookie,
      });
      expectStatus(itemAStill, 200, "A's item remains after B deletion");
      ok(
        (
          await storageDownload({
            accessToken: userA.accessToken,
            path: upReplacement.storagePath,
          })
        ).ok,
        "A's media remains after B deletion"
      );
      const exportA = await api("/api/profile/export", { cookie: userA.cookie });
      expectStatus(exportA, 200, "A's export remains after B deletion");
      equal(exportA.data.wardrobeItems[0].id, itemA);
      equal(exportA.data.outfits.length, 1, "A's outfit history remains after B deletion");
      equal(exportA.data.outfits[0].id, outfitHistoryA.outfitId);
    });
  } finally {
    for (const id of createdIds) {
      await forceCleanupUser(id);
    }
  }
});

test("Phase 6B live outfits, history, feedback, and piece swap API", async (t) => {
  const createdIds = [];

  try {
    const fixtures = await makeFixtures();
    const createdC = await createUser("phase6b-c", {
      display_name: "Phase 6B C",
    });
    const createdD = await createUser("phase6b-d", {
      display_name: "Phase 6B D",
    });
    createdIds.push(createdC.id, createdD.id);
    const userC = { ...createdC, ...(await signIn(createdC.email)) };
    const userD = { ...createdD, ...(await signIn(createdD.email)) };

    const ids = {
      topA: randomUUID(),
      topB: randomUUID(),
      topC: randomUUID(),
      bottomA: randomUUID(),
      shoeA: randomUUID(),
      shoeB: randomUUID(),
      laundry: randomUUID(),
    };

    async function seedItem(cookie, id, overrides, label) {
      const response = await api("/api/closet", {
        method: "POST",
        cookie,
        json: baseItemPayload({ id, ...overrides }),
      });
      expectStatus(response, 201, `seed ${label}`);
      return response.data.item;
    }

    async function reactionFor(outfitId) {
      const response = await api(`/api/outfits?outfitId=${outfitId}`, {
        cookie: userC.cookie,
      });
      expectStatus(response, 200, "GET outfit reaction");
      const view = response.data.outfits.find(
        (entry) => entry.outfit.id === outfitId
      );
      ok(view, "outfit view exists for reaction check");
      return view.reaction;
    }

    const upload = await uploadRaw({
      cookie: userC.cookie,
      buffer: fixtures.exifJpeg,
      type: "image/jpeg",
      filename: "chinos.jpg",
      itemId: ids.bottomA,
      kind: "primary",
    });
    expectStatus(upload, 201, "upload bottom primary image");
    const upBottom = upload.data.image;

    await seedItem(
      userC.cookie,
      ids.topA,
      {
        name: "Oat Linen Shirt",
        category: "tops",
        subcategory: "Shirt",
        color: "Oat",
        fabric: "Linen",
        formality: "smart-casual",
        styleTags: ["minimalist", "layering"],
        seasons: ["spring", "summer", "fall"],
        imageUrl: "https://images.example.com/tops/oat-shirt.jpg",
        imageAlt: "Oat linen shirt",
      },
      "top A"
    );
    await seedItem(
      userC.cookie,
      ids.topB,
      {
        name: "Charcoal Oxford",
        category: "tops",
        subcategory: "Shirt",
        color: "Charcoal",
        fabric: "Cotton",
        formality: "smart-casual",
        styleTags: ["minimalist"],
        imageUrl: "https://images.example.com/tops/charcoal-oxford.jpg",
        imageAlt: "Charcoal oxford shirt",
      },
      "top B"
    );
    await seedItem(
      userC.cookie,
      ids.topC,
      {
        name: "Navy Knit Polo",
        category: "tops",
        subcategory: "Polo",
        color: "Navy",
        fabric: "Knit",
        formality: "formal",
        styleTags: ["minimalist"],
        imageUrl: "https://images.example.com/tops/navy-polo.jpg",
        imageAlt: "Navy knit polo",
      },
      "top C"
    );
    await seedItem(
      userC.cookie,
      ids.bottomA,
      {
        name: "Charcoal Chinos",
        category: "bottoms",
        subcategory: "Chinos",
        color: "Charcoal",
        fabric: "Cotton Twill",
        formality: "smart-casual",
        styleTags: ["minimalist", "tailored"],
        imageUrl: "",
        imageAlt: "Charcoal chinos",
        primaryImage: {
          storagePath: upBottom.storagePath,
          thumbnailPath: upBottom.thumbnailPath,
          url: "",
          alt: "Charcoal chinos",
          width: upBottom.width,
          height: upBottom.height,
          thumbnailWidth: upBottom.thumbnailWidth,
          thumbnailHeight: upBottom.thumbnailHeight,
        },
      },
      "bottom A"
    );
    await seedItem(
      userC.cookie,
      ids.shoeA,
      {
        name: "Chestnut Leather Loafers",
        category: "footwear",
        subcategory: "Loafers",
        color: "Tan",
        fabric: "Leather",
        styleTags: ["minimalist"],
        imageUrl: "https://images.example.com/shoes/loafers.jpg",
        imageAlt: "Chestnut leather loafers",
      },
      "shoe A"
    );
    await seedItem(
      userC.cookie,
      ids.shoeB,
      {
        name: "White Canvas Sneakers",
        category: "footwear",
        subcategory: "Sneakers",
        color: "White",
        fabric: "Canvas",
        styleTags: ["minimalist"],
        imageUrl: "https://images.example.com/shoes/sneakers.jpg",
        imageAlt: "White canvas sneakers",
      },
      "shoe B"
    );
    await seedItem(
      userC.cookie,
      ids.laundry,
      {
        name: "Laundry Shirt",
        category: "tops",
        subcategory: "Shirt",
        color: "White",
        status: "laundry",
        imageUrl: "https://images.example.com/tops/laundry-shirt.jpg",
        imageAlt: "Laundry shirt",
      },
      "laundry top"
    );

    const state = {};

    await t.test(
      "outfit routes reject anonymous, malformed, invalid, and cross-user requests",
      async () => {
        for (const [method, path, json] of [
          ["GET", "/api/outfits?today=true"],
          ["POST", "/api/outfits", { source: "daily" }],
          ["PATCH", `/api/outfits/${randomUUID()}`, { isSaved: true }],
          ["POST", `/api/outfits/${randomUUID()}/feedback`, { type: "like" }],
          ["DELETE", `/api/outfits/${randomUUID()}/feedback?type=like`],
          [
            "POST",
            `/api/outfits/${randomUUID()}/pieces/top`,
            { itemId: randomUUID() },
          ],
        ]) {
          const response = await api(path, { method, json });
          expectStatus(response, 401, `anonymous ${method} ${path}`);
        }

        for (const [label, query, expected] of [
          ["no selector", "", 422],
          ["today=false only", "?today=false", 422],
          ["limit zero", "?limit=0", 422],
          ["limit too large", "?limit=101", 422],
          ["non-numeric limit", "?limit=abc", 422],
          ["invalid saved flag", "?saved=yes", 422],
          ["invalid source", "?source=weekly", 422],
          ["invalid batch UUID", "?batchId=not-a-uuid", 422],
          ["invalid outfit UUID", "?outfitId=not-a-uuid", 422],
          ["missing batch", `?batchId=${randomUUID()}`, 404],
          ["missing outfit", `?outfitId=${randomUUID()}`, 404],
        ]) {
          const response = await api(`/api/outfits${query}`, {
            cookie: userC.cookie,
          });
          expectStatus(response, expected, `GET outfits rejects ${label}`);
        }

        for (const [method, path] of [
          ["POST", "/api/outfits"],
          ["PATCH", `/api/outfits/${randomUUID()}`],
          ["POST", `/api/outfits/${randomUUID()}/feedback`],
          ["POST", `/api/outfits/${randomUUID()}/pieces/top`],
        ]) {
          const response = await rawApi(path, {
            method,
            cookie: userC.cookie,
            body: "{",
          });
          expectStatus(
            response,
            400,
            `malformed JSON ${method} ${path}`
          );
        }

        for (const [label, json] of [
          ["missing source", {}],
          ["invalid source", { source: "weekly" }],
          ["custom without prompt", { source: "custom" }],
          ["custom blank prompt", { source: "custom", prompt: "   " }],
          [
            "custom regenerate",
            { source: "custom", prompt: "Dinner", regenerate: true },
          ],
          [
            "unknown constraint",
            {
              source: "custom",
              prompt: "Dinner",
              constraints: { unexpected: true },
            },
          ],
          ["negative offset", { source: "daily", offset: -1 }],
          ["oversized offset", { source: "daily", offset: 51 }],
        ]) {
          const response = await api("/api/outfits", {
            method: "POST",
            cookie: userC.cookie,
            json,
          });
          expectStatus(response, 422, `POST outfits rejects ${label}`);
        }

        for (const [label, json] of [
          ["empty object", {}],
          ["non-boolean isSaved", { isSaved: "yes" }],
          ["invalid wornAt", { wornAt: "not-a-date" }],
          ["markWorn false alone", { markWorn: false }],
        ]) {
          const response = await api(`/api/outfits/${randomUUID()}`, {
            method: "PATCH",
            cookie: userC.cookie,
            json,
          });
          expectStatus(response, 422, `PATCH outfit rejects ${label}`);
        }

        const missingPatch = await api(`/api/outfits/${randomUUID()}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { isSaved: true },
        });
        expectStatus(missingPatch, 404, "PATCH missing outfit");
        const badIdPatch = await api("/api/outfits/not-a-uuid", {
          method: "PATCH",
          cookie: userC.cookie,
          json: { isSaved: true },
        });
        expectStatus(badIdPatch, 404, "PATCH non-UUID outfit");

        const batches = await admin
          .from("recommendation_batches")
          .select("*")
          .eq("user_id", userC.id);
        equal(batches.data.length, 0, "invalid requests create no batches");
        const outfits = await admin
          .from("outfits")
          .select("*")
          .eq("user_id", userC.id);
        equal(outfits.data.length, 0, "invalid requests create no outfits");
      }
    );

    await t.test(
      "daily ensure, regenerate, custom batches, signed views, and filters work",
      async () => {
        const firstDaily = await api("/api/outfits?today=true", {
          cookie: userC.cookie,
        });
        expectStatus(firstDaily, 200, "GET today=true ensures daily batch");
        state.firstDaily = firstDaily.data;
        ok(
          firstDaily.data.batch &&
            typeof firstDaily.data.batch.id === "string",
          "daily response includes batch"
        );
        equal(firstDaily.data.batch.source, "daily", "batch source is daily");
        ok(
          Array.isArray(firstDaily.data.outfits) &&
            firstDaily.data.outfits.length >= 2,
          "daily batch returns multiple outfits"
        );
        const dailyIds = firstDaily.data.outfits.map(
          (view) => view.outfit.id
        );
        equal(
          new Set(dailyIds).size,
          dailyIds.length,
          "outfit ids are unique"
        );

        for (const view of firstDaily.data.outfits) {
          equal(view.outfit.batchId, firstDaily.data.batch.id);
          equal(view.outfit.source, "daily");
          equal(view.isSaved, false, "new outfits are unsaved");
          equal(view.isWornToday, false, "new outfits are not worn");
          equal(view.reaction, null, "new outfits have no reaction");
          equal(view.isFullyAvailable, true, "new outfits are fully available");
          ok(
            Array.isArray(view.pieces) && view.pieces.length >= 3,
            "outfit contains core pieces"
          );
          for (const piece of view.pieces) {
            equal(piece.item.id, piece.row.itemId, "piece matches row");
            equal(piece.row.outfitId, view.outfit.id, "piece belongs to outfit");
            ok(
              typeof piece.roleLabel === "string" &&
                piece.roleLabel.length > 0,
              "piece has role label"
            );
            ok(
              typeof piece.item.imageUrl === "string" &&
                piece.item.imageUrl.length > 0,
              "piece has mapped image URL"
            );
          }
          const bottom = view.pieces.find(
            (piece) => piece.row.role === "bottom"
          );
          ok(bottom, "every outfit uses the only available bottom");
          equal(bottom.item.id, ids.bottomA, "bottom is the seeded chinos");
          expectSignedStorageUrl(
            bottom.item.imageUrl,
            "embedded bottom signed URL"
          );
          equal(bottom.item.imageAlt, "Charcoal chinos");
        }

        const dailyText = JSON.stringify(firstDaily.data);
        expectNoPublicOrInlineMedia(dailyText, "daily outfits response");
        ok(
          !dailyText.includes('"storage_path"'),
          "mapped outfit views omit raw storage paths"
        );
        ok(
          !dailyText.includes('"item_images"'),
          "mapped outfit views omit raw image rows"
        );

        const dbBatches = await admin
          .from("recommendation_batches")
          .select("*")
          .eq("user_id", userC.id);
        equal(dbBatches.data.length, 1, "one daily batch persisted");
        equal(dbBatches.data[0].id, firstDaily.data.batch.id);
        const dbOutfits = await admin
          .from("outfits")
          .select("*")
          .eq("user_id", userC.id);
        equal(
          dbOutfits.data.length,
          firstDaily.data.outfits.length,
          "outfits persisted"
        );
        const dbItems = await admin
          .from("outfit_items")
          .select("*")
          .eq("user_id", userC.id);
        equal(
          dbItems.data.length,
          firstDaily.data.outfits.reduce(
            (sum, view) => sum + view.pieces.length,
            0
          ),
          "outfit items persisted"
        );
        const dbGenerated = await admin
          .from("item_events")
          .select("*")
          .eq("user_id", userC.id)
          .eq("type", "generated");
        equal(
          dbGenerated.data.length,
          dbItems.data.length,
          "generated events persisted per piece"
        );

        const secondDaily = await api("/api/outfits?today=true", {
          cookie: userC.cookie,
        });
        expectStatus(secondDaily, 200, "repeat GET today=true");
        equal(
          secondDaily.data.batch.id,
          firstDaily.data.batch.id,
          "daily ensure reuses today's batch"
        );
        equal(
          secondDaily.data.outfits
            .map((view) => view.outfit.id)
            .sort()
            .join(","),
          [...dailyIds].sort().join(","),
          "daily lineup is stable"
        );

        const ensured = await api("/api/outfits", {
          method: "POST",
          cookie: userC.cookie,
          json: { source: "daily" },
        });
        expectStatus(ensured, 201, "POST daily ensures today's batch");
        equal(
          ensured.data.batchId,
          firstDaily.data.batch.id,
          "POST daily returns existing batch"
        );

        const regenerated = await api("/api/outfits", {
          method: "POST",
          cookie: userC.cookie,
          json: { source: "daily", regenerate: true },
        });
        expectStatus(regenerated, 201, "POST daily regenerate");
        ok(
          typeof regenerated.data.batchId === "string" &&
            regenerated.data.batchId !== firstDaily.data.batch.id,
          "regenerate appends a new batch"
        );
        const regeneratedBatch = await api(
          `/api/outfits?batchId=${regenerated.data.batchId}`,
          { cookie: userC.cookie }
        );
        expectStatus(regeneratedBatch, 200, "GET regenerated batch");
        equal(regeneratedBatch.data.batch.id, regenerated.data.batchId);
        equal(regeneratedBatch.data.batch.source, "daily");
        ok(
          regeneratedBatch.data.outfits.length >= 2,
          "regenerated batch includes outfits"
        );
        equal(
          regeneratedBatch.data.outfits.every(
            (view) => view.outfit.batchId === regenerated.data.batchId
          ),
          true,
          "regenerated outfits reference their batch"
        );

        const offsetBatch = await api("/api/outfits", {
          method: "POST",
          cookie: userC.cookie,
          json: { source: "daily", offset: 1 },
        });
        expectStatus(offsetBatch, 201, "POST daily with explicit offset");
        ok(
          offsetBatch.data.batchId !== regenerated.data.batchId,
          "explicit offset appends another batch"
        );

        const limited = await api(
          `/api/outfits?batchId=${firstDaily.data.batch.id}&limit=2`,
          { cookie: userC.cookie }
        );
        expectStatus(limited, 200, "GET batch with limit");
        equal(
          limited.data.outfits.length,
          Math.min(2, firstDaily.data.outfits.length),
          "batch limit is applied"
        );

        const sourceDaily = await api(
          `/api/outfits?batchId=${firstDaily.data.batch.id}&source=daily`,
          { cookie: userC.cookie }
        );
        expectStatus(sourceDaily, 200, "GET batch filtered by daily source");
        equal(
          sourceDaily.data.outfits.length,
          firstDaily.data.outfits.length,
          "daily source filter keeps daily outfits"
        );
        const sourceCustom = await api(
          `/api/outfits?batchId=${firstDaily.data.batch.id}&source=custom`,
          { cookie: userC.cookie }
        );
        expectStatus(sourceCustom, 200, "GET batch filtered by custom source");
        equal(
          sourceCustom.data.outfits.length,
          0,
          "custom source filter excludes daily outfits"
        );

        const byOutfit = await api(`/api/outfits?outfitId=${dailyIds[0]}`, {
          cookie: userC.cookie,
        });
        expectStatus(byOutfit, 200, "GET outfit by id");
        equal(byOutfit.data.batch.id, firstDaily.data.batch.id);
        equal(
          byOutfit.data.outfits
            .map((view) => view.outfit.id)
            .sort()
            .join(","),
          [...dailyIds].sort().join(","),
          "outfit lookup returns the full batch lineup"
        );

        const custom = await api("/api/outfits", {
          method: "POST",
          cookie: userC.cookie,
          json: {
            source: "custom",
            prompt: "Minimalist dinner, no denim",
            constraints: {
              occasion: "Dinner / Evening",
              weatherContext: "Cool evening (54°F)",
            },
          },
        });
        expectStatus(custom, 201, "POST custom batch");
        ok(
          typeof custom.data.batchId === "string" &&
            custom.data.batchId !== firstDaily.data.batch.id,
          "custom batch is separate from daily"
        );
        const customBatch = await api(
          `/api/outfits?batchId=${custom.data.batchId}`,
          { cookie: userC.cookie }
        );
        expectStatus(customBatch, 200, "GET custom batch");
        equal(customBatch.data.batch.source, "custom");
        equal(customBatch.data.batch.prompt, "Minimalist dinner, no denim");
        equal(
          customBatch.data.batch.constraints.occasion,
          "Dinner / Evening"
        );
        ok(
          customBatch.data.outfits.length >= 1,
          "custom batch returns outfits"
        );
        for (const view of customBatch.data.outfits) {
          equal(view.outfit.source, "custom");
          equal(view.outfit.occasion, "Dinner / Evening");
          equal(view.outfit.weatherSummary, "Cool evening (54°F)");
        }

        // Legacy rows may have a blank stored weather summary; live mapping
        // must fall back to the batch's constraints.weatherContext.
        const blankSummary = await admin
          .from("outfits")
          .update({ weather_summary: "" })
          .eq("batch_id", custom.data.batchId);
        equal(blankSummary.error, null, "blank legacy weather summaries");
        const fallbackBatch = await api(
          `/api/outfits?batchId=${custom.data.batchId}`,
          { cookie: userC.cookie }
        );
        expectStatus(fallbackBatch, 200, "GET batch with blank summaries");
        ok(
          fallbackBatch.data.outfits.length >= 1,
          "fallback batch still returns outfits"
        );
        for (const view of fallbackBatch.data.outfits) {
          equal(
            view.outfit.weatherSummary,
            "Cool evening (54°F)",
            "blank summary falls back to batch weather context"
          );
        }
        const fallbackSingle = await api(
          `/api/outfits?outfitId=${customBatch.data.outfits[0].outfit.id}`,
          { cookie: userC.cookie }
        );
        expectStatus(fallbackSingle, 200, "GET outfit with blank summary");
        for (const view of fallbackSingle.data.outfits) {
          equal(
            view.outfit.weatherSummary,
            "Cool evening (54°F)",
            "outfit lookup falls back to batch weather context"
          );
        }
        const fallbackList = await api("/api/outfits?limit=50", {
          cookie: userC.cookie,
        });
        expectStatus(fallbackList, 200, "GET list with blank summaries");
        const listedCustom = fallbackList.data.outfits.filter(
          (view) => view.outfit.source === "custom"
        );
        ok(
          listedCustom.length >= 1,
          "list response includes the blank-summary custom outfits"
        );
        for (const view of listedCustom) {
          equal(
            view.outfit.weatherSummary,
            "Cool evening (54°F)",
            "list response resolves batch weather context"
          );
        }

        const requests = await admin
          .from("occasion_requests")
          .select("*")
          .eq("user_id", userC.id);
        equal(requests.data.length, 1, "custom request row persisted");
        equal(requests.data[0].prompt, "Minimalist dinner, no denim");

        const crossBatch = await api(
          `/api/outfits?batchId=${firstDaily.data.batch.id}`,
          { cookie: userD.cookie }
        );
        expectStatus(crossBatch, 404, "D cannot read C's batch");
        const crossOutfit = await api(
          `/api/outfits?outfitId=${dailyIds[0]}`,
          { cookie: userD.cookie }
        );
        expectStatus(crossOutfit, 404, "D cannot read C's outfit");
        const crossToday = await api("/api/outfits?today=true", {
          cookie: userD.cookie,
        });
        expectStatus(crossToday, 200, "D can ensure an empty daily batch");
        equal(crossToday.data.batch.source, "daily");
        equal(
          crossToday.data.outfits.length,
          0,
          "empty closet produces an empty batch"
        );
        ok(
          !JSON.stringify(crossToday.data).includes(ids.bottomA),
          "D's response contains none of C's items"
        );
        const crossHistory = await api("/api/outfits?history=true", {
          cookie: userD.cookie,
        });
        expectStatus(crossHistory, 200, "D history list");
        equal(
          crossHistory.data.outfits.length,
          0,
          "D history contains none of C's outfits"
        );

        state.targetView = firstDaily.data.outfits[0];
        state.targetId = state.targetView.outfit.id;
        state.secondView = firstDaily.data.outfits[1];
        state.thirdView = firstDaily.data.outfits[2] ?? null;
      }
    );

    await t.test(
      "PATCH save/wear side effects are idempotent and keep feedback append-only",
      async () => {
        const targetId = state.targetId;
        const targetView = state.targetView;
        const itemIds = [
          ...new Set(targetView.pieces.map((piece) => piece.item.id)),
        ];

        const crossPatch = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userD.cookie,
          json: { isSaved: true },
        });
        expectStatus(crossPatch, 404, "D cannot patch C's outfit");
        const untouched = await admin
          .from("outfits")
          .select("is_saved, worn_at")
          .eq("id", targetId)
          .single();
        equal(untouched.data.is_saved, false, "cross-user PATCH left save state");
        equal(untouched.data.worn_at, null, "cross-user PATCH left wear state");

        const save = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { isSaved: true },
        });
        expectStatus(save, 200, "save outfit");
        equal(save.data.success, true);
        equal(save.data.isSaved, true);
        equal(save.data.wornAt, null);
        const saveFeedback = await admin
          .from("outfit_feedback")
          .select("*")
          .eq("outfit_id", targetId)
          .eq("type", "save");
        equal(saveFeedback.data.length, 1, "saving appends one save feedback");

        const repeatSave = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { isSaved: true },
        });
        expectStatus(repeatSave, 200, "repeat save");
        equal(
          (
            await admin
              .from("outfit_feedback")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "save")
          ).data.length,
          1,
          "repeat save does not duplicate feedback"
        );

        const savedList = await api("/api/outfits?saved=true", {
          cookie: userC.cookie,
        });
        expectStatus(savedList, 200, "saved filter");
        ok(
          savedList.data.outfits.some((view) => view.outfit.id === targetId),
          "saved filter includes saved outfit"
        );
        ok(
          savedList.data.outfits.every((view) => view.isSaved === true),
          "saved filter only returns saved outfits"
        );
        const historyAfterSave = await api("/api/outfits?history=true", {
          cookie: userC.cookie,
        });
        expectStatus(historyAfterSave, 200, "history filter after save");
        equal(
          historyAfterSave.data.outfits.map((view) => view.outfit.id).join(","),
          targetId,
          "saved-only outfit appears in history"
        );
        const wornBeforeWear = await api("/api/outfits?worn=true", {
          cookie: userC.cookie,
        });
        expectStatus(wornBeforeWear, 200, "worn filter before wear");
        equal(
          wornBeforeWear.data.outfits.length,
          0,
          "saved-only outfit is not in worn history"
        );

        const beforeItems = await admin
          .from("wardrobe_items")
          .select("id, wear_count, last_worn_at")
          .in("id", itemIds);
        equal(
          beforeItems.data.length,
          itemIds.length,
          "all piece rows readable"
        );
        const beforeWornEvents = await admin
          .from("item_events")
          .select("*")
          .eq("outfit_id", targetId)
          .eq("type", "worn");
        const beforeWornFeedback = await admin
          .from("outfit_feedback")
          .select("*")
          .eq("outfit_id", targetId)
          .eq("type", "worn");

        const wear = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { markWorn: true },
        });
        expectStatus(wear, 200, "markWorn");
        ok(
          typeof wear.data.wornAt === "string" &&
            Number.isFinite(Date.parse(wear.data.wornAt)),
          "markWorn returns a timestamp"
        );
        equal(wear.data.isSaved, true, "wear preserves saved state");

        const afterItems = await admin
          .from("wardrobe_items")
          .select("id, wear_count, last_worn_at")
          .in("id", itemIds);
        for (const before of beforeItems.data) {
          const after = afterItems.data.find((row) => row.id === before.id);
          ok(after, `item ${before.id} still exists`);
          equal(
            after.wear_count,
            before.wear_count + 1,
            "wear increments each piece once"
          );
          sameInstant(after.last_worn_at, wear.data.wornAt, "wear stamps last_worn_at");
        }
        const afterWornEvents = await admin
          .from("item_events")
          .select("*")
          .eq("outfit_id", targetId)
          .eq("type", "worn");
        equal(
          afterWornEvents.data.length,
          beforeWornEvents.data.length + itemIds.length,
          "wear appends one worn event per piece"
        );
        for (const itemId of itemIds) {
          ok(
            afterWornEvents.data.some(
              (event) =>
                event.item_id === itemId &&
                event.type === "worn" &&
                event.outfit_id === targetId
            ),
            "worn event exists for each piece"
          );
        }
        const afterWornFeedback = await admin
          .from("outfit_feedback")
          .select("*")
          .eq("outfit_id", targetId)
          .eq("type", "worn");
        equal(
          afterWornFeedback.data.length,
          beforeWornFeedback.data.length + 1,
          "wear appends one worn feedback"
        );
        const wornOutfit = await admin
          .from("outfits")
          .select("worn_at, is_saved")
          .eq("id", targetId)
          .single();
        sameInstant(wornOutfit.data.worn_at, wear.data.wornAt);
        equal(wornOutfit.data.is_saved, true);

        const wornResponse = await api(`/api/outfits?outfitId=${targetId}`, {
          cookie: userC.cookie,
        });
        expectStatus(wornResponse, 200, "GET worn outfit");
        const wornTarget = wornResponse.data.outfits.find(
          (view) => view.outfit.id === targetId
        );
        ok(wornTarget, "worn outfit returned");
        equal(wornTarget.isWornToday, true, "isWornToday mapped");
        sameInstant(wornTarget.outfit.wornAt, wear.data.wornAt, "wornAt mapped");
        state.wornAt = wear.data.wornAt;
        const wornList = await api("/api/outfits?worn=true", {
          cookie: userC.cookie,
        });
        expectStatus(wornList, 200, "worn filter after wear");
        ok(
          wornList.data.outfits.some((view) => view.outfit.id === targetId),
          "worn filter includes worn outfit"
        );

        const wearAgain = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { markWorn: true },
        });
        expectStatus(wearAgain, 200, "repeat markWorn same day");
        sameInstant(
          wearAgain.data.wornAt,
          wear.data.wornAt,
          "same-day markWorn keeps timestamp"
        );
        const afterRepeatItems = await admin
          .from("wardrobe_items")
          .select("id, wear_count, last_worn_at")
          .in("id", itemIds);
        for (const before of beforeItems.data) {
          const after = afterRepeatItems.data.find((row) => row.id === before.id);
          ok(after, "item remains after repeat wear");
          equal(
            after.wear_count,
            before.wear_count + 1,
            "repeat markWorn does not double count"
          );
        }
        equal(
          (
            await admin
              .from("item_events")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "worn")
          ).data.length,
          beforeWornEvents.data.length + itemIds.length,
          "repeat markWorn appends no events"
        );
        equal(
          (
            await admin
              .from("outfit_feedback")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "worn")
          ).data.length,
          beforeWornFeedback.data.length + 1,
          "repeat markWorn appends no feedback"
        );

        const noon = new Date(wear.data.wornAt);
        noon.setHours(12, 0, 0, 0);
        let adjusted = noon.toISOString();
        if (adjusted === wear.data.wornAt) {
          adjusted = new Date(noon.getTime() + 1000).toISOString();
        }
        const adjust = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { wornAt: adjusted },
        });
        expectStatus(adjust, 200, "adjust wornAt within the same day");
        sameInstant(adjust.data.wornAt, adjusted, "same-day adjustment updates time");
        const afterAdjustItems = await admin
          .from("wardrobe_items")
          .select("id, wear_count")
          .in("id", itemIds);
        for (const before of beforeItems.data) {
          const after = afterAdjustItems.data.find((row) => row.id === before.id);
          ok(after, "item remains after adjustment");
          equal(
            after.wear_count,
            before.wear_count + 1,
            "same-day adjustment does not increment wear counts"
          );
        }
        equal(
          (
            await admin
              .from("item_events")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "worn")
          ).data.length,
          beforeWornEvents.data.length + itemIds.length,
          "same-day adjustment appends no events"
        );

        const secondId = state.secondView.outfit.id;
        const secondItemIds = [
          ...new Set(state.secondView.pieces.map((piece) => piece.item.id)),
        ];
        const oldDate = new Date(Date.now() - 3 * 86_400_000);
        oldDate.setHours(12, 0, 0, 0);
        const oldIso = oldDate.toISOString();
        const explicitWear = await api(`/api/outfits/${secondId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { wornAt: oldIso },
        });
        expectStatus(explicitWear, 200, "set explicit past wornAt");
        sameInstant(explicitWear.data.wornAt, oldIso);
        equal(
          (
            await admin
              .from("item_events")
              .select("*")
              .eq("outfit_id", secondId)
              .eq("type", "worn")
          ).data.length,
          secondItemIds.length,
          "explicit past wear appends worn events"
        );
        const clearSecond = await api(`/api/outfits/${secondId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { wornAt: null },
        });
        expectStatus(clearSecond, 200, "clear wornAt");
        equal(clearSecond.data.wornAt, null, "wornAt cleared in response");
        equal(
          (
            await admin
              .from("outfits")
              .select("worn_at")
              .eq("id", secondId)
              .single()
          ).data.worn_at,
          null,
          "wornAt cleared in database"
        );
        equal(
          (
            await admin
              .from("item_events")
              .select("*")
              .eq("outfit_id", secondId)
              .eq("type", "worn")
          ).data.length,
          secondItemIds.length,
          "clearing wornAt keeps wear history"
        );

        const thirdView = state.thirdView;
        let thirdId = null;
        if (thirdView) {
          thirdId = thirdView.outfit.id;
          const olderIso = new Date(
            Date.now() - 5 * 86_400_000
          ).toISOString();
          const thirdWear = await api(`/api/outfits/${thirdId}`, {
            method: "PATCH",
            cookie: userC.cookie,
            json: { wornAt: olderIso },
          });
          expectStatus(thirdWear, 200, "mark third outfit worn in the past");
        }

        const historyList = await api("/api/outfits?history=true", {
          cookie: userC.cookie,
        });
        expectStatus(historyList, 200, "history list after wears");
        const historyIds = historyList.data.outfits.map(
          (view) => view.outfit.id
        );
        ok(historyIds.includes(targetId), "history includes worn+saved target");
        ok(!historyIds.includes(secondId), "cleared unsaved outfit leaves history");
        if (thirdId) {
          ok(historyIds.includes(thirdId), "history includes third worn outfit");
        }
        equal(
          historyList.data.outfits.every(
            (view) => view.isSaved || view.outfit.wornAt !== null
          ),
          true,
          "history only contains saved or worn outfits"
        );
        equal(
          historyIds[0],
          targetId,
          "history sorts the most recently worn outfit first"
        );

        const historyLimited = await api(
          "/api/outfits?history=true&limit=1",
          { cookie: userC.cookie }
        );
        expectStatus(historyLimited, 200, "limited history");
        equal(historyLimited.data.outfits.length, 1, "history limit applies");
        equal(
          historyLimited.data.outfits[0].outfit.id,
          targetId,
          "limited history keeps the newest activity"
        );

        const wornLimited = await api("/api/outfits?worn=true&limit=2", {
          cookie: userC.cookie,
        });
        expectStatus(wornLimited, 200, "limited worn history");
        equal(
          wornLimited.data.outfits.length,
          thirdId ? 2 : 1,
          "worn limit applies"
        );
        equal(wornLimited.data.outfits[0].outfit.id, targetId);
        if (thirdId) {
          equal(wornLimited.data.outfits[1].outfit.id, thirdId);
        }

        const unsave = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { isSaved: false },
        });
        expectStatus(unsave, 200, "unsave outfit");
        equal(unsave.data.isSaved, false, "unsave clears saved state");
        const repeatUnsave = await api(`/api/outfits/${targetId}`, {
          method: "PATCH",
          cookie: userC.cookie,
          json: { isSaved: false },
        });
        expectStatus(repeatUnsave, 200, "repeat unsave");
        equal(repeatUnsave.data.isSaved, false);
        equal(
          (
            await admin
              .from("outfit_feedback")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "save")
          ).data.length,
          1,
          "unsave keeps append-only save feedback"
        );
        const savedAfterUnsave = await api("/api/outfits?saved=true", {
          cookie: userC.cookie,
        });
        expectStatus(savedAfterUnsave, 200, "saved filter after unsave");
        ok(
          !savedAfterUnsave.data.outfits.some(
            (view) => view.outfit.id === targetId
          ),
          "unsaved outfit leaves saved filter"
        );
        const historyAfterUnsave = await api("/api/outfits?history=true", {
          cookie: userC.cookie,
        });
        expectStatus(historyAfterUnsave, 200, "history after unsave");
        ok(
          historyAfterUnsave.data.outfits.some(
            (view) => view.outfit.id === targetId
          ),
          "worn target stays in history after unsave"
        );
      }
    );

    await t.test(
      "feedback appends reactions, clears only reactions, and isolates users",
      async () => {
        const targetId = state.targetId;
        const before = await admin
          .from("outfit_feedback")
          .select("*")
          .eq("outfit_id", targetId);

        const like = await api(`/api/outfits/${targetId}/feedback`, {
          method: "POST",
          cookie: userC.cookie,
          json: { type: "like", note: "  Great look  " },
        });
        expectStatus(like, 201, "POST like feedback");
        equal(like.data.feedback.type, "like");
        equal(like.data.feedback.note, "Great look", "feedback note trimmed");
        equal(like.data.feedback.outfit_id, targetId);
        equal(like.data.feedback.user_id, userC.id);
        ok(
          typeof like.data.feedback.id === "string" &&
            like.data.feedback.id.length > 0,
          "feedback id returned"
        );
        equal(await reactionFor(targetId), "like", "like mapped to reaction");

        const dislike = await api(`/api/outfits/${targetId}/feedback`, {
          method: "POST",
          cookie: userC.cookie,
          json: { type: "dislike" },
        });
        expectStatus(dislike, 201, "POST dislike feedback");
        equal(dislike.data.feedback.note, null, "missing note stored as null");
        equal(
          await reactionFor(targetId),
          "dislike",
          "latest reaction wins"
        );

        const blankNote = await api(`/api/outfits/${targetId}/feedback`, {
          method: "POST",
          cookie: userC.cookie,
          json: { type: "like", note: "   " },
        });
        expectStatus(blankNote, 201, "POST like with blank note");
        equal(blankNote.data.feedback.note, null, "blank note normalized");
        equal(await reactionFor(targetId), "like", "reaction updates to like");

        const cleared = await api(
          `/api/outfits/${targetId}/feedback?type=like`,
          { method: "DELETE", cookie: userC.cookie }
        );
        expectStatus(cleared, 200, "DELETE like reaction");
        equal(cleared.data.success, true);
        equal(
          await reactionFor(targetId),
          null,
          "clearing reactions clears mapped reaction"
        );
        const remaining = await admin
          .from("outfit_feedback")
          .select("*")
          .eq("outfit_id", targetId);
        equal(
          remaining.data.some((row) => row.type === "like" || row.type === "dislike"),
          false,
          "like/dislike rows removed"
        );
        equal(
          remaining.data.some((row) => row.type === "save" || row.type === "worn"),
          true,
          "save/worn feedback preserved when clearing reactions"
        );
        equal(
          remaining.data.length,
          before.data.length,
          "clearing reactions leaves pre-existing feedback intact"
        );

        for (const [label, method, path, json, expected] of [
          [
            "invalid type",
            "POST",
            `/api/outfits/${targetId}/feedback`,
            { type: "love" },
            422,
          ],
          [
            "note too long",
            "POST",
            `/api/outfits/${targetId}/feedback`,
            { type: "like", note: "x".repeat(1001) },
            422,
          ],
          [
            "missing outfit",
            "POST",
            `/api/outfits/${randomUUID()}/feedback`,
            { type: "like" },
            404,
          ],
          [
            "bad outfit id",
            "POST",
            "/api/outfits/not-a-uuid/feedback",
            { type: "like" },
            404,
          ],
          [
            "clear non-reaction",
            "DELETE",
            `/api/outfits/${targetId}/feedback?type=save`,
            undefined,
            422,
          ],
          [
            "clear missing type",
            "DELETE",
            `/api/outfits/${targetId}/feedback`,
            undefined,
            422,
          ],
          [
            "clear missing outfit",
            "DELETE",
            `/api/outfits/${randomUUID()}/feedback?type=like`,
            undefined,
            404,
          ],
          [
            "clear bad outfit id",
            "DELETE",
            "/api/outfits/not-a-uuid/feedback?type=like",
            undefined,
            404,
          ],
        ]) {
          const response = await api(path, {
            method,
            cookie: userC.cookie,
            json,
          });
          expectStatus(response, expected, `feedback rejects ${label}`);
        }

        const crossFeedback = await api(
          `/api/outfits/${targetId}/feedback`,
          {
            method: "POST",
            cookie: userD.cookie,
            json: { type: "like" },
          }
        );
        expectStatus(crossFeedback, 404, "D cannot add feedback to C's outfit");
        const crossClear = await api(
          `/api/outfits/${targetId}/feedback?type=like`,
          { method: "DELETE", cookie: userD.cookie }
        );
        expectStatus(crossClear, 404, "D cannot clear C's reactions");
        const after = await admin
          .from("outfit_feedback")
          .select("*")
          .eq("outfit_id", targetId);
        equal(
          after.data.length,
          remaining.data.length,
          "invalid and cross-user feedback attempts add no rows"
        );
      }
    );

    await t.test(
      "piece replacement validates ownership, is idempotent, and logs events",
      async () => {
        const targetId = state.targetId;
        const targetView = state.targetView;
        const currentTop = targetView.pieces.find(
          (piece) => piece.row.role === "top"
        );
        ok(currentTop, "target outfit has a top slot");
        const currentTopId = currentTop.item.id;

        const closet = await api(
          "/api/closet?category=tops&availability=available",
          { cookie: userC.cookie }
        );
        expectStatus(closet, 200, "list available tops");
        const availableTops = closet.data.items;
        equal(availableTops.length, 3, "three available tops exist");
        const altTop = availableTops.find((item) => item.id !== currentTopId);
        ok(altTop, "alternative top exists");

        const beforeReplaceFeedback = (
          await admin
            .from("outfit_feedback")
            .select("*")
            .eq("outfit_id", targetId)
            .eq("type", "replace_request")
        ).data;
        const beforeEvents = (
          await admin
            .from("item_events")
            .select("*")
            .eq("outfit_id", targetId)
        ).data;
        const beforeSlot = await admin
          .from("outfit_items")
          .select("id, item_id")
          .eq("outfit_id", targetId)
          .eq("role", "top")
          .single();
        equal(beforeSlot.data.item_id, currentTopId, "slot starts on top A");

        for (const [label, outfitId, role, json, expected] of [
          ["bad role", targetId, "hat", { itemId: altTop.id }, 422],
          [
            "bad item uuid",
            targetId,
            "top",
            { itemId: "not-a-uuid" },
            422,
          ],
          ["missing item", targetId, "top", {}, 422],
          ["wrong category", targetId, "top", { itemId: ids.bottomA }, 422],
          ["unavailable item", targetId, "top", { itemId: ids.laundry }, 422],
          [
            "unknown item",
            targetId,
            "top",
            { itemId: randomUUID() },
            422,
          ],
          [
            "missing slot",
            targetId,
            "base_layer",
            { itemId: altTop.id },
            404,
          ],
          [
            "missing outfit",
            randomUUID(),
            "top",
            { itemId: altTop.id },
            404,
          ],
          [
            "bad outfit id",
            "not-a-uuid",
            "top",
            { itemId: altTop.id },
            404,
          ],
        ]) {
          const response = await api(
            `/api/outfits/${outfitId}/pieces/${role}`,
            { method: "POST", cookie: userC.cookie, json }
          );
          expectStatus(response, expected, `replace piece rejects ${label}`);
        }

        const crossReplace = await api(
          `/api/outfits/${targetId}/pieces/top`,
          {
            method: "POST",
            cookie: userD.cookie,
            json: { itemId: altTop.id },
          }
        );
        expectStatus(crossReplace, 404, "D cannot replace C's piece");
        const crossReplaceOwn = await api(
          `/api/outfits/${targetId}/pieces/top`,
          {
            method: "POST",
            cookie: userD.cookie,
            json: { itemId: ids.topB },
          }
        );
        expectStatus(
          crossReplaceOwn,
          404,
          "D cannot use C's item in a replacement"
        );

        equal(
          (
            await admin
              .from("outfit_items")
              .select("item_id")
              .eq("outfit_id", targetId)
              .eq("role", "top")
              .single()
          ).data.item_id,
          currentTopId,
          "failed replacements leave the slot unchanged"
        );
        equal(
          (
            await admin
              .from("outfit_feedback")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "replace_request")
          ).data.length,
          beforeReplaceFeedback.length,
          "failed replacements log no feedback"
        );
        equal(
          (
            await admin
              .from("item_events")
              .select("*")
              .eq("outfit_id", targetId)
          ).data.length,
          beforeEvents.length,
          "failed replacements log no events"
        );

        const replaced = await api(
          `/api/outfits/${targetId}/pieces/top`,
          {
            method: "POST",
            cookie: userC.cookie,
            json: { itemId: altTop.id },
          }
        );
        expectStatus(replaced, 200, "replace top piece");
        equal(replaced.data.success, true);

        const afterViewResponse = await api(
          `/api/outfits?outfitId=${targetId}`,
          { cookie: userC.cookie }
        );
        expectStatus(afterViewResponse, 200, "GET outfit after replacement");
        const afterView = afterViewResponse.data.outfits.find(
          (view) => view.outfit.id === targetId
        );
        ok(afterView, "replaced outfit returned");
        equal(
          afterView.pieces.length,
          targetView.pieces.length,
          "piece count unchanged"
        );
        const newTop = afterView.pieces.find(
          (piece) => piece.row.role === "top"
        );
        equal(newTop.item.id, altTop.id, "top piece swapped in API view");
        equal(newTop.item.name, altTop.name);
        for (const oldPiece of targetView.pieces.filter(
          (piece) => piece.row.role !== "top"
        )) {
          const retained = afterView.pieces.find(
            (piece) => piece.row.role === oldPiece.row.role
          );
          ok(retained, `piece role ${oldPiece.row.role} retained`);
          equal(
            retained.item.id,
            oldPiece.item.id,
            "other pieces stay unchanged"
          );
        }
        const afterBottom = afterView.pieces.find(
          (piece) => piece.row.role === "bottom"
        );
        expectSignedStorageUrl(
          afterBottom.item.imageUrl,
          "signed bottom remains after swap"
        );
        expectNoPublicOrInlineMedia(
          JSON.stringify(afterViewResponse.data),
          "outfit after replacement"
        );

        const afterReplaceFeedback = (
          await admin
            .from("outfit_feedback")
            .select("*")
            .eq("outfit_id", targetId)
            .eq("type", "replace_request")
        ).data;
        equal(
          afterReplaceFeedback.length,
          beforeReplaceFeedback.length + 1,
          "replacement logs one replace_request feedback"
        );
        equal(
          afterReplaceFeedback.some(
            (row) => row.note === `Replaced top with ${altTop.name}.`
          ),
          true,
          "replacement feedback note names the new piece"
        );
        const afterEvents = (
          await admin
            .from("item_events")
            .select("*")
            .eq("outfit_id", targetId)
        ).data;
        equal(
          afterEvents.length,
          beforeEvents.length + 2,
          "replacement logs rejected and selected events"
        );
        equal(
          afterEvents.filter(
            (event) =>
              event.type === "rejected" && event.item_id === currentTopId
          ).length,
          1,
          "one rejected event for the old top"
        );
        equal(
          afterEvents.filter(
            (event) =>
              event.type === "selected" && event.item_id === altTop.id
          ).length,
          1,
          "one selected event for the new top"
        );

        const sameAgain = await api(
          `/api/outfits/${targetId}/pieces/top`,
          {
            method: "POST",
            cookie: userC.cookie,
            json: { itemId: altTop.id },
          }
        );
        expectStatus(sameAgain, 200, "same-item replacement is a no-op");
        equal(sameAgain.data.success, true);
        equal(
          (
            await admin
              .from("outfit_feedback")
              .select("*")
              .eq("outfit_id", targetId)
              .eq("type", "replace_request")
          ).data.length,
          beforeReplaceFeedback.length + 1,
          "same-item replacement logs no feedback"
        );
        equal(
          (
            await admin
              .from("item_events")
              .select("*")
              .eq("outfit_id", targetId)
          ).data.length,
          beforeEvents.length + 2,
          "same-item replacement logs no events"
        );
      }
    );
  } finally {
    for (const id of createdIds) {
      await forceCleanupUser(id);
    }
  }
});

test("Phase 7 live saved inspiration and weather API", async (t) => {
  const createdIds = [];

  try {
    const createdE = await createUser("phase7-e", {
      display_name: "Phase 7 E",
    });
    const createdF = await createUser("phase7-f", {
      display_name: "Phase 7 F",
    });
    createdIds.push(createdE.id, createdF.id);
    const userE = { ...createdE, ...(await signIn(createdE.email)) };
    const userF = { ...createdF, ...(await signIn(createdF.email)) };
    const state = {};

    async function seedItem(cookie, id, overrides, label) {
      const response = await api("/api/closet", {
        method: "POST",
        cookie,
        json: baseItemPayload({
          id,
          name: "Phase 7 Linen Shirt",
          category: "tops",
          subcategory: "Shirt",
          color: "Oat",
          fabric: "Linen",
          imageUrl: "https://images.example.com/phase7/shirt.jpg",
          imageAlt: "Oat linen shirt",
          ...overrides,
        }),
      });
      expectStatus(response, 201, `seed ${label}`);
      return response.data.item;
    }

    const idE = randomUUID();
    const idF = randomUUID();
    state.itemE = await seedItem(
      userE.cookie,
      idE,
      { name: "Phase 7 E Linen Shirt" },
      "E item"
    );
    state.itemF = await seedItem(
      userF.cookie,
      idF,
      { name: "Phase 7 F Linen Shirt" },
      "F item"
    );

    await t.test(
      "inspiration and weather routes reject anonymous, malformed, and invalid requests",
      async () => {
        for (const [method, path, json] of [
          ["GET", "/api/inspiration"],
          [
            "POST",
            "/api/inspiration",
            { sourceUrl: "https://example.com/look" },
          ],
          ["DELETE", `/api/inspiration/${randomUUID()}`],
          ["GET", "/api/weather"],
        ]) {
          const response = await api(path, { method, json });
          expectStatus(response, 401, `anonymous ${method} ${path}`);
        }

        const malformed = await rawApi("/api/inspiration", {
          method: "POST",
          cookie: userE.cookie,
          body: "{",
        });
        expectStatus(malformed, 400, "malformed inspiration JSON");

        for (const [label, json] of [
          ["empty object", {}],
          ["blank URL", { sourceUrl: "   " }],
          ["non-string URL", { sourceUrl: 42 }],
          ["javascript URL", { sourceUrl: "javascript:alert(1)" }],
          ["ftp URL", { sourceUrl: "ftp://example.com/look" }],
          ["data URL", { sourceUrl: "data:text/html,hi" }],
          ["file URL", { sourceUrl: "file:///tmp/look" }],
          ["relative URL", { sourceUrl: "/look" }],
          [
            "credentialed URL",
            { sourceUrl: "https://user:pass@example.com/look" },
          ],
          [
            "overlong URL",
            { sourceUrl: `https://example.com/${"a".repeat(2050)}` },
          ],
          ["array body", []],
          [
            "unknown field",
            {
              sourceUrl: "https://example.com/look",
              matchedItemIds: [state.itemE.id],
            },
          ],
          [
            "oversized title",
            {
              sourceUrl: "https://example.com/look",
              title: "t".repeat(201),
            },
          ],
          [
            "oversized notes",
            {
              sourceUrl: "https://example.com/look",
              notes: "n".repeat(1001),
            },
          ],
          [
            "unsafe image URL",
            {
              sourceUrl: "https://example.com/look",
              imageUrl: "javascript:alert(1)",
            },
          ],
          [
            "oversized image alt",
            {
              sourceUrl: "https://example.com/look",
              imageAlt: "a".repeat(301),
            },
          ],
        ]) {
          const response = await api("/api/inspiration", {
            method: "POST",
            cookie: userE.cookie,
            json,
          });
          expectStatus(response, 422, `inspiration rejects ${label}`);
        }

        const rows = await admin
          .from("saved_inspiration")
          .select("id")
          .eq("user_id", userE.id);
        equal(rows.data?.length ?? 0, 0, "invalid requests create no rows");
      }
    );

    await t.test(
      "saved inspiration create, list, isolation, and delete work",
      async () => {
        const initial = await api("/api/inspiration", {
          cookie: userE.cookie,
        });
        expectStatus(initial, 200, "initial inspiration list");
        equal(initial.data.items.length, 0, "new user has no saved links");

        const first = await api("/api/inspiration", {
          method: "POST",
          cookie: userE.cookie,
          json: {
            sourceUrl: "  https://www.Example.com/Look?utm=1  ",
            notes: "  Soft tailoring  ",
          },
        });
        expectStatus(first, 201, "create first inspiration");
        const firstItem = first.data.item;
        state.firstItem = firstItem;
        ok(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
            firstItem.id
          ),
          "inspiration id is a UUID"
        );
        equal(firstItem.userId, userE.id);
        equal(firstItem.title, "www.example.com", "title defaults to hostname");
        equal(firstItem.sourceName, "www.example.com", "source name is hostname");
        equal(
          firstItem.sourceUrl,
          "https://www.example.com/Look?utm=1",
          "URL is trimmed and normalized"
        );
        equal(firstItem.imageUrl, "", "image URL defaults empty");
        equal(firstItem.imageAlt, "", "image alt defaults empty");
        equal(firstItem.notes, "Soft tailoring", "notes are trimmed");
        assert.deepEqual(firstItem.matchedItemIds, [], "no matched items yet");
        equal(firstItem.isPreview, false, "saved links are not previews");
        ok(!Number.isNaN(Date.parse(firstItem.createdAt)), "createdAt is ISO");

        await new Promise((resolve) => setTimeout(resolve, 10));

        const second = await api("/api/inspiration", {
          method: "POST",
          cookie: userE.cookie,
          json: {
            sourceUrl: "http://shop.example.org/editorial/spring",
            title: "  Spring Layers  ",
            notes: "   ",
            imageUrl: "https://cdn.example.com/look.jpg",
            imageAlt: "  Spring look  ",
          },
        });
        expectStatus(second, 201, "create second inspiration");
        const secondItem = second.data.item;
        state.secondItem = secondItem;
        equal(secondItem.title, "Spring Layers", "explicit title is trimmed");
        equal(secondItem.sourceName, "shop.example.org");
        equal(secondItem.notes, null, "blank notes become null");
        equal(secondItem.imageUrl, "https://cdn.example.com/look.jpg");
        equal(secondItem.imageAlt, "Spring look", "image alt is trimmed");
        ok(
          !("source_url" in secondItem),
          "API returns only camelCase mapped fields"
        );

        const listE = await api("/api/inspiration", { cookie: userE.cookie });
        expectStatus(listE, 200, "list E inspiration");
        equal(listE.data.items.length, 2, "E has two saved links");
        equal(
          listE.data.items[0].id,
          secondItem.id,
          "newest saved link comes first"
        );
        equal(listE.data.items[1].id, firstItem.id);
        ok(
          listE.data.items.every((item) => item.userId === userE.id),
          "list only contains E's rows"
        );

        const listFBefore = await api("/api/inspiration", {
          cookie: userF.cookie,
        });
        expectStatus(listFBefore, 200, "list F inspiration before create");
        equal(listFBefore.data.items.length, 0, "F cannot see E's links");

        const crossDelete = await api(`/api/inspiration/${firstItem.id}`, {
          method: "DELETE",
          cookie: userF.cookie,
        });
        expectStatus(crossDelete, 404, "F cannot delete E's inspiration");
        const missingDelete = await api(`/api/inspiration/${randomUUID()}`, {
          method: "DELETE",
          cookie: userE.cookie,
        });
        expectStatus(missingDelete, 404, "deleting missing inspiration");
        const badIdDelete = await api("/api/inspiration/not-a-uuid", {
          method: "DELETE",
          cookie: userE.cookie,
        });
        expectStatus(badIdDelete, 404, "non-UUID inspiration path");

        const stillThere = await api("/api/inspiration", {
          cookie: userE.cookie,
        });
        expectStatus(stillThere, 200, "E list after failed cross delete");
        equal(stillThere.data.items.length, 2, "failed deletes remove nothing");

        const createdF = await api("/api/inspiration", {
          method: "POST",
          cookie: userF.cookie,
          json: { sourceUrl: "https://f.example.com/look" },
        });
        expectStatus(createdF, 201, "F creates own inspiration");
        state.fItem = createdF.data.item;
        equal(state.fItem.userId, userF.id);

        const listF = await api("/api/inspiration", { cookie: userF.cookie });
        expectStatus(listF, 200, "list F inspiration");
        equal(listF.data.items.length, 1, "F sees only own link");
        equal(listF.data.items[0].id, state.fItem.id);

        const deleted = await api(`/api/inspiration/${firstItem.id}`, {
          method: "DELETE",
          cookie: userE.cookie,
        });
        expectStatus(deleted, 200, "E deletes own inspiration");
        equal(deleted.data.success, true);
        const repeatDelete = await api(`/api/inspiration/${firstItem.id}`, {
          method: "DELETE",
          cookie: userE.cookie,
        });
        expectStatus(repeatDelete, 404, "repeat inspiration delete");

        const listAfterDelete = await api("/api/inspiration", {
          cookie: userE.cookie,
        });
        expectStatus(listAfterDelete, 200, "list after delete");
        equal(listAfterDelete.data.items.length, 1);
        equal(listAfterDelete.data.items[0].id, secondItem.id);
      }
    );

    await t.test(
      "saved inspiration RLS enforces owner and matched-item ownership",
      async () => {
        const { secondItem, itemE, itemF } = state;

        const crossSelect = await rest(
          `saved_inspiration?id=eq.${secondItem.id}&select=id`,
          { accessToken: userF.accessToken }
        );
        equal(crossSelect.status, 200, "F select is allowed by grant");
        equal(
          crossSelect.data?.length ?? 0,
          0,
          "RLS hides E's saved inspiration from F"
        );

        expectNoRowsAffected(
          await rest(`saved_inspiration?id=eq.${secondItem.id}`, {
            method: "PATCH",
            accessToken: userF.accessToken,
            body: { title: "Hijacked" },
            prefer: "return=representation",
          }),
          "F cannot update E's inspiration"
        );
        expectNoRowsAffected(
          await rest(`saved_inspiration?id=eq.${secondItem.id}`, {
            method: "DELETE",
            accessToken: userF.accessToken,
            prefer: "return=representation",
          }),
          "F cannot delete E's inspiration"
        );

        expectRlsDenied(
          await rest("saved_inspiration", {
            method: "POST",
            accessToken: userF.accessToken,
            body: {
              user_id: userE.id,
              title: "Spoof",
              source_name: "example.com",
              source_url: "https://example.com/spoof",
            },
            prefer: "return=representation",
          }),
          "F cannot spoof E's inspiration owner"
        );
        expectRlsDenied(
          await rest("saved_inspiration", {
            method: "POST",
            accessToken: userF.accessToken,
            body: {
              user_id: userF.id,
              title: "Borrowed",
              source_name: "example.com",
              source_url: "https://example.com/borrowed",
              matched_item_ids: [itemE.id],
            },
            prefer: "return=representation",
          }),
          "F cannot match E's wardrobe item"
        );
        expectRlsDenied(
          await rest("saved_inspiration", {
            method: "POST",
            accessToken: userE.accessToken,
            body: {
              user_id: userE.id,
              title: "Borrowed",
              source_name: "example.com",
              source_url: "https://example.com/borrowed",
              matched_item_ids: [itemF.id],
            },
            prefer: "return=representation",
          }),
          "E cannot match F's wardrobe item"
        );
        expectRlsDenied(
          await rest("saved_inspiration", {
            method: "POST",
            accessToken: userE.accessToken,
            body: {
              user_id: userE.id,
              title: "Unsafe",
              source_name: "example.com",
              source_url: "javascript:alert(1)",
            },
            prefer: "return=representation",
          }),
          "CHECK constraint rejects unsafe source URL"
        );
        expectRlsDenied(
          await rest("saved_inspiration", {
            method: "POST",
            accessToken: userE.accessToken,
            body: {
              user_id: userE.id,
              title: "Null item",
              source_name: "example.com",
              source_url: "https://example.com/null-item",
              matched_item_ids: [null],
            },
            prefer: "return=representation",
          }),
          "CHECK constraint rejects null matched item"
        );

        const linked = await restInsert(
          "saved_inspiration",
          {
            user_id: userE.id,
            title: "Linked look",
            source_name: "example.com",
            source_url: "https://example.com/linked",
            matched_item_ids: [itemE.id],
          },
          userE.accessToken,
          "E can match own item"
        );
        state.linkedItem = linked;
        assert.deepEqual(linked.matched_item_ids, [itemE.id]);

        const ownerUpdate = await rest(
          `saved_inspiration?id=eq.${linked.id}`,
          {
            method: "PATCH",
            accessToken: userE.accessToken,
            body: { title: "Linked look updated" },
            prefer: "return=representation",
          }
        );
        equal(ownerUpdate.status, 200, "owner can update own inspiration");
        equal(ownerUpdate.data?.[0]?.title, "Linked look updated");

        const crossSelectLinked = await rest(
          `saved_inspiration?id=eq.${linked.id}&select=id`,
          { accessToken: userF.accessToken }
        );
        equal(
          crossSelectLinked.data?.length ?? 0,
          0,
          "F still cannot read the linked row"
        );
      }
    );

    await t.test(
      "weather endpoint reports live weather and degrades safely",
      async () => {
        const missing = await api("/api/weather", { cookie: userE.cookie });
        expectStatus(missing, 200, "weather without location");
        equal(missing.data.weather, null);
        equal(missing.data.reason, "location_missing");

        const unknownPatch = await api("/api/profile", {
          method: "PATCH",
          cookie: userE.cookie,
          json: { location: "zzzznotarealplace12345" },
        });
        expectStatus(unknownPatch, 200, "set unknown location");
        const unknown = await api("/api/weather", { cookie: userE.cookie });
        expectStatus(unknown, 200, "weather with unknown location");
        equal(unknown.data.weather, null);
        ok(
          unknown.data.reason === "location_not_found" ||
            unknown.data.reason === "unavailable",
          `unknown location reason is graceful (got ${unknown.data.reason})`
        );
        equal(unknown.data.location, "zzzznotarealplace12345");

        const realPatch = await api("/api/profile", {
          method: "PATCH",
          cookie: userE.cookie,
          json: { location: "Austin" },
        });
        expectStatus(realPatch, 200, "set Austin location");
        const weather = await api("/api/weather", { cookie: userE.cookie });
        expectStatus(weather, 200, "weather with Austin location");
        const snapshot = weather.data.weather;
        if (snapshot) {
          equal(weather.data.reason, null);
          equal(weather.data.location, "Austin");
          equal(snapshot.location, "Austin");
          ok(
            typeof snapshot.resolvedLocation === "string" &&
              snapshot.resolvedLocation.includes("Austin"),
            "resolved location names Austin"
          );
          ok(Number.isFinite(snapshot.temperatureF), "temperatureF is numeric");
          ok(Number.isFinite(snapshot.temperatureC), "temperatureC is numeric");
          ok(Number.isFinite(snapshot.apparentF), "apparentF is numeric");
          ok(snapshot.highF >= snapshot.lowF, "daily high is at least low");
          ok(
            typeof snapshot.condition === "string" &&
              snapshot.condition.length > 0,
            "condition is non-empty"
          );
          ok(
            typeof snapshot.weatherCode === "number",
            "weather code is numeric"
          );
          ok(
            typeof snapshot.observedAt === "string" &&
              snapshot.observedAt.length > 0,
            "observedAt is present"
          );
        } else {
          equal(weather.data.reason, "unavailable");
        }

        const daily = await api("/api/outfits?today=true", {
          cookie: userE.cookie,
        });
        expectStatus(daily, 200, "daily batch with location set");
        if (snapshot) {
          const weatherContext = daily.data.batch?.constraints?.weatherContext;
          ok(
            typeof weatherContext === "string" &&
              weatherContext.includes("°F"),
            "daily batch stores the live weather context"
          );
        }

        const clearLocation = await api("/api/profile", {
          method: "PATCH",
          cookie: userE.cookie,
          json: { location: null },
        });
        expectStatus(clearLocation, 200, "clear location");
        const cleared = await api("/api/weather", { cookie: userE.cookie });
        expectStatus(cleared, 200, "weather after clearing location");
        equal(cleared.data.weather, null);
        equal(cleared.data.reason, "location_missing");
      }
    );

    await t.test(
      "account export and deletion include saved inspiration",
      async () => {
        const { secondItem, linkedItem, fItem } = state;

        const exportE = await api("/api/profile/export", {
          cookie: userE.cookie,
        });
        expectStatus(exportE, 200, "export E");
        const savedE = exportE.data.savedInspiration;
        ok(Array.isArray(savedE), "export includes savedInspiration array");
        equal(savedE.length, 2, "E exports both saved rows");
        const exportedEIds = new Set(savedE.map((row) => row.id));
        ok(exportedEIds.has(secondItem.id), "E export includes API row");
        ok(exportedEIds.has(linkedItem.id), "E export includes linked row");
        const linkedRow = savedE.find((row) => row.id === linkedItem.id);
        equal(linkedRow.title, "Linked look updated");
        assert.deepEqual(linkedRow.matched_item_ids, [state.itemE.id]);
        const textE = JSON.stringify(exportE.data);
        ok(!textE.includes(fItem.id), "E export excludes F's saved row");
        ok(
          !textE.includes("https://f.example.com/look"),
          "E export excludes F's saved URL"
        );
        for (const row of savedE) {
          equal(row.user_id, userE.id, "export rows belong to E");
        }

        const exportF = await api("/api/profile/export", {
          cookie: userF.cookie,
        });
        expectStatus(exportF, 200, "export F");
        equal(
          exportF.data.savedInspiration.length,
          1,
          "F export includes own saved row"
        );
        equal(exportF.data.savedInspiration[0].id, fItem.id);
        ok(
          !JSON.stringify(exportF.data).includes(secondItem.id),
          "F export excludes E's saved rows"
        );

        const deleted = await api("/api/account/delete", {
          method: "POST",
          cookie: userF.cookie,
          json: { confirmation: "DELETE" },
        });
        expectStatus(deleted, 200, "delete account F");
        equal(deleted.data.success, true);

        const fSaved = await admin
          .from("saved_inspiration")
          .select("*")
          .eq("user_id", userF.id);
        equal(fSaved.data?.length ?? 0, 0, "F's saved inspiration deleted");
        const fItems = await admin
          .from("wardrobe_items")
          .select("*")
          .eq("user_id", userF.id);
        equal(fItems.data?.length ?? 0, 0, "F's wardrobe items deleted");
        const eSaved = await admin
          .from("saved_inspiration")
          .select("id")
          .eq("user_id", userE.id);
        equal(eSaved.data?.length ?? 0, 2, "E's saved rows survive F deletion");

        const afterDelete = await api("/api/inspiration", {
          cookie: userF.cookie,
        });
        expectStatus(afterDelete, 401, "deleted F session rejected");

        const exportEAfter = await api("/api/profile/export", {
          cookie: userE.cookie,
        });
        expectStatus(exportEAfter, 200, "E export after F deletion");
        equal(exportEAfter.data.savedInspiration.length, 2);
      }
    );
  } finally {
    for (const id of createdIds) {
      await forceCleanupUser(id);
    }
  }
});
