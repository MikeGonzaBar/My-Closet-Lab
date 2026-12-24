import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ProfileView } from "@/components/profile/profile-view";
import { createClient } from "@/lib/supabase/server";
import type { AuthProfile } from "@/features/profile/use-auth-profile";

export const metadata: Metadata = {
  title: "Profile & Settings",
};

function arrayValue(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function numberValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

async function AuthenticatedProfile() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const metadata = user.user_metadata ?? {};
  const displayName =
    (typeof metadata.display_name === "string" && metadata.display_name.trim()) ||
    user.email?.split("@")[0] ||
    "My Closet user";
  const unitPreference =
    metadata.unit_preference === "cm" ? ("cm" as const) : ("in" as const);

  const [{ data: profileRow }, { data: preferencesRow }, { data: measurementRows }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("display_name,email,initials,unit_preference,location")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("style_preferences")
        .select("preferred_styles,avoid_styles,preferred_fit,preferred_colors,avoided_colors")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("body_measurements")
        .select("height_cm,weight_kg,chest_cm,waist_cm,unit")
        .eq("user_id", user.id)
        .order("recorded_at", { ascending: false })
        .limit(1),
    ]);

  if (!profileRow) {
    await supabase.from("profiles").upsert({
      id: user.id,
      display_name: displayName,
      email: user.email ?? "",
      initials:
        displayName
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? "")
          .join("") || "MC",
      unit_preference: unitPreference,
      location: typeof metadata.location === "string" ? metadata.location : null,
    });
  }

  if (!preferencesRow) {
    await supabase.from("style_preferences").upsert({
      user_id: user.id,
      preferred_styles: arrayValue(metadata.preferred_styles),
      avoid_styles: arrayValue(metadata.avoid_styles),
      preferred_fit:
        typeof metadata.preferred_fit === "string"
          ? metadata.preferred_fit
          : "Regular",
      preferred_colors: arrayValue(metadata.preferred_colors),
      avoided_colors: arrayValue(metadata.avoided_colors),
      layering: "balanced",
    });
  }

  const measurement = measurementRows?.[0];
  const initialProfile: AuthProfile = {
    displayName: profileRow?.display_name ?? displayName,
    email: profileRow?.email ?? user.email ?? "",
    location: profileRow?.location ?? (typeof metadata.location === "string" ? metadata.location : ""),
    unitPreference:
      profileRow?.unit_preference === "cm"
        ? "cm"
        : profileRow?.unit_preference === "in"
          ? "in"
          : unitPreference,
    preferredFit: preferencesRow?.preferred_fit ??
      (typeof metadata.preferred_fit === "string" ? metadata.preferred_fit : "Regular"),
    preferredStyles: preferencesRow?.preferred_styles ?? arrayValue(metadata.preferred_styles),
    preferredColors: preferencesRow?.preferred_colors ?? arrayValue(metadata.preferred_colors),
    avoidedStyles: preferencesRow?.avoid_styles ?? arrayValue(metadata.avoid_styles),
    avoidedColors: preferencesRow?.avoided_colors ?? arrayValue(metadata.avoided_colors),
    heightCm: numberValue(measurement?.height_cm) ?? numberValue(metadata.height_cm),
    weightKg: numberValue(measurement?.weight_kg) ?? numberValue(metadata.weight_kg),
    chestCm: numberValue(measurement?.chest_cm) ?? numberValue(metadata.chest_cm),
    waistCm: numberValue(measurement?.waist_cm) ?? numberValue(metadata.waist_cm),
  };

  return <ProfileView initialProfile={initialProfile} />;
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-low" />}>
      <AuthenticatedProfile />
    </Suspense>
  );
}
