"use client";

import { useEffect } from "react";
import { hydrateMockStore } from "@/data/mock-store";

/** Loads the localStorage database after hydration (never during SSR). */
export function StoreHydrator() {
  useEffect(() => {
    hydrateMockStore();
  }, []);

  return null;
}
