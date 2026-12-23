import type {
  ItemCategory,
  ItemStatus,
  OutfitRole,
  Season,
  Formality,
} from "@/types/domain";

export const CATEGORY_ORDER: readonly ItemCategory[] = [
  "tops",
  "bottoms",
  "outerwear",
  "footwear",
  "one-piece",
  "accessories",
  "base-layers",
];

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  tops: "Tops",
  bottoms: "Bottoms",
  outerwear: "Outerwear",
  footwear: "Footwear",
  "one-piece": "One-piece",
  accessories: "Accessories",
  "base-layers": "Base layers",
};

export const ROLE_LABELS: Record<OutfitRole, string> = {
  top: "Top",
  bottom: "Bottom",
  footwear: "Footwear",
  outerwear: "Outerwear",
  accessory: "Accessory",
  base_layer: "Base layer",
  one_piece: "One-piece",
};

/** Which wardrobe categories can fill a given outfit slot. */
export const ROLE_TO_CATEGORIES: Record<OutfitRole, readonly ItemCategory[]> = {
  top: ["tops"],
  bottom: ["bottoms"],
  footwear: ["footwear"],
  outerwear: ["outerwear"],
  accessory: ["accessories"],
  base_layer: ["base-layers"],
  one_piece: ["one-piece"],
};

/** Which outfit slot an item fills when a custom request features it. */
export const CATEGORY_TO_ROLE: Record<ItemCategory, OutfitRole> = {
  tops: "top",
  bottoms: "bottom",
  outerwear: "outerwear",
  footwear: "footwear",
  "one-piece": "one_piece",
  accessories: "accessory",
  "base-layers": "base_layer",
};

export type StatusBadgeTone = "neutral" | "olive" | "terracotta" | "outline";

export interface StatusMeta {
  label: string;
  badge: StatusBadgeTone;
  dotClass: string;
}

export const STATUS_META: Record<ItemStatus, StatusMeta> = {
  available: {
    label: "Available",
    badge: "olive",
    dotClass: "bg-success",
  },
  laundry: {
    label: "In laundry",
    badge: "terracotta",
    dotClass: "bg-tertiary",
  },
  repair: {
    label: "Repair",
    badge: "neutral",
    dotClass: "bg-warning",
  },
  packed: {
    label: "Packed",
    badge: "outline",
    dotClass: "bg-on-surface-variant",
  },
  archived: {
    label: "Archived",
    badge: "outline",
    dotClass: "bg-outline",
  },
};

export type SortOption = "recent" | "most-worn" | "least-worn";

export const SORT_OPTIONS: ReadonlyArray<{ value: SortOption; label: string }> = [
  { value: "recent", label: "Recently added" },
  { value: "most-worn", label: "Most worn" },
  { value: "least-worn", label: "Least worn" },
];

export type AvailabilityFilter = "all" | ItemStatus;

export const AVAILABILITY_OPTIONS: ReadonlyArray<{
  value: AvailabilityFilter;
  label: string;
}> = [
  { value: "all", label: "All availability" },
  { value: "available", label: "Available" },
  { value: "laundry", label: "In laundry" },
  { value: "repair", label: "Repair" },
  { value: "packed", label: "Packed" },
  { value: "archived", label: "Archived" },
];

export const SEASON_LABELS: Record<Season, string> = {
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
  winter: "Winter",
};

export const FORMALITY_LABELS: Record<Formality, string> = {
  casual: "Casual",
  "smart-casual": "Smart casual",
  formal: "Formal",
};
