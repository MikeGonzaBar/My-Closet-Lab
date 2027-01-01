"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Camera,
  Plus,
  Search,
  Shirt,
  X,
} from "lucide-react";
import { ClosetItemCard } from "@/components/closet/closet-item-card";
import { ItemDetailModal } from "@/components/closet/item-detail-modal";
import { Button, buttonVariants } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  collectMeasurementsByItem,
  mapClosetItem,
  type ClosetItemRow,
} from "@/features/closet/live-mappers";
import {
  filterClosetItems,
  getCategoryCounts,
  getClosetSummary,
  getItemById,
  getPresentCategoriesForAvailability,
  type CategoryFilter,
} from "@/features/closet/selectors";
import {
  AVAILABILITY_OPTIONS,
  CATEGORY_LABELS,
  SORT_OPTIONS,
  type AvailabilityFilter,
  type SortOption,
} from "@/lib/catalog";
import { cn } from "@/lib/utils";
import type { GarmentMeasurement, WardrobeItem } from "@/types/domain";

export function ClosetView({
  initialRows,
}: {
  initialRows?: ClosetItemRow[];
} = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<WardrobeItem[]>(() =>
    initialRows ? initialRows.map(mapClosetItem) : []
  );
  const [measurementsByItem, setMeasurementsByItem] = useState<
    Record<string, GarmentMeasurement>
  >(() => (initialRows ? collectMeasurementsByItem(initialRows) : {}));
  const [loading, setLoading] = useState(!initialRows);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [availability, setAvailability] =
    useState<AvailabilityFilter>("all");
  const [sort, setSort] = useState<SortOption>("recent");
  const [previewEmpty, setPreviewEmpty] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const itemParam = searchParams.get("item");
    return itemParam || null;
  });

  const [prevInitialRows, setPrevInitialRows] = useState(initialRows);
  const [prevItemParam, setPrevItemParam] = useState(() =>
    searchParams.get("item")
  );
  const itemParam = searchParams.get("item");

  if (initialRows && initialRows !== prevInitialRows) {
    setPrevInitialRows(initialRows);
    setItems(initialRows.map(mapClosetItem));
    setMeasurementsByItem(collectMeasurementsByItem(initialRows));
    setLoading(false);
  }

  if (itemParam !== prevItemParam) {
    setPrevItemParam(itemParam);
    if (itemParam) {
      setSelectedId(itemParam);
    }
  }

  const fetchCloset = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      // Fetch the full working wardrobe (including archived rows) so search,
      // category counts, and availability switches stay client-instant.
      const response = await fetch("/api/closet");
      if (!response.ok) throw new Error("Failed to load closet");
      const data = await response.json();
      const rows: ClosetItemRow[] = data.items ?? [];
      const mapped: WardrobeItem[] = rows.map(mapClosetItem);
      setItems(mapped);
      setMeasurementsByItem(collectMeasurementsByItem(rows));
    } catch {
      setLoadError(
        "We couldn't load your closet right now. Check your connection and try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialRows) {
      void Promise.resolve().then(() => fetchCloset());
    }
  }, [initialRows, fetchCloset]);

  useEffect(() => {
    if (
      itemParam &&
      !loading &&
      !items.some((candidate) => candidate.id === itemParam)
    ) {
      void Promise.resolve().then(() => fetchCloset());
    }
  }, [itemParam, loading, items, fetchCloset]);

  const summary = useMemo(() => getClosetSummary(items), [items]);
  const presentCategories = useMemo(
    () => getPresentCategoriesForAvailability(items, availability),
    [items, availability]
  );
  const counts = useMemo(
    () => getCategoryCounts(items, { query, availability }),
    [items, query, availability]
  );
  const filtered = useMemo(
    () =>
      filterClosetItems(items, { query, category, availability, sort }),
    [items, query, category, availability, sort]
  );

  const selectedItem = getItemById(items, selectedId);
  const selectedMeasurement = selectedId ? measurementsByItem[selectedId] ?? null : null;
  const hasFilters =
    query.trim() !== "" || category !== "all" || availability !== "all";
  const showEmptyState =
    previewEmpty ||
    (summary.activeCount === 0 && availability !== "archived");

  const totalForCount =
    availability === "archived" ? summary.archivedCount : summary.activeCount;
  const subtitle = hasFilters
    ? `Showing ${filtered.length} of ${totalForCount} ${
        totalForCount === 1 ? "piece" : "pieces"
      } · across ${summary.categoryCount} ${
        summary.categoryCount === 1 ? "category" : "categories"
      }`
    : `${summary.activeCount} ${
        summary.activeCount === 1 ? "piece" : "pieces"
      } in your closet across ${summary.categoryCount} ${
        summary.categoryCount === 1 ? "category" : "categories"
      }`;

  const clearFilters = () => {
    setQuery("");
    setCategory("all");
    setAvailability("all");
  };

  const closeModal = useCallback(() => {
    setSelectedId(null);
    if (searchParams.get("item")) {
      router.replace("/closet", { scroll: false });
    }
  }, [router, searchParams]);

  const handleArchive = useCallback(
    async (item: WardrobeItem) => {
      try {
        const response = await fetch(`/api/closet/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "archived" }),
        });
        if (!response.ok) throw new Error("Failed to archive item");
        await fetchCloset();
        closeModal();
        setNotice(`${item.name} moved to archive.`);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Failed to archive item");
      }
    },
    [closeModal, fetchCloset]
  );

  const handleRestore = useCallback(
    async (item: WardrobeItem) => {
      try {
        const response = await fetch(`/api/closet/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "available" }),
        });
        if (!response.ok) throw new Error("Failed to restore item");
        await fetchCloset();
        closeModal();
        setNotice(`${item.name} restored to your wardrobe.`);
      } catch (err) {
        setNotice(err instanceof Error ? err.message : "Failed to restore item");
      }
    },
    [closeModal, fetchCloset]
  );

  const handleDeletePermanently = useCallback(
    async (item: WardrobeItem) => {
      try {
        const response = await fetch(
          `/api/closet/${item.id}?permanent=true`,
          { method: "DELETE" }
        );
        if (!response.ok) throw new Error("Failed to delete item permanently");
        await fetchCloset();
        closeModal();
        setNotice(`${item.name} deleted permanently.`);
      } catch (err) {
        setNotice(
          err instanceof Error
            ? err.message
            : "Failed to delete item permanently"
        );
      }
    },
    [closeModal, fetchCloset]
  );

  const showNoResults = !showEmptyState && filtered.length === 0;

  return (
    <>
      {loading ? (
        <div
          aria-hidden="true"
          className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12"
        >
          <div className="flex flex-col gap-2">
            <div className="h-8 w-40 rounded-[8px] bg-surface-container" />
            <div className="h-4 w-64 rounded-[4px] bg-surface-container" />
          </div>
          <div className="h-[118px] w-full rounded-[12px] border border-outline-variant bg-surface-container-low" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 5 }).map((_, index) => (
              <div
                key={index}
                className="aspect-[3/4] rounded-[12px] border border-outline-variant bg-surface-container-low"
              />
            ))}
          </div>
        </div>
      ) : loadError ? (
        <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 pb-28 pt-12 text-center sm:px-6 lg:py-20">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-error-container text-error">
            <AlertCircle className="h-7 w-7" aria-hidden="true" />
          </span>
          <div className="flex max-w-md flex-col gap-1.5">
            <h1 className="text-headline-lg text-on-surface">
              We couldn&apos;t load your closet
            </h1>
            <p role="alert" className="text-body-md text-on-surface-variant">
              {loadError}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="primary" size="md" onClick={() => fetchCloset()}>
              Try again
            </Button>
            <Link
              href="/closet/new"
              className={buttonVariants({ variant: "secondary", size: "md" })}
            >
              <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
              Add clothing item
            </Link>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12">
      {/* Page header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="text-headline-lg text-on-surface">My Closet</h1>
          <p className="text-body-md text-on-surface-variant">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="md"
            aria-pressed={previewEmpty}
            onClick={() => setPreviewEmpty((value) => !value)}
          >
            {previewEmpty ? "Show wardrobe items" : "Preview empty state"}
          </Button>
          <Link
            href="/closet/new"
            className={buttonVariants({ variant: "primary", size: "md" })}
          >
            <Plus className="h-[18px] w-[18px]" aria-hidden="true" />
            Add clothing item
          </Link>
        </div>
      </div>

      {/* Search, filter & sort bar */}
      <section
        aria-label="Search and filter wardrobe"
        className="flex flex-col gap-4 rounded-[12px] border border-outline-variant bg-surface-container-low p-4"
      >
        <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-on-surface-variant"
              aria-hidden="true"
            />
            <label htmlFor="closet-search" className="sr-only">
              Search closet
            </label>
            <Input
              id="closet-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by item name, brand, color, or fabric..."
              className="h-10 pl-10 pr-3.5"
            />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <div>
              <label htmlFor="closet-availability" className="sr-only">
                Availability
              </label>
              <Select
                id="closet-availability"
                wrapperClassName="sm:w-[168px]"
                value={availability}
                onChange={(event) =>
                  setAvailability(event.target.value as AvailabilityFilter)
                }
              >
                {AVAILABILITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="closet-sort" className="sr-only">
                Sort by
              </label>
              <Select
                id="closet-sort"
                wrapperClassName="sm:w-[164px]"
                value={sort}
                onChange={(event) =>
                  setSort(event.target.value as SortOption)
                }
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </div>

        <div
          role="group"
          aria-label="Category filters"
          className="flex flex-wrap items-center gap-2"
        >
          <Chip
            selected={category === "all"}
            onClick={() => setCategory("all")}
          >
            All ({counts.all})
          </Chip>
          {presentCategories.map((itemCategory) => (
            <Chip
              key={itemCategory}
              selected={category === itemCategory}
              onClick={() => setCategory(itemCategory)}
            >
              {CATEGORY_LABELS[itemCategory]} ({counts.byCategory[itemCategory]})
            </Chip>
          ))}
        </div>
      </section>

      {/* Wardrobe grid / empty states */}
      {showEmptyState ? (
        <section
          aria-labelledby="closet-empty-heading"
          className="my-2 flex flex-col items-center gap-4 rounded-[16px] border border-outline-variant bg-surface-container-low px-5 py-12 text-center sm:px-8"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-container text-primary">
            <Shirt className="h-7 w-7" aria-hidden="true" />
          </span>
          <div className="flex max-w-md flex-col gap-1.5">
            <h2
              id="closet-empty-heading"
              className="text-headline-md text-on-surface"
            >
              Your digital closet is empty
            </h2>
            <p className="text-body-md text-on-surface-variant">
              Snap or upload a photo of your favorite shirt, jeans, or shoes.
              AI will prefill the details so you can start getting daily outfit
              ideas.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/closet/new"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
              Add your first item
            </Link>
            {summary.archivedCount > 0 ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setPreviewEmpty(false);
                  setAvailability("archived");
                }}
              >
                View archived ({summary.archivedCount})
              </Button>
            ) : null}
          </div>
        </section>
      ) : showNoResults ? (
        <section
          aria-labelledby="closet-no-results-heading"
          className="my-2 flex flex-col items-center gap-3 rounded-[16px] border border-dashed border-outline-variant bg-surface-container-low px-6 py-12 text-center"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container text-primary">
            <Search className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="flex max-w-sm flex-col gap-1.5">
            <h2
              id="closet-no-results-heading"
              className="text-title-lg text-on-surface"
            >
              No pieces match those filters
            </h2>
            <p className="text-body-md text-on-surface-variant">
              Try a different search, category, or availability—or clear the
              filters to see your whole closet again.
            </p>
          </div>
          <Button variant="secondary" onClick={clearFilters}>
            Clear filters
          </Button>
        </section>
      ) : (
        <section
          aria-label="Clothing items"
          className={cn(
            "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
          )}
        >
          {filtered.map((item) => (
            <ClosetItemCard
              key={item.id}
              item={item}
              onOpen={(itemId) => setSelectedId(itemId)}
            />
          ))}
        </section>
      )}

      <ItemDetailModal
        item={selectedItem}
        measurement={selectedMeasurement}
        onClose={closeModal}
        onArchive={handleArchive}
        onRestore={handleRestore}
        onDeletePermanently={handleDeletePermanently}
      />

      {notice ? (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[12px] border border-outline-variant bg-surface-container-lowest px-4 py-3 text-body-md text-on-surface shadow-[var(--shadow-floating)] lg:bottom-6 lg:left-auto lg:right-6 lg:mx-0"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border border-outline-variant text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
    )}
    </>
  );
}
