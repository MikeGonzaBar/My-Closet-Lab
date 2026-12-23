import {
  getMockDatabaseSnapshot,
  resetMockDatabase,
  updateMockDatabase,
} from "@/data/mock-store";
import { createId } from "@/lib/id";
import {
  MOCK_USER_ID,
  type BodyMeasurement,
  type Profile,
  type StylePreferences,
} from "@/types/domain";

function initialsFor(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "MC";
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export const profileRepository = {
  updateProfile(
    patch: Partial<
      Pick<Profile, "displayName" | "email" | "unitPreference" | "location">
    >
  ): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => ({
      ...db,
      profile: {
        ...db.profile,
        ...patch,
        initials: patch.displayName
          ? initialsFor(patch.displayName)
          : db.profile.initials,
        updatedAt: nowIso,
      },
    }));
  },

  updatePreferences(
    patch: Partial<Omit<StylePreferences, "id" | "userId" | "updatedAt">>
  ): void {
    const nowIso = new Date().toISOString();
    updateMockDatabase((db) => ({
      ...db,
      preferences: {
        ...db.preferences,
        ...patch,
        updatedAt: nowIso,
      },
    }));
  },

  /** Appends a dated body-measurement record (history is never overwritten). */
  addBodyMeasurement(
    input: Omit<BodyMeasurement, "id" | "userId" | "createdAt">
  ): void {
    const nowIso = new Date().toISOString();
    const measurement: BodyMeasurement = {
      ...input,
      id: createId("measurement"),
      userId: MOCK_USER_ID,
      createdAt: nowIso,
    };
    updateMockDatabase((db) => ({
      ...db,
      bodyMeasurements: [...db.bodyMeasurements, measurement],
    }));
  },

  /** Local JSON backup of the mock database. */
  exportDatabase(): string {
    return JSON.stringify(getMockDatabaseSnapshot(), null, 2);
  },

  resetToSeed(): void {
    resetMockDatabase();
  },
};
