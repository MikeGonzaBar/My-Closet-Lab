"use client";

import { useSyncExternalStore } from "react";
import type { MockDatabase } from "@/types/domain";
import {
  getMockDatabaseServerSnapshot,
  getMockDatabaseSnapshot,
  getMockStoreServerHydrated,
  isMockStoreHydrated,
  subscribeMockDatabase,
} from "./mock-store";

/**
 * Subscribes to the localStorage-backed mock database. Safe for SSR: the
 * server snapshot is the deterministic seed, and updates arrive after mount.
 */
export function useMockDatabase(): MockDatabase {
  return useSyncExternalStore(
    subscribeMockDatabase,
    getMockDatabaseSnapshot,
    getMockDatabaseServerSnapshot
  );
}

/**
 * `false` during SSR and the first hydration render, then `true` once the
 * store has read `localStorage`. Use to gate screens keyed on stored data.
 */
export function useMockStoreHydrated(): boolean {
  return useSyncExternalStore(
    subscribeMockDatabase,
    isMockStoreHydrated,
    getMockStoreServerHydrated
  );
}
