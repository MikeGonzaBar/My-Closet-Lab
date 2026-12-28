"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeftRight,
  CheckCircle2,
  History,
  RotateCcw,
} from "lucide-react";
import type { OutfitView } from "@/features/outfits/selectors";
import { formatShortDate } from "@/lib/dates";
import { shouldBypassImageOptimization, cn } from "@/lib/utils";

type HistoryTab = "All" | "Saved" | "Worn";

const TABS: readonly HistoryTab[] = ["All", "Saved", "Worn"];

const TAB_QUERY: Record<HistoryTab, string> = {
  All: "history=true",
  Saved: "saved=true",
  Worn: "worn=true",
};

function outfitDate(outfit: OutfitView): string {
  return formatShortDate(
    new Date(outfit.outfit.wornAt ?? outfit.outfit.createdAt)
  );
}

export function HistoryView() {
  const [outfits, setOutfits] = useState<OutfitView[]>([]);
  const [loadedTab, setLoadedTab] = useState<HistoryTab | null>(null);
  const [tab, setTab] = useState<HistoryTab>("All");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const loading = loadedTab !== tab;

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch(`/api/outfits?${TAB_QUERY[tab]}`, {
          headers: { Accept: "application/json" },
        });
        const data = (await response.json().catch(() => null)) as {
          outfits?: OutfitView[];
          error?: unknown;
        } | null;
        if (cancelled) return;
        if (!response.ok || !data || !Array.isArray(data.outfits)) {
          setOutfits([]);
          setError(
            typeof data?.error === "string"
              ? data.error
              : "We couldn't load your outfit history right now."
          );
          setLoadedTab(tab);
          return;
        }
        setOutfits(data.outfits);
        setError(null);
        setLoadedTab(tab);
      } catch {
        if (cancelled) return;
        setOutfits([]);
        setError(
          "We couldn't load your outfit history right now. Check your connection and try again."
        );
        setLoadedTab(tab);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [tab, refreshKey]);

  const selectTab = (option: HistoryTab) => {
    setTab(option);
    setNotice(null);
    setError(null);
  };

  const wearAgain = async (outfitId: string) => {
    setBusyId(outfitId);
    setNotice(null);
    setError(null);
    try {
      const response = await fetch(`/api/outfits/${outfitId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markWorn: true }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: unknown;
        } | null;
        setError(
          typeof data?.error === "string"
            ? data.error
            : "We couldn't mark that outfit as worn right now."
        );
        return;
      }
      setNotice("Outfit marked worn for today.");
      setRefreshKey((key) => key + 1);
    } catch {
      setError("We couldn't mark that outfit as worn right now.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-9">
      <header className="mb-6 flex flex-col gap-2">
        <p className="text-label-md text-secondary">Your outfit archive</p>
        <h1 className="text-headline-lg text-on-surface">
          History &amp; saved
        </h1>
      </header>

      {notice ? (
        <div
          role="status"
          className="mb-5 flex items-center gap-2 rounded-[8px] border border-success/30 bg-success/10 px-3.5 py-3 text-body-sm text-success"
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          {notice}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setRefreshKey((key) => key + 1)}
            className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            Try again
          </button>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Outfit history filters"
        className="mb-6 flex w-full gap-1 rounded-[12px] border border-outline-variant bg-surface-container-low p-1 sm:w-fit"
      >
        {TABS.map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={tab === option}
            onClick={() => selectTab(option)}
            className={cn(
              "cursor-pointer rounded-[8px] px-4 py-2 text-label-lg transition-colors",
              tab === option
                ? "bg-primary text-on-primary"
                : "text-on-surface-variant hover:bg-surface-container"
            )}
          >
            {option}
          </button>
        ))}
      </div>

      {loading ? (
        <div
          aria-busy="true"
          className="grid gap-5 md:grid-cols-2"
        >
          {[0, 1].map((index) => (
            <div
              key={index}
              className="h-80 animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-low"
            />
          ))}
        </div>
      ) : outfits.length > 0 ? (
        <div className="grid gap-5 md:grid-cols-2">
          {outfits.map((outfit) => {
            const firstRole = outfit.pieces[0]?.row.role;
            const revisitHref = firstRole
              ? `/outfits?outfit=${encodeURIComponent(outfit.outfit.id)}&swap=${firstRole}`
              : `/outfits?outfit=${encodeURIComponent(outfit.outfit.id)}`;
            const busy = busyId === outfit.outfit.id;

            return (
              <article
                key={outfit.outfit.id}
                className="overflow-hidden rounded-[16px] border border-outline-variant bg-surface-container-lowest"
              >
                <div
                  className={cn(
                    "grid gap-1 bg-surface-container p-2",
                    outfit.pieces.length >= 3
                      ? "grid-cols-2 sm:grid-cols-4"
                      : "grid-cols-2"
                  )}
                >
                  {outfit.pieces.map((piece) => (
                    <div
                      key={piece.row.id}
                      className="relative aspect-[4/5] overflow-hidden rounded-[8px] bg-surface-container-lowest"
                    >
                      <Image
                        src={piece.item.imageUrl}
                        alt={piece.item.imageAlt}
                        fill
                        unoptimized={shouldBypassImageOptimization(
                          piece.item.imageUrl
                        )}
                        sizes="(max-width: 768px) 50vw, 25vw"
                        className="object-cover"
                      />
                    </div>
                  ))}
                </div>

                <div className="p-5">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-label-sm text-secondary">
                        {outfitDate(outfit)} · {outfit.outfit.occasion}
                      </p>
                      <h2 className="mt-1 font-display text-title-lg text-on-surface">
                        {outfit.outfit.title}
                      </h2>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1.5">
                      {outfit.isSaved ? (
                        <span className="rounded-full bg-tertiary-container px-2.5 py-1 text-label-sm text-on-tertiary-container">
                          Saved
                        </span>
                      ) : null}
                      {outfit.outfit.wornAt ? (
                        <span className="rounded-full bg-secondary-container px-2.5 py-1 text-label-sm text-on-secondary-container">
                          Worn
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <Link
                      href={revisitHref}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[8px] border border-outline-variant px-3 text-label-lg text-primary hover:border-primary"
                    >
                      <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                      Revisit &amp; swap pieces
                    </Link>
                    <button
                      type="button"
                      disabled={busy || outfit.isWornToday}
                      onClick={() => void wearAgain(outfit.outfit.id)}
                      className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-[8px] bg-primary px-3 text-label-lg text-on-primary transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {outfit.isWornToday ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      )}
                      {outfit.isWornToday ? "Worn today" : "Wear again"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <section className="flex flex-col items-center rounded-[16px] border border-dashed border-outline-variant bg-surface-container-low px-6 py-14 text-center">
          <History className="mb-3 h-7 w-7 text-primary" aria-hidden="true" />
          <h2 className="font-display text-title-lg text-on-surface">
            No {tab.toLowerCase()} outfits
          </h2>
          <p className="mt-1 text-body-md text-on-surface-variant">
            Save or wear an outfit and it will appear here.
          </p>
        </section>
      )}
    </main>
  );
}
