"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  History,
  Plus,
  RefreshCw,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import {
  mapClosetItem,
  type ClosetItemRow,
} from "@/features/closet/live-mappers";
import type {
  OutfitReaction,
  OutfitView,
} from "@/features/outfits/selectors";
import { ROLE_LABELS, STATUS_META, ROLE_TO_CATEGORIES } from "@/lib/catalog";
import { formatShortDate, parseLocalDateKey } from "@/lib/dates";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";
import {
  OUTFIT_ROLES,
  type OutfitRole,
  type RecommendationBatch,
  type WardrobeItem,
} from "@/types/domain";

function piecesGridClass(count: number): string {
  if (count >= 4) return "md:grid-cols-4";
  if (count === 3) return "md:grid-cols-3";
  if (count === 2) return "md:grid-cols-2";
  return "md:grid-cols-1";
}

function AlternativeRow({
  item,
  onSelect,
  autoFocus,
}: {
  item: WardrobeItem;
  onSelect: (itemId: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <button
      type="button"
      data-autofocus={autoFocus ? "" : undefined}
      onClick={() => onSelect(item.id)}
      className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[8px] border border-outline-variant bg-surface-container-low p-2 text-left transition-colors duration-[120ms] ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <span className="flex min-w-0 items-center gap-3">
        <span className="relative h-14 w-12 shrink-0 overflow-hidden rounded-[6px] bg-surface-container-lowest">
          <Image
            src={item.imageUrl}
            alt={item.imageAlt}
            fill
            unoptimized={shouldBypassImageOptimization(item.imageUrl)}
            sizes="48px"
            className="object-cover"
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-title-md text-on-surface">
            {item.name}
          </span>
          <span className="truncate text-label-sm text-on-surface-variant">
            {item.brand} · {item.size} · {item.color}
          </span>
        </span>
      </span>
      <span className="shrink-0 text-label-md text-primary">Select</span>
    </button>
  );
}

function OutfitsLoadingSkeleton() {
  return (
    <div
      aria-busy="true"
      className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12"
    >
      <div className="flex flex-col gap-2">
        <div className="h-4 w-56 animate-pulse rounded-[4px] bg-surface-container" />
        <div className="h-8 w-80 max-w-full animate-pulse rounded-[8px] bg-surface-container" />
      </div>
      <div className="flex gap-2">
        <div className="h-8 w-56 animate-pulse rounded-full bg-surface-container" />
        <div className="h-8 w-48 animate-pulse rounded-full bg-surface-container" />
      </div>
      <div className="h-[420px] w-full animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-lowest" />
    </div>
  );
}

export function OutfitsView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = new Date();
  const batchParam = searchParams.get("batch");
  const outfitParam = searchParams.get("outfit");
  const queryKey = `${batchParam ?? ""}|${outfitParam ?? ""}`;

  const [outfits, setOutfits] = useState<OutfitView[]>([]);
  const [batch, setBatch] = useState<RecommendationBatch | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [replaceRole, setReplaceRole] = useState<OutfitRole | null>(() => {
    const swapParam = searchParams.get("swap");
    return swapParam && (OUTFIT_ROLES as readonly string[]).includes(swapParam)
      ? (swapParam as OutfitRole)
      : null;
  });
  const [alternatives, setAlternatives] = useState<WardrobeItem[]>([]);
  const [alternativesLoading, setAlternativesLoading] = useState(() =>
    Boolean(searchParams.get("swap"))
  );
  const [alternativesError, setAlternativesError] = useState<string | null>(
    null
  );
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const preserveIndexRef = useRef(false);

  const loading = loadedKey !== queryKey;

  useEffect(() => {
    let cancelled = false;
    const url = batchParam
      ? `/api/outfits?batchId=${encodeURIComponent(batchParam)}`
      : outfitParam
        ? `/api/outfits?outfitId=${encodeURIComponent(outfitParam)}`
        : "/api/outfits?today=true";

    async function load() {
      try {
        const response = await fetch(url, {
          headers: { Accept: "application/json" },
        });
        const data = (await response.json().catch(() => null)) as {
          batch?: RecommendationBatch | null;
          outfits?: OutfitView[];
          error?: unknown;
        } | null;
        if (cancelled) return;
        if (!response.ok || !data || !Array.isArray(data.outfits)) {
          setLoadError(
            typeof data?.error === "string"
              ? data.error
              : "We couldn't load outfits right now."
          );
          setOutfits([]);
          setBatch(null);
          setLoadedKey(queryKey);
          return;
        }
        const nextOutfits = data.outfits;
        setLoadError(null);
        setOutfits(nextOutfits);
        setBatch(data.batch ?? null);
        if (outfitParam) {
          const index = nextOutfits.findIndex(
            (view) => view.outfit.id === outfitParam
          );
          setActiveIndex(index >= 0 ? index : 0);
        } else if (!preserveIndexRef.current) {
          setActiveIndex(0);
        }
        preserveIndexRef.current = false;
        setLoadedKey(queryKey);
      } catch {
        if (cancelled) return;
        setLoadError(
          "We couldn't load outfits right now. Check your connection and try again."
        );
        setOutfits([]);
        setBatch(null);
        setLoadedKey(queryKey);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [batchParam, outfitParam, queryKey, refreshKey]);

  const safeIndex =
    outfits.length === 0 ? 0 : Math.min(activeIndex, outfits.length - 1);
  const activeView: OutfitView | null = outfits[safeIndex] ?? null;
  const isCustomBatch = batch?.source === "custom";
  const batchDate = batch ? parseLocalDateKey(batch.localDate) : now;
  const batchWeather = !isCustomBatch
    ? batch?.constraints?.weatherContext?.trim() || null
    : null;

  const replaceTarget =
    replaceRole && activeView
      ? (activeView.pieces.find((piece) => piece.row.role === replaceRole) ??
        null)
      : null;
  const replaceTargetItemId = replaceTarget?.row.itemId ?? null;

  useEffect(() => {
    if (!replaceRole || !replaceTargetItemId) return;
    let cancelled = false;
    const role = replaceRole;

    async function loadAlternatives() {
      try {
        const response = await fetch("/api/closet?availability=available", {
          headers: { Accept: "application/json" },
        });
        const data = (await response.json().catch(() => null)) as {
          items?: unknown[];
          error?: unknown;
        } | null;
        if (cancelled) return;
        if (!response.ok || !data || !Array.isArray(data.items)) {
          setAlternatives([]);
          setAlternativesError(
            "We couldn't load replacement pieces right now."
          );
          setAlternativesLoading(false);
          return;
        }
        const allowed = ROLE_TO_CATEGORIES[role];
        const mapped = data.items
          .map((row) => mapClosetItem(row as ClosetItemRow))
          .filter(
            (item) =>
              item.id !== replaceTargetItemId &&
              item.status === "available" &&
              allowed.includes(item.category)
          )
          .sort(
            (a, b) =>
              a.wearCount - b.wearCount || a.name.localeCompare(b.name)
          );
        setAlternatives(mapped);
        setAlternativesError(null);
        setAlternativesLoading(false);
      } catch {
        if (cancelled) return;
        setAlternatives([]);
        setAlternativesError(
          "We couldn't load replacement pieces right now."
        );
        setAlternativesLoading(false);
      }
    }

    void loadAlternatives();
    return () => {
      cancelled = true;
    };
  }, [replaceRole, replaceTargetItemId]);

  const refresh = () => setRefreshKey((key) => key + 1);

  const handleRegenerate = async () => {
    if (busyAction) return;
    setBusyAction("regenerate");
    setActionError(null);
    try {
      const response = await fetch("/api/outfits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "daily", regenerate: true }),
      });
      const data = (await response.json().catch(() => null)) as {
        batchId?: unknown;
        error?: unknown;
      } | null;
      if (!response.ok || typeof data?.batchId !== "string") {
        setActionError(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't generate another batch right now."
        );
        return;
      }
      preserveIndexRef.current = false;
      setActiveIndex(0);
      setReplaceRole(null);
      setBatchNotice(
        "Fresh batch generated — a new line-up of combinations is ready."
      );
      router.push(`/outfits?batch=${encodeURIComponent(data.batchId)}`);
    } catch {
      setActionError("We couldn't generate another batch right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const selectTab = (index: number, focusTab = false) => {
    if (outfits.length === 0) return;
    const next = ((index % outfits.length) + outfits.length) % outfits.length;
    setActiveIndex(next);
    setBatchNotice(null);
    if (focusTab) {
      tabRefs.current[next]?.focus();
    }
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    switch (event.key) {
      case "ArrowRight":
        event.preventDefault();
        selectTab(index + 1, true);
        break;
      case "ArrowLeft":
        event.preventDefault();
        selectTab(index - 1, true);
        break;
      case "Home":
        event.preventDefault();
        selectTab(0, true);
        break;
      case "End":
        event.preventDefault();
        selectTab(outfits.length - 1, true);
        break;
      default:
        break;
    }
  };

  const closeReplace = () => {
    setReplaceRole(null);
    setReplaceError(null);
    setAlternativesError(null);
    if (searchParams.get("swap")) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete("swap");
      const query = next.toString();
      router.replace(query ? `/outfits?${query}` : "/outfits", {
        scroll: false,
      });
    }
  };

  const openReplace = (role: OutfitRole) => {
    setReplaceRole(role);
    setAlternatives([]);
    setAlternativesError(null);
    setReplaceError(null);
    setAlternativesLoading(true);
  };

  const patchOutfit = async (
    body: Record<string, unknown>,
    busyKey: string
  ) => {
    if (!activeView) return;
    setBusyAction(busyKey);
    setActionError(null);
    try {
      const response = await fetch(`/api/outfits/${activeView.outfit.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: unknown;
      } | null;
      if (!response.ok) {
        setActionError(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't update this outfit right now."
        );
        return;
      }
      preserveIndexRef.current = true;
      refresh();
    } catch {
      setActionError("We couldn't update this outfit right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleReaction = async (
    reaction: Exclude<OutfitReaction, null>
  ) => {
    if (!activeView || busyAction) return;
    const clearing = activeView.reaction === reaction;
    setBusyAction("reaction");
    setActionError(null);
    try {
      const response = clearing
        ? await fetch(
            `/api/outfits/${activeView.outfit.id}/feedback?type=${reaction}`,
            { method: "DELETE" }
          )
        : await fetch(`/api/outfits/${activeView.outfit.id}/feedback`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type: reaction }),
          });
      const data = (await response.json().catch(() => null)) as {
        error?: unknown;
      } | null;
      if (!response.ok) {
        setActionError(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't save your feedback right now."
        );
        return;
      }
      preserveIndexRef.current = true;
      refresh();
    } catch {
      setActionError("We couldn't save your feedback right now.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectReplacement = async (itemId: string) => {
    if (!activeView || !replaceRole || busyAction) return;
    setBusyAction("replace");
    setReplaceError(null);
    try {
      const response = await fetch(
        `/api/outfits/${activeView.outfit.id}/pieces/${replaceRole}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId }),
        }
      );
      const data = (await response.json().catch(() => null)) as {
        error?: unknown;
      } | null;
      if (!response.ok) {
        setReplaceError(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't swap that piece right now."
        );
        return;
      }
      preserveIndexRef.current = true;
      closeReplace();
      refresh();
    } catch {
      setReplaceError("We couldn't swap that piece right now.");
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) return <OutfitsLoadingSkeleton />;

  const replaceOpen = Boolean(replaceTarget && activeView);
  const roleLabel = replaceTarget
    ? ROLE_LABELS[replaceTarget.row.role].toLowerCase()
    : "piece";
  const replacing = busyAction === "replace";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-7 lg:px-8 lg:py-9 lg:pb-12">
      {/* Page header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span
              className="text-label-md text-secondary"
              suppressHydrationWarning
            >
              {isCustomBatch
                ? `Custom request · ${formatShortDate(batchDate)}`
                : `Daily batch · ${formatShortDate(batchDate)}${
                    batchWeather ? ` · ${batchWeather}` : ""
                  }`}
            </span>
            <span aria-hidden="true" className="text-outline-variant">
              ·
            </span>
            <Link
              href="/history"
              className="inline-flex items-center gap-1 rounded-[4px] text-label-md text-primary hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              History &amp; saved
            </Link>
          </div>
          <h1 className="text-headline-lg text-on-surface">
            {isCustomBatch
              ? "Your custom outfit recommendations"
              : "Today's outfit recommendations"}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isCustomBatch ? (
            <Link
              href="/outfits"
              className={buttonVariants({ variant: "secondary", size: "md" })}
            >
              Today&apos;s outfits
            </Link>
          ) : (
            <Button
              variant="secondary"
              onClick={() => void handleRegenerate()}
              disabled={busyAction !== null}
            >
              <RefreshCw className="h-[18px] w-[18px]" aria-hidden="true" />
              Generate another batch
            </Button>
          )}
          <Link
            href="/outfits/request"
            className={buttonVariants({ variant: "primary", size: "md" })}
          >
            <SlidersHorizontal
              className="h-[18px] w-[18px]"
              aria-hidden="true"
            />
            Custom request
          </Link>
        </div>
      </div>

      {actionError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
        >
          <p>{actionError}</p>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {loadError ? (
        <section
          role="alert"
          className="flex flex-col items-center gap-4 rounded-[16px] border border-error/40 bg-error-container px-6 py-12 text-center text-on-error-container"
        >
          <p className="text-body-md">{loadError}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setLoadError(null);
              refresh();
            }}
          >
            Try again
          </Button>
        </section>
      ) : null}

      {/* Outfit switcher pills */}
      {!loadError && outfits.length > 0 ? (
        <div className="flex flex-col gap-2">
          <div
            role="tablist"
            aria-label="Daily outfit options"
            className="scrollbar-none -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0"
          >
            {outfits.map((view, index) => {
              const selected = index === safeIndex;
              return (
                <button
                  key={view.outfit.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  id={`outfit-tab-${index}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="outfit-stage"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(index)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={cn(
                    "shrink-0 cursor-pointer rounded-full px-4 py-2 text-label-md transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                    selected
                      ? "bg-primary text-on-primary"
                      : "border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container"
                  )}
                >
                  {index + 1}. {view.outfit.title} ({view.outfit.score}%)
                </button>
              );
            })}
          </div>
          {batchNotice ? (
            <p
              role="status"
              aria-live="polite"
              className="text-label-sm text-secondary"
            >
              {batchNotice}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Active outfit composition card */}
      {!loadError && activeView ? (
        <section
          id="outfit-stage"
          role="tabpanel"
          aria-labelledby={`outfit-tab-${safeIndex}`}
          className="flex flex-col gap-6 rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5 shadow-[var(--shadow-ambient)] sm:p-6"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="flex max-w-prose flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="olive">
                  {activeView.outfit.score}% compatibility
                </Badge>
                <Badge variant="neutral">
                  {activeView.outfit.occasion} ·{" "}
                  {activeView.outfit.weatherSummary}
                </Badge>
                {activeView.isSaved ? (
                  <Badge variant="terracotta">
                    <BookmarkCheck className="h-3 w-3" aria-hidden="true" />
                    Saved
                  </Badge>
                ) : null}
              </div>
              <h2 className="mt-1 text-headline-md text-on-surface">
                {activeView.outfit.title}
              </h2>
              <p className="text-body-md text-on-surface-variant">
                {activeView.outfit.reason}
              </p>
              {!activeView.isFullyAvailable ? (
                <p className="text-label-sm text-warning">
                  One or more pieces are currently unavailable in your closet.
                  Replace them below to refresh this look.
                </p>
              ) : null}
            </div>

            {/* Feedback & primary actions */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleReaction("like")}
                disabled={busyAction !== null}
                aria-label={
                  activeView.reaction === "like"
                    ? "Remove like from this outfit"
                    : "Like this outfit"
                }
                aria-pressed={activeView.reaction === "like"}
                className={cn(
                  "flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60",
                  activeView.reaction === "like"
                    ? "border-secondary bg-secondary-container text-on-secondary-container"
                    : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-primary hover:text-primary"
                )}
              >
                <ThumbsUp
                  className={cn(
                    "h-[18px] w-[18px]",
                    activeView.reaction === "like" && "fill-current"
                  )}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={() => void handleReaction("dislike")}
                disabled={busyAction !== null}
                aria-label={
                  activeView.reaction === "dislike"
                    ? "Remove dislike from this outfit"
                    : "Dislike this outfit"
                }
                aria-pressed={activeView.reaction === "dislike"}
                className={cn(
                  "flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60",
                  activeView.reaction === "dislike"
                    ? "border-error bg-error-container text-on-error-container"
                    : "border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:border-error hover:text-error"
                )}
              >
                <ThumbsDown
                  className={cn(
                    "h-[18px] w-[18px]",
                    activeView.reaction === "dislike" && "fill-current"
                  )}
                  aria-hidden="true"
                />
              </button>
              <Button
                variant="secondary"
                aria-pressed={activeView.isSaved}
                disabled={busyAction !== null}
                onClick={() =>
                  void patchOutfit(
                    { isSaved: !activeView.isSaved },
                    "save"
                  )
                }
                className={cn(
                  activeView.isSaved &&
                    "border-tertiary/40 bg-tertiary-container text-on-tertiary-container hover:bg-tertiary-container hover:opacity-95"
                )}
              >
                {activeView.isSaved ? (
                  <BookmarkCheck
                    className="h-[18px] w-[18px]"
                    aria-hidden="true"
                  />
                ) : (
                  <Bookmark
                    className="h-[18px] w-[18px]"
                    aria-hidden="true"
                  />
                )}
                {activeView.isSaved ? "Saved" : "Save"}
              </Button>
              {activeView.isWornToday ? (
                <span
                  role="status"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-success px-4 text-sm font-semibold leading-none text-on-success"
                >
                  <CheckCircle2
                    className="h-[18px] w-[18px]"
                    aria-hidden="true"
                  />
                  Worn today
                </span>
              ) : (
                <Button
                  disabled={busyAction !== null}
                  onClick={() =>
                    void patchOutfit({ markWorn: true }, "wear")
                  }
                >
                  <CheckCircle2
                    className="h-[18px] w-[18px]"
                    aria-hidden="true"
                  />
                  Mark as worn
                </Button>
              )}
            </div>
          </div>

          {/* Individual garment pieces with inline replace action */}
          <div
            className={cn(
              "grid grid-cols-2 gap-4",
              piecesGridClass(activeView.pieces.length)
            )}
          >
            {activeView.pieces.map((piece) => {
              const status = STATUS_META[piece.item.status];
              return (
                <div
                  key={piece.row.id}
                  className="flex flex-col justify-between gap-3 rounded-[12px] border border-outline-variant bg-surface-container-low p-2"
                >
                  <div className="flex flex-col gap-2">
                    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[8px] bg-surface-container-lowest">
                      <Image
                        src={piece.item.imageUrl}
                        alt={piece.item.imageAlt}
                        fill
                        unoptimized={shouldBypassImageOptimization(
                          piece.item.imageUrl
                        )}
                        sizes="(min-width: 1024px) 24vw, 45vw"
                        className={cn(
                          "object-cover",
                          piece.item.status !== "available" && "opacity-65"
                        )}
                      />
                      {piece.item.status !== "available" ? (
                        <Badge
                          variant={status.badge}
                          className="absolute left-2 top-2 shadow-[var(--shadow-ambient)]"
                        >
                          {status.label}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-col px-1">
                      <span className="text-label-sm text-on-surface-variant">
                        {piece.roleLabel}
                      </span>
                      <span className="text-title-md text-on-surface">
                        {piece.item.name}
                      </span>
                      <span className="text-label-sm text-on-surface-variant">
                        {piece.item.brand} · {piece.item.size}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openReplace(piece.row.role)}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-outline-variant bg-surface-container-lowest px-2 py-2 text-label-md text-primary transition-colors duration-[120ms] ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                    Replace {piece.roleLabel.toLowerCase()}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {!loadError && !activeView ? (
        <section
          aria-labelledby="outfits-empty-heading"
          className="flex flex-col items-center gap-4 rounded-[16px] border border-dashed border-outline-variant bg-surface-container-low px-6 py-12 text-center"
        >
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-container text-primary">
            <Sparkles className="h-6 w-6" aria-hidden="true" />
          </span>
          <div className="flex max-w-md flex-col gap-1.5">
            <h2
              id="outfits-empty-heading"
              className="text-headline-md text-on-surface"
            >
              {isCustomBatch
                ? "No matching custom outfits yet"
                : "Today's batch is on its way"}
            </h2>
            <p className="text-body-md text-on-surface-variant">
              {isCustomBatch
                ? "Try removing a few constraints or exclusions, then generate a new request."
                : "We're lining up fresh combinations from the pieces in your closet that are ready to wear."}
            </p>
          </div>
          {isCustomBatch ? (
            <Link
              href="/outfits/request"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              Edit custom request
            </Link>
          ) : (
            <Button
              onClick={() => void handleRegenerate()}
              disabled={busyAction !== null}
            >
              <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
              Generate daily outfits
            </Button>
          )}
        </section>
      ) : null}

      {/* Replace piece picker */}
      <Modal
        open={replaceOpen}
        onClose={closeReplace}
        labelledBy="replace-modal-title"
        className="max-w-lg"
      >
        <div className="flex flex-col gap-4 p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-label-sm text-secondary">Swap piece</span>
              <h2
                id="replace-modal-title"
                className="text-headline-md text-on-surface"
              >
                Replace {roleLabel}
              </h2>
            </div>
            <button
              type="button"
              onClick={closeReplace}
              aria-label="Close replacement picker"
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-outline-variant text-on-surface-variant transition-colors duration-[120ms] ease-out hover:bg-surface-container hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>

          <p className="text-body-md text-on-surface-variant">
            Only available items from your closet that keep the outfit balanced
            are shown below.
          </p>

          {replaceTarget ? (
            <div className="flex items-center gap-3 rounded-[8px] border border-outline-variant bg-surface-container-low p-2">
              <span className="relative h-14 w-12 shrink-0 overflow-hidden rounded-[6px] bg-surface-container-lowest">
                <Image
                  src={replaceTarget.item.imageUrl}
                  alt={replaceTarget.item.imageAlt}
                  fill
                  unoptimized={shouldBypassImageOptimization(
                    replaceTarget.item.imageUrl
                  )}
                  sizes="48px"
                  className="object-cover"
                />
              </span>
              <div className="flex min-w-0 flex-col">
                <span className="text-label-sm text-on-surface-variant">
                  Currently in this slot
                </span>
                <span className="truncate text-title-md text-on-surface">
                  {replaceTarget.item.name}
                </span>
                <span className="truncate text-label-sm text-on-surface-variant">
                  {replaceTarget.item.brand} · {replaceTarget.item.size}
                </span>
              </div>
            </div>
          ) : null}

          {replaceError ? (
            <p
              role="alert"
              className="rounded-[8px] border border-error/40 bg-error-container px-3 py-2 text-body-sm text-on-error-container"
            >
              {replaceError}
            </p>
          ) : null}

          {alternativesError ? (
            <p
              role="alert"
              className="rounded-[8px] border border-error/40 bg-error-container px-3 py-2 text-body-sm text-on-error-container"
            >
              {alternativesError}
            </p>
          ) : alternativesLoading ? (
            <div className="flex flex-col gap-2" aria-busy="true">
              <div className="h-20 animate-pulse rounded-[8px] bg-surface-container-low" />
              <div className="h-20 animate-pulse rounded-[8px] bg-surface-container-low" />
            </div>
          ) : alternatives.length > 0 ? (
            <div className="flex flex-col gap-2">
              {alternatives.map((alternative, index) => (
                <AlternativeRow
                  key={alternative.id}
                  item={alternative}
                  autoFocus={index === 0}
                  onSelect={(itemId) => {
                    if (!replacing) void handleSelectReplacement(itemId);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-[12px] border border-dashed border-outline-variant bg-surface-container-low px-4 py-6 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-container text-primary">
                <Shirt className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="text-title-md text-on-surface">
                No other available {roleLabel} pieces yet
              </h3>
              <p className="max-w-xs text-body-md text-on-surface-variant">
                Add another {roleLabel} to your closet to unlock more swaps for
                this slot.
              </p>
              <Link
                href="/closet/new"
                className={buttonVariants({
                  variant: "secondary",
                  size: "sm",
                  className: "mt-1",
                })}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add a piece
              </Link>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
