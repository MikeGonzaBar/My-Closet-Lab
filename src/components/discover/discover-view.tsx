"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Bookmark,
  ExternalLink,
  RefreshCw,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatShortDate } from "@/lib/dates";
import { isAllowedHttpUrl } from "@/features/inspiration/url";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";
import type { SavedInspiration } from "@/types/domain";

type DiscoverTab = "Outfit Inspiration" | "Shop Similar Items" | "Saved Inspiration";

const TABS: readonly DiscoverTab[] = [
  "Outfit Inspiration",
  "Shop Similar Items",
  "Saved Inspiration",
];

/**
 * Static, clearly-labelled sample editorial cards. These are visual
 * references only and are never written to `saved_inspiration`.
 */
const PREVIEW_INSPIRATION: readonly SavedInspiration[] = [
  {
    id: "preview-oatmeal-denim",
    userId: "",
    title: "Oatmeal Knit & Straight Denim",
    sourceName: "Editorial sample preview",
    sourceUrl: "https://example.com/editorial/oatmeal-denim",
    imageUrl: "/images/mock/editorial-oatmeal-denim.webp",
    imageAlt:
      "Woman wearing an oatmeal knit sweater, straight blue jeans, and tan suede boots",
    notes:
      "Relaxed oatmeal knit tucked into straight indigo denim—easy to recreate from your closet.",
    matchedItemIds: [],
    isPreview: true,
    createdAt: "",
  },
  {
    id: "preview-olive-charcoal",
    userId: "",
    title: "Olive Overshirt & Charcoal Trousers",
    sourceName: "Editorial sample preview",
    sourceUrl: "https://example.com/editorial/olive-charcoal",
    imageUrl: "/images/mock/editorial-olive-charcoal.webp",
    imageAlt:
      "Man wearing an olive overshirt over a white tee with charcoal pleated trousers",
    notes:
      "Utility layering over dark pleats—a trucker jacket and charcoal trousers carry the same silhouette.",
    matchedItemIds: [],
    isPreview: true,
    createdAt: "",
  },
  {
    id: "preview-cable-knit",
    userId: "",
    title: "Cream Cable-Knit Sweater",
    sourceName: "Editorial sample preview",
    sourceUrl: "https://example.com/editorial/cable-knit",
    imageUrl: "/images/mock/editorial-cable-knit.webp",
    imageAlt: "Folded cream cable-knit sweater with sleeves crossed on linen",
    notes:
      "Texture is the hero here. An oatmeal waffle henley is a close owned match.",
    matchedItemIds: [],
    isPreview: true,
    createdAt: "",
  },
  {
    id: "preview-cognac-loafers",
    userId: "",
    title: "Cognac Leather Loafers",
    sourceName: "Editorial sample preview",
    sourceUrl: "https://example.com/editorial/cognac-loafers",
    imageUrl: "/images/mock/editorial-cognac-loafers.webp",
    imageAlt: "Pair of cognac leather penny loafers on soft cream fabric",
    notes:
      "A warm classic loafer—visual match only. Tan suede chukkas are the nearest footwear silhouette.",
    matchedItemIds: [],
    isPreview: true,
    createdAt: "",
  },
];

type InspirationListResponse = {
  items?: unknown;
  error?: unknown;
};

type InspirationCreateResponse = {
  item?: SavedInspiration;
  error?: unknown;
};

function InspirationCard({
  entry,
  onRemove,
  removing = false,
}: {
  entry: SavedInspiration;
  onRemove?: (id: string) => void;
  removing?: boolean;
}) {
  const matchCount = entry.matchedItemIds.length;

  return (
    <article className="flex flex-col overflow-hidden rounded-[16px] border border-outline-variant bg-surface-container-lowest">
      {entry.imageUrl ? (
        <div className="relative aspect-[16/10] bg-surface-container">
          <Image
            src={entry.imageUrl}
            alt={entry.imageAlt}
            fill
            unoptimized={shouldBypassImageOptimization(entry.imageUrl)}
            sizes="(max-width: 768px) 100vw, 50vw"
            className="object-cover"
          />
        </div>
      ) : (
        <div className="flex aspect-[16/10] items-center justify-center bg-surface-container px-4 text-center text-body-sm text-on-surface-variant">
          Saved link · no preview image
        </div>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-label-sm text-secondary">
              {entry.isPreview ? "Sample preview" : "Saved inspiration"} ·{" "}
              {entry.sourceName}
            </p>
            <h2 className="mt-1 break-words font-display text-title-lg text-on-surface">
              {entry.title}
            </h2>
          </div>
          {entry.sourceUrl ? (
            <a
              href={entry.sourceUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open ${entry.title} source`}
              className="shrink-0 rounded-[4px] text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          ) : null}
        </div>
        {entry.notes ? (
          <p className="mt-3 text-body-sm text-on-surface-variant">
            {entry.notes}
          </p>
        ) : null}
        <p className="mt-3 text-label-sm text-on-surface-variant">
          {entry.isPreview
            ? "Visual reference only, not a purchase or sizing match"
            : `${
                matchCount > 0
                  ? `${matchCount} owned visual ${
                      matchCount === 1 ? "match" : "matches"
                    }`
                  : "Not linked to owned pieces yet"
              } · Saved ${formatShortDate(entry.createdAt)}`}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {entry.isPreview ? (
            <Link
              href="/outfits/request"
              className="inline-flex items-center gap-2 rounded-[8px] border border-primary px-3 py-2 text-label-lg text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Recreate from closet
            </Link>
          ) : onRemove ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onRemove(entry.id)}
              disabled={removing}
              aria-label={`Remove ${entry.title}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {removing ? "Removing..." : "Remove"}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

export function DiscoverView() {
  const [tab, setTab] = useState<DiscoverTab>("Outfit Inspiration");
  const [saved, setSaved] = useState<SavedInspiration[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch("/api/inspiration", {
          headers: { Accept: "application/json" },
        });
        const data = (await response
          .json()
          .catch(() => null)) as InspirationListResponse | null;
        if (cancelled) return;

        if (response.ok && Array.isArray(data?.items)) {
          setSaved(data.items as SavedInspiration[]);
          setLoadError(null);
        } else {
          setLoadError(
            typeof data?.error === "string"
              ? data.error
              : "We couldn't load your saved inspiration right now."
          );
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            "We couldn't load your saved inspiration right now. Check your connection and try again."
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const retryLoad = () => {
    setLoading(true);
    setLoadError(null);
    setRefreshKey((key) => key + 1);
  };

  const saveLink = async () => {
    if (saving) return;
    const trimmedUrl = url.trim();
    if (!isAllowedHttpUrl(trimmedUrl)) {
      setNotice("Enter a valid http:// or https:// URL.");
      return;
    }

    setSaving(true);
    setNotice(null);
    try {
      const trimmedNotes = notes.trim();
      const response = await fetch("/api/inspiration", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sourceUrl: trimmedUrl,
          ...(trimmedNotes ? { notes: trimmedNotes } : {}),
        }),
      });
      const data = (await response
        .json()
        .catch(() => null)) as InspirationCreateResponse | null;
      if (!response.ok || !data?.item) {
        setNotice(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't save that link right now."
        );
        return;
      }
      setSaved((current) => [data.item as SavedInspiration, ...current]);
      setLoadError(null);
      setUrl("");
      setNotes("");
      setNotice("Link saved to your inspiration.");
      setTab("Saved Inspiration");
    } catch {
      setNotice(
        "We couldn't save that link right now. Check your connection and try again."
      );
    } finally {
      setSaving(false);
    }
  };

  const removeSaved = async (id: string) => {
    if (deletingId) return;
    setDeletingId(id);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/inspiration/${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      const data = (await response.json().catch(() => null)) as {
        error?: unknown;
      } | null;
      if (!response.ok) {
        setNotice(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't remove that inspiration right now."
        );
        return;
      }
      setSaved((current) => current.filter((entry) => entry.id !== id));
      setNotice("Saved inspiration removed.");
    } catch {
      setNotice(
        "We couldn't remove that inspiration right now. Check your connection and try again."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let delta = 0;
    if (event.key === "ArrowRight") delta = 1;
    if (event.key === "ArrowLeft") delta = -1;
    if (delta === 0) return;
    event.preventDefault();
    const nextIndex = (index + delta + TABS.length) % TABS.length;
    setTab(TABS[nextIndex]);
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-9">
      <header className="mb-6">
        <p className="text-label-md text-secondary">External inspiration</p>
        <h1 className="text-headline-lg text-on-surface">Discover</h1>
        <p className="mt-2 max-w-2xl text-body-md text-on-surface-variant">
          Save links to looks you want to revisit. Saved links stay separate
          from your owned closet, and sample previews below are clearly labeled
          visual references, not verified purchases or garment matches.
        </p>
      </header>

      <section
        aria-label="Save inspiration link"
        className="mb-6 rounded-[16px] border border-outline-variant bg-surface-container-lowest p-4 sm:p-5"
      >
        <form
          className="flex flex-col gap-3 lg:flex-row lg:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            void saveLink();
          }}
        >
          <label className="grid flex-[2] gap-1.5 text-label-md">
            Permitted inspiration URL
            <Input
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com/look"
              maxLength={2048}
            />
          </label>
          <label className="grid flex-1 gap-1.5 text-label-md">
            Note (optional)
            <Input
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="What caught your eye?"
              maxLength={1000}
            />
          </label>
          <Button type="submit" disabled={saving} className="lg:shrink-0">
            <Bookmark className="h-4 w-4" aria-hidden="true" />
            {saving ? "Saving..." : "Save link"}
          </Button>
        </form>
      </section>

      {notice ? (
        <div role="status" className="mb-5 text-body-sm text-on-surface-variant">
          {notice}
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Discover sections"
        className="mb-5 flex flex-wrap gap-2"
      >
        {TABS.map((option, index) => (
          <button
            key={option}
            type="button"
            role="tab"
            id={`discover-tab-${index}`}
            aria-selected={tab === option}
            aria-controls="discover-tabpanel"
            tabIndex={tab === option ? 0 : -1}
            onClick={() => setTab(option)}
            onKeyDown={(event) => handleTabKeyDown(event, index)}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-2 text-label-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
              tab === option
                ? "border-primary bg-primary text-on-primary"
                : "border-outline-variant text-on-surface"
            )}
          >
            {option}
          </button>
        ))}
      </div>

      <div
        id="discover-tabpanel"
        role="tabpanel"
        aria-labelledby={`discover-tab-${TABS.indexOf(tab)}`}
      >
        {tab === "Shop Similar Items" ? (
          <section className="grid gap-5 md:grid-cols-2">
            {PREVIEW_INSPIRATION.map((entry) => (
              <article
                key={entry.id}
                className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5"
              >
                <p className="text-label-sm text-secondary">
                  Sample preview · {entry.sourceName}
                </p>
                <h2 className="mt-1 font-display text-title-lg text-on-surface">
                  {entry.title}
                </h2>
                <p className="mt-2 text-body-sm text-on-surface-variant">
                  Similar-item browsing is not live. This is a visual-reference
                  placeholder, not a verified size or purchase match.
                </p>
                <Link
                  href="/closet"
                  className="mt-4 inline-flex rounded-[4px] text-label-lg text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  Browse closest owned pieces
                </Link>
              </article>
            ))}
          </section>
        ) : tab === "Saved Inspiration" ? (
          <div className="flex flex-col gap-8">
            {loading ? (
              <div
                aria-busy="true"
                className="grid gap-5 md:grid-cols-2"
              >
                {[0, 1].map((index) => (
                  <div
                    key={index}
                    className="h-72 animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-lowest"
                  />
                ))}
              </div>
            ) : loadError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
              >
                <p>{loadError}</p>
                <Button variant="secondary" size="sm" onClick={retryLoad}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Try again
                </Button>
              </div>
            ) : saved.length === 0 ? (
              <div className="rounded-[16px] border border-dashed border-outline-variant bg-surface-container-low p-6">
                <h2 className="font-display text-title-lg text-on-surface">
                  No saved inspiration yet
                </h2>
                <p className="mt-2 max-w-prose text-body-md text-on-surface-variant">
                  Paste a link above to keep it here for later. Only the link
                  and any note you add are saved—nothing is scraped from the
                  page.
                </p>
              </div>
            ) : (
              <section aria-labelledby="saved-inspiration-heading">
                <h2
                  id="saved-inspiration-heading"
                  className="mb-4 text-headline-md text-on-surface"
                >
                  Your saved links
                </h2>
                <div className="grid gap-5 md:grid-cols-2">
                  {saved.map((entry) => (
                    <InspirationCard
                      key={entry.id}
                      entry={entry}
                      onRemove={(id) => void removeSaved(id)}
                      removing={deletingId === entry.id}
                    />
                  ))}
                </div>
              </section>
            )}

            <section aria-labelledby="sample-previews-heading">
              <h2
                id="sample-previews-heading"
                className="mb-4 text-headline-md text-on-surface"
              >
                Sample previews
              </h2>
              <div className="grid gap-5 md:grid-cols-2">
                {PREVIEW_INSPIRATION.map((entry) => (
                  <InspirationCard key={entry.id} entry={entry} />
                ))}
              </div>
            </section>
          </div>
        ) : (
          <section className="grid gap-5 md:grid-cols-2">
            {PREVIEW_INSPIRATION.map((entry) => (
              <InspirationCard key={entry.id} entry={entry} />
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
