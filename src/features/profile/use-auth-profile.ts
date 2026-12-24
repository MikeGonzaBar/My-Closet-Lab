"use client";

import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import type { Unit } from "@/types/domain";

export interface AuthProfile {
  displayName: string;
  email: string;
  location: string;
  unitPreference: Unit;
  preferredFit: string;
  preferredStyles: string[];
  preferredColors: string[];
  avoidedStyles: string[];
  avoidedColors: string[];
  heightCm: number | null;
  weightKg: number | null;
  chestCm: number | null;
  waistCm: number | null;
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function fromUser(user: User | null): AuthProfile | null {
  if (!user) return null;
  const metadata = user.user_metadata ?? {};
  const displayName =
    (typeof metadata.display_name === "string" && metadata.display_name.trim()) ||
    user.email?.split("@")[0] ||
    "My Closet user";
  const unitPreference =
    metadata.unit_preference === "cm" ? "cm" : "in";

  return {
    displayName,
    email: user.email ?? "",
    location:
      typeof metadata.location === "string" ? metadata.location : "",
    unitPreference,
    preferredFit:
      typeof metadata.preferred_fit === "string"
        ? metadata.preferred_fit
        : "Regular",
    preferredStyles: stringArray(metadata.preferred_styles),
    preferredColors: stringArray(metadata.preferred_colors),
    avoidedStyles: stringArray(metadata.avoid_styles),
    avoidedColors: stringArray(metadata.avoided_colors),
    heightCm: numberOrNull(metadata.height_cm),
    weightKg: numberOrNull(metadata.weight_kg),
    chestCm: numberOrNull(metadata.chest_cm),
    waistCm: numberOrNull(metadata.waist_cm),
  };
}

export function useAuthProfile() {
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (active) {
        setProfile(fromUser(data.user));
        setLoading(false);
      }
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setProfile(fromUser(session?.user ?? null));
      setLoading(false);
    });

    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  return { profile, loading };
}
