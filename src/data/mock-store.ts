import type { MockDatabase } from "@/types/domain";
import { createSeedDatabase, MOCK_SCHEMA_VERSION } from "./seed";

export const MOCK_STORAGE_KEY = "mcl-mock-db";

type Listener = () => void;

const listeners = new Set<Listener>();

/** Stable seed used for SSR and for the very first client render. */
const INITIAL_DATABASE: MockDatabase = createSeedDatabase();

let currentDatabase: MockDatabase = INITIAL_DATABASE;
let hydrated = false;
let storageListenerAttached = false;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMockDatabase(value: unknown): value is MockDatabase {
  if (!isRecord(value)) return false;
  return (
    value.schemaVersion === MOCK_SCHEMA_VERSION &&
    isRecord(value.profile) &&
    isRecord(value.preferences) &&
    Array.isArray(value.bodyMeasurements) &&
    Array.isArray(value.wardrobeItems) &&
    Array.isArray(value.itemImages) &&
    Array.isArray(value.garmentMeasurements) &&
    Array.isArray(value.recommendationBatches) &&
    Array.isArray(value.outfits) &&
    Array.isArray(value.outfitItems) &&
    Array.isArray(value.outfitFeedback) &&
    Array.isArray(value.itemEvents) &&
    Array.isArray(value.occasionRequests) &&
    Array.isArray(value.savedInspiration)
  );
}

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function readStoredDatabase(): MockDatabase | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isMockDatabase(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredDatabase(database: MockDatabase): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(database));
  } catch (error) {
    // Private mode or a full quota should never crash the UI.
    console.warn("[My Closet Lab] Unable to persist mock data locally.", error);
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== MOCK_STORAGE_KEY) return;
  if (event.newValue === null) {
    currentDatabase = createSeedDatabase();
    hydrated = true;
    emit();
    return;
  }
  try {
    const parsed: unknown = JSON.parse(event.newValue);
    if (isMockDatabase(parsed)) {
      currentDatabase = parsed;
      hydrated = true;
      emit();
    }
  } catch {
    // Ignore malformed values written by other tabs/extensions.
  }
}

/**
 * Loads persisted data after mount. Called from `<StoreHydrator />` so the
 * first client render always matches the server snapshot.
 */
export function hydrateMockStore(): void {
  if (typeof window === "undefined" || hydrated) return;
  hydrated = true;

  if (!storageListenerAttached) {
    window.addEventListener("storage", handleStorageEvent);
    storageListenerAttached = true;
  }

  const stored = readStoredDatabase();
  if (stored) {
    if (stored !== currentDatabase) {
      currentDatabase = stored;
    }
    // Notify hydration-aware subscribers (e.g. the item form skeleton) even
    // when the persisted snapshot matched the deterministic seed.
    emit();
    return;
  }

  // First visit (or schema bump): persist the freshly seeded database.
  writeStoredDatabase(INITIAL_DATABASE);
  emit();
}

/** Whether the client store has finished its first localStorage read. */
export function isMockStoreHydrated(): boolean {
  return hydrated;
}

/** Server snapshot for hydration-aware hooks. */
export function getMockStoreServerHydrated(): boolean {
  return false;
}

function ensureClientHydrated(): void {
  if (typeof window === "undefined" || hydrated) return;
  hydrated = true;
  if (!storageListenerAttached) {
    window.addEventListener("storage", handleStorageEvent);
    storageListenerAttached = true;
  }
  const stored = readStoredDatabase();
  if (stored) {
    currentDatabase = stored;
  }
}

/** Subscribe for `useSyncExternalStore`. */
export function subscribeMockDatabase(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Client snapshot (current in-memory database reference). */
export function getMockDatabaseSnapshot(): MockDatabase {
  return currentDatabase;
}

/** Server snapshot (stable seed reference for hydration). */
export function getMockDatabaseServerSnapshot(): MockDatabase {
  return INITIAL_DATABASE;
}

/**
 * Applies an immutable update, persists it to `localStorage`, and notifies
 * subscribers. Returning the same reference skips persistence and re-renders.
 */
export function updateMockDatabase(
  updater: (database: MockDatabase) => MockDatabase
): void {
  ensureClientHydrated();
  const next = updater(currentDatabase);
  if (next === currentDatabase) return;
  currentDatabase = next;
  writeStoredDatabase(currentDatabase);
  emit();
}

/** Restores the seeded mock database (used by Profile & Settings later). */
export function resetMockDatabase(): void {
  ensureClientHydrated();
  currentDatabase = createSeedDatabase();
  writeStoredDatabase(currentDatabase);
  emit();
}

/** Replaces the whole database (used by import/restore flows later). */
export function replaceMockDatabase(database: MockDatabase): void {
  ensureClientHydrated();
  currentDatabase = database;
  writeStoredDatabase(currentDatabase);
  emit();
}

export { isMockDatabase };
