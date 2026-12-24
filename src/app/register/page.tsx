"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/client";
import { lbToKg, lengthToCm } from "@/lib/units";
import type { Unit } from "@/types/domain";

const FIT_OPTIONS = ["Slim", "Regular", "Relaxed", "Oversized"];
const STYLE_OPTIONS = [
  "Minimalist",
  "Smart Casual",
  "Quiet Luxury",
  "Heritage",
  "Relaxed",
];
const COLOR_OPTIONS = [
  "Indigo",
  "Oatmeal",
  "Olive",
  "Charcoal",
  "Terracotta",
];

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [location, setLocation] = useState("");
  const [unitPreference, setUnitPreference] = useState<Unit>("in");
  const [preferredFit, setPreferredFit] = useState("Regular");
  const [preferredStyles, setPreferredStyles] = useState<string[]>([]);
  const [preferredColors, setPreferredColors] = useState<string[]>([]);
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [chest, setChest] = useState("");
  const [waist, setWaist] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const toggle = (
    values: string[],
    value: string,
    setter: (values: string[]) => void
  ) => setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);

  const signUp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (
      !email.trim() ||
      !password ||
      !confirmPassword ||
      !displayName.trim()
    ) {
      setError("Enter your email, password, and display name.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    const optionalNumber = (value: string) =>
      value.trim() === "" ? null : Number(value);
    const heightValue = optionalNumber(height);
    const weightValue = optionalNumber(weight);
    const chestValue = optionalNumber(chest);
    const waistValue = optionalNumber(waist);
    const supabase = createClient();
    const { data, error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          display_name: displayName.trim(),
          location: location.trim() || null,
          unit_preference: unitPreference,
          preferred_fit: preferredFit,
          preferred_styles: preferredStyles,
          preferred_colors: preferredColors,
          height_cm:
            heightValue == null ? null : lengthToCm(heightValue, unitPreference),
          weight_kg:
            weightValue == null
              ? null
              : unitPreference === "in"
                ? lbToKg(weightValue)
                : weightValue,
          chest_cm:
            chestValue == null ? null : lengthToCm(chestValue, unitPreference),
          waist_cm:
            waistValue == null ? null : lengthToCm(waistValue, unitPreference),
        },
      },
    });

    if (signUpError) {
      setError(signUpError.message);
      return;
    }

    if (data.session) {
      router.push("/");
      router.refresh();
      return;
    }

    setSuccess(
      "Account created. Check your email to confirm it, then return to Sign in."
    );
  };

  return (
    <main className="flex min-h-dvh justify-center bg-background px-4 py-4">
      <div className="w-full max-w-[356px]">
        <div className="mb-2 flex items-center gap-2">
          <Image
            src="/images/logo-mc.png"
            alt=""
            width={32}
            height={32}
            className="h-8 w-8"
          />
          <div className="leading-tight">
            <p className="font-display text-title-md text-on-surface">
              My Closet
            </p>
            <p className="text-label-sm text-on-surface-variant">Private wardrobe</p>
          </div>
        </div>
        <section className="w-full rounded-[8px] border border-outline-variant bg-surface-container-lowest p-5">
        <div>
          <p className="text-label-md text-on-surface-variant">Create an account</p>
          <h1 className="mt-0.5 font-display text-title-lg text-on-surface">
            Register for My Closet Lab
          </h1>
        </div>

        <form onSubmit={signUp} className="mt-4 grid gap-5">
          <label className="grid gap-1 text-label-md text-on-surface">
            <span>
              Display name <span className="text-error">*</span>
            </span>
            <Input
              placeholder="Alex Rivera"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              autoComplete="name"
              className="h-10"
            />
          </label>
          <label className="grid gap-1 text-label-md text-on-surface">
            Email
            <Input
              type="email"
              placeholder="alex@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              className="h-10"
            />
          </label>
          <div className="grid gap-1 text-label-md text-on-surface">
            <label htmlFor="register-password">Password</label>
            <div className="relative">
              <Input
                id="register-password"
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                className="h-10 pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 flex -translate-y-1/2 cursor-pointer items-center justify-center text-on-surface-variant"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <label className="grid gap-1 text-label-md text-on-surface">
            Confirm password
            <Input
              type="password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              className="h-10"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-label-md text-on-surface">
              Location (optional)
              <Input
                placeholder="Los Angeles, CA"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                autoComplete="address-level2"
                className="h-10"
              />
            </label>
            <label className="grid gap-1 text-label-md text-on-surface">
              Preferred units
              <select
                value={unitPreference}
                onChange={(event) => setUnitPreference(event.target.value as Unit)}
                className="h-10 rounded-[8px] border border-outline-variant bg-surface-container-lowest px-2 text-sm"
              >
                <option value="in">Imperial (in / lb)</option>
                <option value="cm">Metric (cm / kg)</option>
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-label-md text-on-surface">
            <span>
              Preferred fit <span className="text-error">*</span>
            </span>
            <select
              value={preferredFit}
              onChange={(event) => setPreferredFit(event.target.value)}
              className="h-10 rounded-[8px] border border-outline-variant bg-surface-container-lowest px-2 text-sm"
            >
              {FIT_OPTIONS.map((fit) => (
                <option key={fit}>{fit}</option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend className="mb-1.5 text-label-md">Preferred styles (optional)</legend>
            <div className="flex flex-wrap gap-1.5">
              {STYLE_OPTIONS.map((style) => (
                <button
                  key={style}
                  type="button"
                  aria-pressed={preferredStyles.includes(style)}
                  onClick={() => toggle(preferredStyles, style, setPreferredStyles)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-label-sm ${
                    preferredStyles.includes(style)
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline-variant"
                  }`}
                >
                  {style}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-1.5 text-label-md">Preferred colors (optional)</legend>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_OPTIONS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-pressed={preferredColors.includes(color)}
                  onClick={() => toggle(preferredColors, color, setPreferredColors)}
                  className={`cursor-pointer rounded-full border px-2.5 py-1 text-label-sm ${
                    preferredColors.includes(color)
                      ? "border-primary bg-primary text-on-primary"
                      : "border-outline-variant"
                  }`}
                >
                  {color}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="grid gap-2 rounded-[8px] border border-outline-variant p-2.5">
            <legend className="px-1 text-label-md">
              Body measurements (optional)
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["Height", height, setHeight],
                ["Weight", weight, setWeight],
                ["Chest", chest, setChest],
                ["Waist", waist, setWaist],
              ].map(([label, value, setter]) => (
                <label key={String(label)} className="grid gap-1 text-label-sm">
                  {String(label)}
                  <Input
                    type="number"
                    step="0.1"
                    value={String(value)}
                    onChange={(event) =>
                      (setter as (value: string) => void)(event.target.value)
                    }
                    className="h-10"
                  />
                </label>
              ))}
            </div>
          </fieldset>
          {error ? (
            <p role="alert" className="text-body-sm text-error">
              {error}
            </p>
          ) : null}
          {success ? (
            <p role="status" className="text-body-sm text-success">
              {success}
            </p>
          ) : null}
          <Button type="submit" className="h-10 text-label-lg text-on-primary">
            Create account
          </Button>
        </form>

        <p className="mt-3 text-center text-body-md text-on-surface-variant">
          Already have an account?{" "}
          <Link
            href="/login"
            className="text-primary hover:underline hover:underline-offset-4"
          >
            Sign in
          </Link>
        </p>
        </section>
      </div>
    </main>
  );
}
