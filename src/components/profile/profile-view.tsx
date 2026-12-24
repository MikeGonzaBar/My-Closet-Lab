"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, LogOut, ShieldCheck, Trash2, X } from "lucide-react";
import { useMockStoreHydrated } from "@/data/hooks";
import { profileRepository } from "@/features/profile/repository";
import { createClient } from "@/lib/supabase/client";
import type { AuthProfile } from "@/features/profile/use-auth-profile";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import {
  convertLength,
  kgToLb,
  lbToKg,
  lengthFromCm,
  lengthToCm,
  weightFromKg,
} from "@/lib/units";
import type { Unit } from "@/types/domain";

const STYLE_OPTIONS = [
  "Minimalist",
  "Smart Casual",
  "Quiet Luxury",
  "Heritage",
  "Relaxed",
  "Athleisure",
];
const COLOR_OPTIONS = [
  "Indigo",
  "Oatmeal",
  "Olive",
  "Charcoal",
  "Terracotta",
  "Neon",
  "Pastel pink",
];

function toggleValue(values: string[], value: string): string[] {
  return values.includes(value)
    ? values.filter((entry) => entry !== value)
    : [...values, value];
}

export function ProfileView({ initialProfile }: { initialProfile: AuthProfile }) {
  const hydrated = useMockStoreHydrated();
  const router = useRouter();
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [email, setEmail] = useState(initialProfile.email);
  const [location, setLocation] = useState(initialProfile.location);
  const [units, setUnits] = useState<Unit>(initialProfile.unitPreference);
  const [height, setHeight] = useState(() =>
    initialProfile.heightCm != null
      ? lengthFromCm(initialProfile.heightCm, initialProfile.unitPreference).toFixed(1)
      : ""
  );
  const [weight, setWeight] = useState(() =>
    initialProfile.weightKg != null
      ? weightFromKg(initialProfile.weightKg, initialProfile.unitPreference).toFixed(1)
      : ""
  );
  const [chest, setChest] = useState(() =>
    initialProfile.chestCm != null
      ? lengthFromCm(initialProfile.chestCm, initialProfile.unitPreference).toFixed(1)
      : ""
  );
  const [waist, setWaist] = useState(() =>
    initialProfile.waistCm != null
      ? lengthFromCm(initialProfile.waistCm, initialProfile.unitPreference).toFixed(1)
      : ""
  );
  const [preferredStyles, setPreferredStyles] = useState(
    initialProfile.preferredStyles
  );
  const [avoidedStyles, setAvoidedStyles] = useState(initialProfile.avoidedStyles);
  const [preferredFit, setPreferredFit] = useState(initialProfile.preferredFit);
  const [preferredColors, setPreferredColors] = useState(
    initialProfile.preferredColors
  );
  const [avoidedColors, setAvoidedColors] = useState(
    initialProfile.avoidedColors
  );
  const [provider, setProvider] = useState("Mock (local)");
  const [imageAnalysis, setImageAnalysis] = useState(true);
  const [resetOpen, setResetOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-64 animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-low" />
      </div>
    );
  }

  const saveProfile = async () => {
    profileRepository.updateProfile({
      displayName,
      email,
      location: location || null,
      unitPreference: units,
    });
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setNotice("Could not save profile: you are not signed in.");
      return;
    }
    const initials =
      displayName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("") || "MC";
    const { error: tableError } = await supabase.from("profiles").upsert({
      id: user.id,
      display_name: displayName.trim(),
      email: user.email ?? email,
      initials,
      unit_preference: units,
      location: location.trim() || null,
    });
    const { error } = await supabase.auth.updateUser({
      data: {
        display_name: displayName.trim(),
        location: location.trim() || null,
        unit_preference: units,
      },
    });
    setNotice(
      tableError || error
        ? `Could not save profile: ${(tableError ?? error)?.message}`
        : "Profile saved."
    );
    if (!tableError && !error) router.refresh();
  };

  const savePreferences = async () => {
    profileRepository.updatePreferences({
      preferredStyles,
      avoidStyles: avoidedStyles,
      preferredFit,
      preferredColors,
      avoidedColors,
    });
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setNotice("Could not save preferences: you are not signed in.");
      return;
    }
    const { error: tableError } = await supabase
      .from("style_preferences")
      .upsert({
        user_id: user.id,
        preferred_styles: preferredStyles,
        avoid_styles: avoidedStyles,
        preferred_fit: preferredFit,
        preferred_colors: preferredColors,
        avoided_colors: avoidedColors,
      });
    const { error } = await supabase.auth.updateUser({
      data: {
        preferred_styles: preferredStyles,
        avoid_styles: avoidedStyles,
        preferred_fit: preferredFit,
        preferred_colors: preferredColors,
        avoided_colors: avoidedColors,
      },
    });
    setNotice(
      tableError || error
        ? `Could not save preferences: ${(tableError ?? error)?.message}`
        : "Style preferences saved."
    );
    if (!tableError && !error) router.refresh();
  };

  const exportJson = () => {
    const blob = new Blob([profileRepository.exportDatabase()], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "my-closet-lab-local-data.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetData = () => {
    profileRepository.resetToSeed();
    setResetOpen(false);
    setNotice("Local data reset to the demo seed.");
  };

  const signOut = async () => {
    await createClient().auth.signOut();
    router.push("/login");
  };

  const changeUnits = (nextUnit: Unit) => {
    if (nextUnit === units) return;
    const convertValue = (value: string) => {
      const parsed = Number(value);
      return Number.isFinite(parsed)
        ? convertLength(parsed, units, nextUnit).toFixed(1)
        : value;
    };
    const parsedWeight = Number(weight);
    if (Number.isFinite(parsedWeight)) {
      setWeight(
        (units === "in" ? lbToKg(parsedWeight) : kgToLb(parsedWeight)).toFixed(1)
      );
    }
    setHeight(convertValue(height));
    setChest(convertValue(chest));
    setWaist(convertValue(waist));
    setUnits(nextUnit);
  };

  const saveMeasurements = async () => {
    const optionalNumber = (value: string) =>
      value.trim() === "" ? null : Number(value);
    const heightValue = optionalNumber(height);
    const weightValue = optionalNumber(weight);
    const chestValue = optionalNumber(chest);
    const waistValue = optionalNumber(waist);
    profileRepository.addBodyMeasurement({
      recordedAt: new Date().toISOString(),
      unit: units,
      heightCm: heightValue == null ? null : lengthToCm(heightValue, units),
      weightKg:
        weightValue == null
          ? null
          : units === "in"
            ? lbToKg(weightValue)
            : weightValue,
      chestCm: chestValue == null ? null : lengthToCm(chestValue, units),
      waistCm: waistValue == null ? null : lengthToCm(waistValue, units),
      hipCm: null,
      inseamCm: null,
      shoulderCm: null,
      notes: "Updated from Profile & Settings.",
    });
    const heightCm = heightValue == null ? null : lengthToCm(heightValue, units);
    const weightKg =
      weightValue == null
        ? null
        : units === "in"
          ? lbToKg(weightValue)
          : weightValue;
    const chestCm = chestValue == null ? null : lengthToCm(chestValue, units);
    const waistCm = waistValue == null ? null : lengthToCm(waistValue, units);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setNotice("Could not save measurements: you are not signed in.");
      return;
    }
    const { error: tableError } = await supabase
      .from("body_measurements")
      .insert({
        user_id: user.id,
        unit: units,
        height_cm: heightCm,
        weight_kg: weightKg,
        chest_cm: chestCm,
        waist_cm: waistCm,
        notes: "Updated from Profile & Settings.",
      });
    const { error } = await supabase.auth.updateUser({
      data: {
        unit_preference: units,
        height_cm: heightCm,
        weight_kg: weightKg,
        chest_cm: chestCm,
        waist_cm: waistCm,
      },
    });
    setNotice(
      tableError || error
        ? `Could not save measurements: ${(tableError ?? error)?.message}`
        : "Body measurements saved."
    );
    if (!tableError && !error) router.refresh();
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-9">
      <header className="mb-6">
        <p className="text-label-md text-secondary">Personalize your lab</p>
        <h1 className="text-headline-lg text-on-surface">
          Profile &amp; settings
        </h1>
      </header>

      {notice ? (
        <div
          role="status"
          className="mb-5 flex items-start gap-3 rounded-[8px] border border-success/30 bg-success/10 px-3.5 py-3 text-body-sm text-success"
        >
          <span className="min-w-0 flex-1">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-success hover:bg-success/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-success"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.65fr)]">
        <div className="grid gap-5">
          <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
            <h2 className="mb-4 font-display text-title-lg">Account</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="grid gap-1.5 text-label-md">
                Display name
                <Input
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
              </label>
              <label className="grid gap-1.5 text-label-md">
                Email
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
              <label className="grid gap-1.5 text-label-md">
                Location
                <Input
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="City"
                />
              </label>
              <label className="grid gap-1.5 text-label-md">
                Measurement units
                <Select
                  value={units}
                  onChange={(event) =>
                    changeUnits(event.target.value as Unit)
                  }
                >
                  <option value="in">Imperial (in / lb)</option>
                  <option value="cm">Metric (cm / kg)</option>
                </Select>
              </label>
            </div>
            <Button className="mt-5" onClick={saveProfile}>
              Save account
            </Button>
          </section>

          <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
            <h2 className="mb-4 font-display text-title-lg">Style preferences</h2>
            <ChipEditor
              title="Preferred styles"
              options={STYLE_OPTIONS}
              values={preferredStyles}
              onChange={setPreferredStyles}
            />
            <ChipEditor
              title="Styles to avoid"
              options={STYLE_OPTIONS}
              values={avoidedStyles}
              onChange={setAvoidedStyles}
            />
            <label className="mt-5 grid gap-1.5 text-label-md">
              Preferred fit
              <Select
                value={preferredFit}
                onChange={(event) => setPreferredFit(event.target.value)}
              >
                {["Relaxed", "Slim", "Regular", "Oversized"].map((fit) => (
                  <option key={fit}>{fit}</option>
                ))}
              </Select>
            </label>
            <ChipEditor
              title="Preferred colors"
              options={COLOR_OPTIONS}
              values={preferredColors}
              onChange={setPreferredColors}
              swatches
            />
            <ChipEditor
              title="Avoided colors"
              options={COLOR_OPTIONS}
              values={avoidedColors}
              onChange={setAvoidedColors}
              swatches
            />
            <Button className="mt-5" variant="secondary" onClick={savePreferences}>
              Save preferences
            </Button>
          </section>
        </div>

        <div className="grid content-start gap-5">
          <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5">
            <h2 className="mb-3 font-display text-title-lg">Appearance</h2>
            <ThemeSwitcher />
          </section>

          <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <h2 className="font-display text-title-lg">Body measurements</h2>
              <div
                role="group"
                aria-label="Measurement unit system"
                className="inline-flex shrink-0 rounded-full border border-outline-variant bg-surface-container p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={units === "in"}
                  onClick={() => changeUnits("in")}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-label-sm ${
                    units === "in"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant"
                  }`}
                >
                  Imperial
                </button>
                <button
                  type="button"
                  aria-pressed={units === "cm"}
                  onClick={() => changeUnits("cm")}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-label-sm ${
                    units === "cm"
                      ? "bg-primary text-on-primary"
                      : "text-on-surface-variant"
                  }`}
                >
                  Metric
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <MeasurementInput
                label="Height"
                suffix={units}
                value={height}
                onChange={setHeight}
              />
              <MeasurementInput
                label="Weight"
                suffix={units === "in" ? "lb" : "kg"}
                value={weight}
                onChange={setWeight}
              />
              <MeasurementInput
                label="Chest"
                suffix={units}
                value={chest}
                onChange={setChest}
              />
              <MeasurementInput
                label="Waist"
                suffix={units}
                value={waist}
                onChange={setWaist}
              />
            </div>
            <Button className="mt-4 w-full" onClick={saveMeasurements}>
              Save measurement record
            </Button>
            <p className="mt-4 text-label-sm text-on-surface-variant">
              Measurements are stored with your account and unit preference.
            </p>
          </section>

          <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5">
            <div className="mb-3 flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-secondary" />
              <h2 className="font-display text-title-lg">AI &amp; privacy</h2>
            </div>
            <label className="grid gap-1.5 text-label-md">
              AI provider
              <Select
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
              >
                <option>Mock (local)</option>
                <option>Gemini</option>
                <option>OpenAI</option>
              </Select>
            </label>
            <label className="mt-4 flex items-center justify-between gap-3 text-label-md">
              Image analysis on upload
              <input
                type="checkbox"
                checked={imageAnalysis}
                onChange={(event) => setImageAnalysis(event.target.checked)}
              />
            </label>
          </section>

          <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5">
            <h2 className="mb-3 font-display text-title-lg">Account &amp; data</h2>
            <div className="grid gap-2">
              <Button variant="secondary" onClick={exportJson}>
                <Download className="h-4 w-4" />
                Export JSON
              </Button>
              <Button variant="secondary" onClick={signOut}>
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
              <Button variant="destructive" onClick={() => setResetOpen(true)}>
                <Trash2 className="h-4 w-4" />
                Reset local data
              </Button>
            </div>
          </section>
        </div>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        labelledBy="reset-dialog-title"
      >
        <h2 id="reset-dialog-title" className="font-display text-title-lg">
          Reset local data?
        </h2>
        <p className="mt-2 text-body-sm text-on-surface-variant">
          This restores the demo wardrobe and clears changes stored in this browser.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setResetOpen(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={resetData}>
            Reset data
          </Button>
        </div>
      </Modal>
    </main>
  );
}

function ChipEditor({
  title,
  options,
  values,
  onChange,
  swatches = false,
}: {
  title: string;
  options: string[];
  values: string[];
  onChange: (next: string[]) => void;
  swatches?: boolean;
}) {
  const colorSwatches: Record<string, string> = {
    Indigo: "#4f6077",
    Oatmeal: "#d8cdb8",
    Olive: "#747c52",
    Charcoal: "#3f4145",
    Terracotta: "#a85f45",
    Neon: "#d6ff32",
    "Pastel pink": "#d8a7b1",
  };

  return (
    <fieldset className="mt-5">
      <legend className="mb-2 text-label-md">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const selected = values.includes(option);
          const swatch = swatches ? colorSwatches[option] : undefined;

          return (
            <button
              key={option}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(toggleValue(values, option))}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-label-sm ${
                selected
                  ? "border-primary bg-primary text-on-primary"
                  : "border-outline-variant text-on-surface"
              } ${swatches && !selected ? "pr-2.5" : ""}`}
            >
              {swatch ? (
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-outline-variant"
                  style={{ backgroundColor: swatch }}
                />
              ) : null}
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function MeasurementInput({
  label,
  suffix,
  value,
  onChange,
}: {
  label: string;
  suffix: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-label-sm text-on-surface-variant">
      {label}
      <span className="relative block min-w-0">
        <input
          type="number"
          step="0.1"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-12 w-full min-w-0 rounded-[8px] border border-outline-variant bg-surface-container px-3 pr-12 font-mono text-title-md text-on-surface outline-none transition-colors focus:border-primary"
          aria-label={`${label} in ${suffix}`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-sm font-medium text-on-surface-variant"
        >
          {suffix}
        </span>
      </span>
    </label>
  );
}
