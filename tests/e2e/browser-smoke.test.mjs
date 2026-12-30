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

test("Phase 3D live /profile browser flow across desktop/mobile and light/dark", async () => {
  const server = await fetch(`${BASE_URL}/login`).catch(() => null);
  assert.ok(
    server && server.ok,
    `Expected the app at ${BASE_URL} (start the build and set TEST_BASE_URL)`
  );

  const session = await launchBrowser();
  const { send, evaluate, waitFor, navigate, clickTheme, waitForNotice } =
    session;
  const setInputHelper = SET_INPUT_HELPER;
  const createdIds = [];

  try {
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
      session.resetErrors();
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

      await session.login(email, PASSWORD);
      assert.notEqual(
        await evaluate("location.pathname"),
        "/login",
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

      assert.deepEqual(session.getErrors(), [], `${scenario.name}: zero browser errors`);
      console.log(
        `E2E PASS ${scenario.name}: ${layout.viewport.join("x")} ${layout.bg}, export ${exported.measurements} measurement(s), account deleted`
      );
    }
  } finally {
    await session.close();
    for (const id of createdIds) await cleanupUser(admin, id);
  }
});
