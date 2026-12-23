import {
  CATEGORY_ORDER,
  type AvailabilityFilter,
  type SortOption,
} from "@/lib/catalog";
import type { ItemCategory, WardrobeItem } from "@/types/domain";

export type CategoryFilter = "all" | ItemCategory;

export interface ClosetFilters {
  query: string;
  category: CategoryFilter;
  availability: AvailabilityFilter;
  sort: SortOption;
}

export interface ClosetSummary {
  /** Non-archived pieces — the working wardrobe. */
  activeCount: number;
  archivedCount: number;
  availableCount: number;
  /** Categories represented by at least one active piece. */
  categoryCount: number;
  presentCategories: ItemCategory[];
}

function matchesAvailability(
  item: WardrobeItem,
  availability: AvailabilityFilter
): boolean {
  if (availability === "all") return item.status !== "archived";
  return item.status === availability;
}

function matchesQuery(item: WardrobeItem, query: string): boolean {
  if (!query) return true;
  const haystack = [
    item.name,
    item.brand,
    item.color,
    item.fabric,
    item.subcategory,
    item.fit,
    item.size,
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(query);
}

function sortItems(items: WardrobeItem[], sort: SortOption): WardrobeItem[] {
  const sorted = [...items];
  switch (sort) {
    case "most-worn":
      sorted.sort(
        (a, b) =>
          b.wearCount - a.wearCount || b.createdAt.localeCompare(a.createdAt)
      );
      break;
    case "least-worn":
      sorted.sort(
        (a, b) =>
          a.wearCount - b.wearCount || a.name.localeCompare(b.name)
      );
      break;
    case "recent":
    default:
      sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      break;
  }
  return sorted;
}

/**
 * Applies availability + search + category filters, then sorts.
 * `availability: "all"` intentionally hides archived pieces.
 */
export function filterClosetItems(
  items: readonly WardrobeItem[],
  filters: ClosetFilters
): WardrobeItem[] {
  const query = filters.query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (!matchesAvailability(item, filters.availability)) return false;
    if (filters.category !== "all" && item.category !== filters.category) {
      return false;
    }
    return matchesQuery(item, query);
  });
  return sortItems(filtered, filters.sort);
}

/**
 * Category chip counts based on the active search + availability filters,
 * before the category filter is applied (so switching pills keeps counts).
 */
export function getCategoryCounts(
  items: readonly WardrobeItem[],
  options: { query: string; availability: AvailabilityFilter }
): { all: number; byCategory: Record<ItemCategory, number> } {
  const query = options.query.trim().toLowerCase();
  const base = items.filter(
    (item) =>
      matchesAvailability(item, options.availability) &&
      matchesQuery(item, query)
  );
  const byCategory = Object.fromEntries(
    CATEGORY_ORDER.map((category) => [category, 0])
  ) as Record<ItemCategory, number>;
  for (const item of base) {
    byCategory[item.category] += 1;
  }
  return { all: base.length, byCategory };
}

/**
 * Categories that exist in the closet (including archived pieces) so filter
 * pills stay stable while pieces are archived or filtered.
 */
export function getPresentCategories(
  items: readonly WardrobeItem[]
): ItemCategory[] {
  return CATEGORY_ORDER.filter((category) =>
    items.some((item) => item.category === category)
  );
}

/**
 * Categories represented within the current availability scope (active
 * wardrobe by default, or archived/laundry/etc. when filtered).
 */
export function getPresentCategoriesForAvailability(
  items: readonly WardrobeItem[],
  availability: AvailabilityFilter
): ItemCategory[] {
  return CATEGORY_ORDER.filter((category) =>
    items.some(
      (item) =>
        item.category === category && matchesAvailability(item, availability)
    )
  );
}

export function getClosetSummary(
  items: readonly WardrobeItem[]
): ClosetSummary {
  const active = items.filter((item) => item.status !== "archived");
  const presentCategories = getPresentCategories(active);
  return {
    activeCount: active.length,
    archivedCount: items.length - active.length,
    availableCount: active.filter((item) => item.status === "available").length,
    categoryCount: presentCategories.length,
    presentCategories,
  };
}

export function getItemById(
  items: readonly WardrobeItem[],
  itemId: string | null | undefined
): WardrobeItem | null {
  if (!itemId) return null;
  return items.find((item) => item.id === itemId) ?? null;
}
