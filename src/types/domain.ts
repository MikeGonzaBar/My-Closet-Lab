/**
 * Domain types for My Closet Lab.
 *
 * These types mirror the 13-table PRD schema 1:1 (plus the single-user mock
 * database envelope) so the UI-first `localStorage` repositories can be swapped
 * for Supabase-backed API implementations without changing component code.
 */

/* -------------------------------------------------------------------------- */
/* Enums (controlled vocabularies)                                            */
/* -------------------------------------------------------------------------- */

export const UNITS = ["cm", "in"] as const;
export type Unit = (typeof UNITS)[number];

export const ITEM_STATUSES = [
  "available",
  "laundry",
  "repair",
  "packed",
  "archived",
] as const;
export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const ITEM_CATEGORIES = [
  "tops",
  "bottoms",
  "outerwear",
  "footwear",
  "one-piece",
  "accessories",
  "base-layers",
] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const SEASONS = ["spring", "summer", "fall", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const FORMALITIES = ["casual", "smart-casual", "formal"] as const;
export type Formality = (typeof FORMALITIES)[number];

export const OUTFIT_SOURCES = ["daily", "custom"] as const;
export type OutfitSource = (typeof OUTFIT_SOURCES)[number];

export const OUTFIT_ROLES = [
  "top",
  "bottom",
  "footwear",
  "outerwear",
  "accessory",
  "base_layer",
  "one_piece",
] as const;
export type OutfitRole = (typeof OUTFIT_ROLES)[number];

export const FEEDBACK_TYPES = [
  "like",
  "dislike",
  "save",
  "reject",
  "worn",
  "replace_request",
] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];

export const ITEM_EVENT_TYPES = [
  "generated",
  "shown",
  "selected",
  "worn",
  "rejected",
] as const;
export type ItemEventType = (typeof ITEM_EVENT_TYPES)[number];

/* -------------------------------------------------------------------------- */
/* 1. profiles                                                                */
/* -------------------------------------------------------------------------- */

export interface Profile {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  /** Two-letter avatar initials derived from the display name. */
  initials: string;
  /** Preferred display unit for body measurements and lengths. */
  unitPreference: Unit;
  /** Optional city label for the weather greeting line. */
  location: string | null;
  createdAt: string;
  updatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* 2. body_measurements (dated history; canonical values stored in cm / kg)   */
/* -------------------------------------------------------------------------- */

export interface BodyMeasurement {
  id: string;
  userId: string;
  /** Calendar date of the entry (ISO 8601). */
  recordedAt: string;
  /** Unit the user entered / prefers to read this record in. */
  unit: Unit;
  /** Canonical metric values — convert with `src/lib/units.ts` for display. */
  heightCm: number | null;
  weightKg: number | null;
  chestCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  inseamCm: number | null;
  shoulderCm: number | null;
  notes: string | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 3. style_preferences                                                       */
/* -------------------------------------------------------------------------- */

export interface StylePreferences {
  id: string;
  userId: string;
  preferredStyles: string[];
  avoidStyles: string[];
  preferredFit: string;
  preferredColors: string[];
  avoidedColors: string[];
  /** How much layering the user enjoys in daily outfits. */
  layering: "minimal" | "balanced" | "layered";
  updatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* 4. wardrobe_items                                                          */
/* -------------------------------------------------------------------------- */

export interface WardrobeItem {
  id: string;
  userId: string;
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fit: string;
  fabric: string;
  seasons: Season[];
  styleTags: string[];
  formality: Formality;
  status: ItemStatus;
  /** Signed URL (or legacy public sample path). */
  imageUrl: string;
  /** Signed URL of the small WebP thumbnail when a private original exists. */
  thumbnailUrl?: string;
  imageAlt: string;
  favorite: boolean;
  wearCount: number;
  lastWornAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* 5. item_images (private storage path in production)                        */
/* -------------------------------------------------------------------------- */

export interface ItemImage {
  id: string;
  userId: string;
  itemId: string;
  /** Owner-scoped private path inside `closet-images` (or legacy local path). */
  storagePath: string;
  /** Short-lived signed URL for private originals; legacy URL/path otherwise. */
  url: string;
  /** Owner-scoped private thumbnail path (max edge 480px WebP). */
  thumbnailPath: string | null;
  /** Short-lived signed URL for the thumbnail, when one exists. */
  thumbnailUrl: string | null;
  thumbnailWidth: number | null;
  thumbnailHeight: number | null;
  alt: string;
  isPrimary: boolean;
  width: number | null;
  height: number | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 6. garment_measurements (per-item construction measurements)               */
/* -------------------------------------------------------------------------- */

export interface GarmentMeasurement {
  id: string;
  userId: string;
  itemId: string;
  /** Unit of the values below (entry unit for this garment). */
  unit: Unit;
  chest: number | null;
  waist: number | null;
  length: number | null;
  inseam: number | null;
  sleeve: number | null;
  shoulder: number | null;
  notes: string | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 7. recommendation_batches                                                   */
/* -------------------------------------------------------------------------- */

export interface OutfitConstraints {
  occasion?: string;
  dressCode?: string;
  weatherContext?: string;
  /** Hard exclusions detected from a custom prompt (e.g. `denim`, `boots`). */
  excludeTerms?: string[];
  /** Categories excluded by a custom prompt (e.g. `outerwear` for "no layers"). */
  excludeCategories?: ItemCategory[];
  /** Style words detected from a custom prompt (e.g. `Minimalist`). */
  styles?: string[];
  /** Preferred colors detected from a custom prompt (e.g. `Charcoal`). */
  colors?: string[];
  /** Wardrobe item ids the user explicitly asked to style. */
  featureItemIds?: string[];
}

export interface RecommendationBatch {
  id: string;
  userId: string;
  /** Local calendar date (`YYYY-MM-DD`) the batch belongs to. */
  localDate: string;
  source: OutfitSource;
  /** Natural-language prompt for custom batches. */
  prompt: string | null;
  constraints: OutfitConstraints | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 8. outfits                                                                 */
/* -------------------------------------------------------------------------- */

export interface Outfit {
  id: string;
  userId: string;
  batchId: string;
  title: string;
  /** Compatibility percentage (0–100). */
  score: number;
  reason: string;
  occasion: string;
  weatherSummary: string;
  source: OutfitSource;
  isSaved: boolean;
  /** When the user last marked this outfit as worn. */
  wornAt: string | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 9. outfit_items (join table with outfit_role)                              */
/* -------------------------------------------------------------------------- */

export interface OutfitItem {
  id: string;
  userId: string;
  outfitId: string;
  itemId: string;
  role: OutfitRole;
  sortOrder: number;
}

/* -------------------------------------------------------------------------- */
/* 10. item_events (append-only rotation history)                             */
/* -------------------------------------------------------------------------- */

export interface ItemEvent {
  id: string;
  userId: string;
  itemId: string;
  outfitId: string | null;
  type: ItemEventType;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 11. outfit_feedback                                                        */
/* -------------------------------------------------------------------------- */

export interface OutfitFeedback {
  id: string;
  userId: string;
  outfitId: string;
  type: FeedbackType;
  note: string | null;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 12. occasion_requests                                                      */
/* -------------------------------------------------------------------------- */

export interface OccasionRequest {
  id: string;
  userId: string;
  prompt: string;
  constraints: OutfitConstraints;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* 13. saved_inspiration (external inspiration — Phase 7 live data)           */
/* -------------------------------------------------------------------------- */

export interface SavedInspiration {
  id: string;
  userId: string;
  title: string;
  sourceName: string;
  sourceUrl: string;
  imageUrl: string;
  imageAlt: string;
  notes: string | null;
  /** Owned wardrobe items that visually echo this inspiration. */
  matchedItemIds: string[];
  /** True for clearly-labelled sample preview entries until Phase 7. */
  isPreview: boolean;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/* Mock database envelope (used by `src/data/mock-store.ts`)                  */
/* -------------------------------------------------------------------------- */

export interface MockDatabase {
  schemaVersion: number;
  profile: Profile;
  preferences: StylePreferences;
  bodyMeasurements: BodyMeasurement[];
  wardrobeItems: WardrobeItem[];
  itemImages: ItemImage[];
  garmentMeasurements: GarmentMeasurement[];
  recommendationBatches: RecommendationBatch[];
  outfits: Outfit[];
  outfitItems: OutfitItem[];
  outfitFeedback: OutfitFeedback[];
  itemEvents: ItemEvent[];
  occasionRequests: OccasionRequest[];
  savedInspiration: SavedInspiration[];
}

/** The signed-in mock user. Swapped for `auth.uid()` in Phase 2. */
export const MOCK_USER_ID = "user-alex-rivera";
