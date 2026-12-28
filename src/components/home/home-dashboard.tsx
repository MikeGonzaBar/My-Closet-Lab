"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeftRight,
  ArrowRight,
  Camera,
  CheckCircle2,
  Plus,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuthProfile } from "@/features/profile/use-auth-profile";
import { getWardrobeSnapshot } from "@/features/home/selectors";
import {
  mapClosetItem,
  type ClosetItemRow,
} from "@/features/closet/live-mappers";
import type { OutfitView } from "@/features/outfits/selectors";
import {
  weatherLayersHint,
  weatherSummary,
} from "@/features/weather/format";
import type {
  WeatherResponse,
  WeatherSnapshot,
} from "@/features/weather/types";
import {
  formatRelativeDay,
  formatWeekdayDate,
  greetingForDate,
} from "@/lib/dates";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";
import type { WardrobeItem } from "@/types/domain";

type DailyResponse = {
  batch?: unknown;
  outfits?: OutfitView[];
  error?: unknown;
} | null;

type ClosetResponse = {
  items?: unknown[];
  error?: unknown;
} | null;

type HistoryResponse = {
  outfits?: OutfitView[];
  error?: unknown;
} | null;

export function wornSummary(view: OutfitView): string {
  const label = view.isSaved
    ? "Saved"
    : view.reaction === "like"
      ? "Liked"
      : view.reaction === "dislike"
        ? "Disliked"
        : "Worn";
  const count = view.pieces.length;
  return `${label} · ${count} ${count === 1 ? "piece" : "pieces"}`;
}

export function HomeDashboard() {
  const { profile } = useAuthProfile();
  const now = new Date();

  const [dailyOutfits, setDailyOutfits] = useState<OutfitView[] | null>(null);
  const [wardrobeItems, setWardrobeItems] = useState<WardrobeItem[]>([]);
  const [recentlyWorn, setRecentlyWorn] = useState<OutfitView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wearing, setWearing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [dailyRes, closetRes, wornRes] = await Promise.all([
          fetch("/api/outfits?today=true", {
            headers: { Accept: "application/json" },
          }),
          fetch("/api/closet?availability=all", {
            headers: { Accept: "application/json" },
          }),
          fetch("/api/outfits?worn=true&limit=2", {
            headers: { Accept: "application/json" },
          }),
        ]);
        const [dailyData, closetData, wornData] = (await Promise.all([
          dailyRes.json().catch(() => null),
          closetRes.json().catch(() => null),
          wornRes.json().catch(() => null),
        ])) as [DailyResponse, ClosetResponse, HistoryResponse];
        if (cancelled) return;

        let firstError: string | null = null;

        if (dailyRes.ok && Array.isArray(dailyData?.outfits)) {
          setDailyOutfits(dailyData.outfits);
        } else {
          setDailyOutfits(null);
          firstError ??=
            typeof dailyData?.error === "string"
              ? dailyData.error
              : "We couldn't prepare today's outfits right now.";
        }

        if (closetRes.ok && Array.isArray(closetData?.items)) {
          setWardrobeItems(
            closetData.items.map((row) =>
              mapClosetItem(row as ClosetItemRow)
            )
          );
        } else {
          setWardrobeItems([]);
          firstError ??=
            typeof closetData?.error === "string"
              ? closetData.error
              : "We couldn't load your wardrobe snapshot right now.";
        }

        if (wornRes.ok && Array.isArray(wornData?.outfits)) {
          setRecentlyWorn(wornData.outfits);
        } else {
          setRecentlyWorn([]);
        }

        setError(firstError);
        setLoading(false);
      } catch {
        if (cancelled) return;
        setError(
          "We couldn't load your dashboard right now. Check your connection and try again."
        );
        setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  // Live weather is best-effort: the dashboard never blocks on it and simply
  // omits the weather line when the location is missing or lookup fails.
  useEffect(() => {
    let cancelled = false;

    async function loadWeather() {
      try {
        const response = await fetch("/api/weather", {
          headers: { Accept: "application/json" },
        });
        const data = (await response
          .json()
          .catch(() => null)) as WeatherResponse | null;
        if (cancelled) return;
        setWeather(response.ok && data?.weather ? data.weather : null);
      } catch {
        if (!cancelled) setWeather(null);
      }
    }

    void loadWeather();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const topPick = dailyOutfits?.[0] ?? null;
  const outfitCount = dailyOutfits?.length ?? 0;
  const snapshot = getWardrobeSnapshot({ wardrobeItems }, now);
  const firstName = profile?.displayName?.split(" ")[0] ?? "Friend";
  const unitPreference = profile?.unitPreference ?? "in";
  const weatherLocation = profile?.location || weather?.resolvedLocation || "";

  const handleWearToday = async () => {
    if (!topPick || wearing) return;
    setWearing(true);
    setError(null);
    try {
      const response = await fetch(`/api/outfits/${topPick.outfit.id}`, {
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
      setRefreshKey((key) => key + 1);
    } catch {
      setError("We couldn't mark that outfit as worn right now.");
    } finally {
      setWearing(false);
    }
  };

  if (loading && dailyOutfits === null) {
    return (
      <div
        aria-busy="true"
        className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-28 pt-6 sm:px-6 lg:gap-10 lg:px-8 lg:py-9 lg:pb-12"
      >
        <div className="flex flex-col gap-2">
          <div className="h-4 w-56 animate-pulse rounded-[4px] bg-surface-container" />
          <div className="h-10 w-72 max-w-full animate-pulse rounded-[8px] bg-surface-container" />
          <div className="h-5 w-full max-w-xl animate-pulse rounded-[4px] bg-surface-container" />
        </div>
        <div className="h-[360px] w-full animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-lowest" />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-28 pt-6 sm:px-6 lg:gap-10 lg:px-8 lg:py-9 lg:pb-12">
      {/* Personalized welcome & quick actions */}
      <section
        aria-labelledby="home-greeting"
        className="flex flex-col justify-between gap-5 md:flex-row md:items-end"
      >
        <div className="flex flex-col gap-1.5">
          <span
            className="text-label-md text-secondary"
            suppressHydrationWarning
          >
            {formatWeekdayDate(now)}
            {weather
              ? ` · ${weatherLocation ? `${weatherLocation} · ` : ""}${weatherSummary(
                  weather,
                  unitPreference
                )}`
              : ""}
          </span>
          <h1
            id="home-greeting"
            className="text-display-lg text-balance text-on-surface"
            suppressHydrationWarning
          >
            {greetingForDate(now)}, {firstName}
          </h1>
          <p className="max-w-prose text-body-lg text-pretty text-on-surface-variant">
            {dailyOutfits
              ? `${outfitCount} fresh ${
                  outfitCount === 1 ? "combination is" : "combinations are"
                } ready from your ${snapshot.readyToWear} available ${
                  snapshot.readyToWear === 1 ? "piece" : "pieces"
                }${weather ? `—${weatherLayersHint(weather)}` : ""}.`
              : "No daily outfits are ready yet. Head to Outfits to generate your first set of recommendations."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/outfits/request"
            className={buttonVariants({ variant: "primary", size: "md" })}
          >
            <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
            Request custom outfit
          </Link>
          <Link
            href="/closet/new"
            className={buttonVariants({ variant: "secondary", size: "md" })}
          >
            <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
            Catalog item
          </Link>
        </div>
      </section>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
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

      {/* Today's featured outfit recommendation */}
      <section
        aria-labelledby="todays-pick-heading"
        className="flex flex-col gap-4"
      >
        <div className="flex items-baseline justify-between gap-4">
          <h2
            id="todays-pick-heading"
            className="text-headline-md text-on-surface"
          >
            Today&apos;s top pick
          </h2>
          <Link
            href="/outfits"
            className="inline-flex shrink-0 items-center gap-1 rounded-[4px] text-label-lg text-primary hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span>See all {outfitCount} outfits</span>
            <ArrowRight className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>
        </div>

        {topPick ? (
          <article className="flex flex-col gap-5 rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5 shadow-[var(--shadow-ambient)] sm:gap-6 sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex max-w-prose flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="olive">{topPick.outfit.score}% match</Badge>
                  <Badge variant="neutral">{topPick.outfit.occasion}</Badge>
                  <Badge variant="neutral">
                    {topPick.outfit.weatherSummary}
                  </Badge>
                </div>
                <h3 className="mt-1 text-headline-md text-on-surface">
                  {topPick.outfit.title}
                </h3>
                <p className="text-body-md text-on-surface-variant">
                  {topPick.outfit.reason}
                </p>
                {!topPick.isFullyAvailable ? (
                  <p className="text-label-sm text-warning">
                    A piece in this look is currently unavailable. Swap it on
                    the Outfits screen to keep it wearable.
                  </p>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {topPick.isWornToday ? (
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
                    onClick={() => void handleWearToday()}
                    disabled={wearing}
                  >
                    <CheckCircle2
                      className="h-[18px] w-[18px]"
                      aria-hidden="true"
                    />
                    Wear today
                  </Button>
                )}
                <Link
                  href={`/outfits?swap=${encodeURIComponent(
                    topPick.pieces[0]?.row.role ?? "top"
                  )}`}
                  className={buttonVariants({
                    variant: "secondary",
                    size: "md",
                  })}
                >
                  <ArrowLeftRight
                    className="h-[18px] w-[18px]"
                    aria-hidden="true"
                  />
                  Swap piece
                </Link>
              </div>
            </div>

            <div
              className={cn(
                "grid grid-cols-2 gap-3 sm:gap-4",
                topPick.pieces.length >= 4 ? "md:grid-cols-4" : "md:grid-cols-3"
              )}
            >
              {topPick.pieces.map((piece) => (
                <Link
                  key={piece.row.id}
                  href={`/closet?item=${piece.item.id}`}
                  className="group flex flex-col gap-2 rounded-[12px] border border-outline-variant bg-surface-container-low p-2 transition-colors duration-[120ms] ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="relative aspect-[3/4] overflow-hidden rounded-[8px] bg-surface-container-lowest">
                    <Image
                      src={piece.item.imageUrl}
                      alt={piece.item.imageAlt}
                      fill
                      unoptimized={shouldBypassImageOptimization(
                        piece.item.imageUrl
                      )}
                      sizes="(min-width: 1024px) 240px, (min-width: 768px) 22vw, 45vw"
                      className="object-cover transition-transform duration-[220ms] ease-[cubic-bezier(0.2,0,0,1)] group-hover:scale-[1.02]"
                    />
                  </div>
                  <div className="flex flex-col px-1 pb-0.5">
                    <span className="text-label-sm text-on-surface-variant">
                      {piece.roleLabel}
                    </span>
                    <span className="text-title-md text-on-surface">
                      {piece.item.name}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </article>
        ) : (
          <div className="flex flex-col items-start gap-4 rounded-[16px] border border-dashed border-outline-variant bg-surface-container-low p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container text-primary">
                <WandSparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="flex flex-col gap-1">
                <h3 className="text-title-lg text-on-surface">
                  No top pick yet
                </h3>
                <p className="max-w-prose text-body-md text-on-surface-variant">
                  Generate today&apos;s daily batch to see your best
                  combination from the pieces that are ready to wear.
                </p>
              </div>
            </div>
            <Link
              href="/outfits"
              className={buttonVariants({ variant: "primary", size: "md" })}
            >
              Open Outfits
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        )}
      </section>

      {/* Wardrobe snapshot & recently worn */}
      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 lg:gap-7">
        <section
          aria-labelledby="insights-heading"
          className="flex flex-col gap-4 lg:col-span-5"
        >
          <h2
            id="insights-heading"
            className="text-headline-md text-on-surface"
          >
            Wardrobe snapshot
          </h2>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-4">
              <span className="text-label-md text-on-surface-variant">
                Ready to wear
              </span>
              <span className="font-display text-[28px] font-semibold leading-tight text-on-surface tabular-nums">
                {snapshot.readyToWear}{" "}
                <span className="font-sans text-body-md font-normal text-on-surface-variant">
                  / {snapshot.totalActive}
                </span>
              </span>
              <span
                className={cn(
                  "text-label-sm",
                  snapshot.laundryCount > 0
                    ? "text-secondary"
                    : "text-on-surface-variant"
                )}
              >
                {snapshot.laundryCount === 0
                  ? "Nothing in laundry"
                  : `${snapshot.laundryCount} in laundry`}
              </span>
            </div>

            <div className="flex flex-col gap-1.5 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-4">
              <span className="text-label-md text-on-surface-variant">
                30-day rotation
              </span>
              <span className="font-display text-[28px] font-semibold leading-tight text-on-surface tabular-nums">
                {snapshot.rotationPercent}%
              </span>
              <span className="text-label-sm text-on-surface-variant">
                {snapshot.unwornThisMonthCount === 0
                  ? "Every piece worn this month"
                  : `${snapshot.unwornThisMonthCount} unworn this month`}
              </span>
            </div>
          </div>

          {snapshot.neglectedItem ? (
            <div className="flex flex-col items-start justify-between gap-3 rounded-[12px] border border-outline-variant bg-surface-container-low p-4 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-col gap-1">
                <span className="text-title-md text-on-surface">
                  Rediscover neglected pieces
                </span>
                <span className="text-body-md text-on-surface-variant">
                  Your {snapshot.neglectedItem.name}{" "}
                  {snapshot.neglectedDays === null
                    ? "hasn't been worn yet."
                    : `hasn't been worn in ${snapshot.neglectedDays} days.`}
                </span>
              </div>
              <Link
                href="/outfits/request"
                className="shrink-0 rounded-[8px] border border-outline-variant bg-surface-container-lowest px-3 py-2 text-label-md text-primary transition-colors duration-[120ms] ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Style it
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-1 rounded-[12px] border border-outline-variant bg-surface-container-low p-4">
              <span className="text-title-md text-on-surface">
                Lovely rotation
              </span>
              <span className="text-body-md text-on-surface-variant">
                Every piece in your closet has been worn in the last three
                weeks.
              </span>
            </div>
          )}
        </section>

        <section
          aria-labelledby="recent-heading"
          className="flex flex-col gap-4 lg:col-span-7"
        >
          <div className="flex items-baseline justify-between gap-4">
            <h2
              id="recent-heading"
              className="text-headline-md text-on-surface"
            >
              Recently worn
            </h2>
            <Link
              href="/history"
              className="rounded-[4px] text-label-lg text-primary hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Full history
            </Link>
          </div>

          {recentlyWorn.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {recentlyWorn.map((view) => (
                <Link
                  key={view.outfit.id}
                  href="/history"
                  className="group flex min-w-0 items-center gap-4 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-4 transition-colors duration-[120ms] ease-out hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <div className="flex shrink-0 -space-x-3">
                    {view.pieces.slice(0, 3).map((piece) => (
                      <span
                        key={piece.row.id}
                        className="relative h-14 w-12 overflow-hidden rounded-[8px] border border-outline-variant bg-surface-container-low"
                      >
                        <Image
                          src={piece.item.imageUrl}
                          alt={piece.item.imageAlt}
                          fill
                          unoptimized={shouldBypassImageOptimization(
                            piece.item.imageUrl
                          )}
                          sizes="48px"
                          className="object-cover"
                        />
                      </span>
                    ))}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-label-sm text-on-surface-variant">
                      {formatRelativeDay(view.outfit.wornAt, now)} ·{" "}
                      {view.outfit.occasion}
                    </span>
                    <span className="text-title-md text-on-surface transition-colors group-hover:text-primary">
                      {view.outfit.title}
                    </span>
                    <span className="truncate text-label-sm text-secondary">
                      {wornSummary(view)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-[12px] border border-dashed border-outline-variant bg-surface-container-low p-5">
              <Plus className="h-5 w-5 text-primary" aria-hidden="true" />
              <p className="text-body-md text-on-surface-variant">
                Nothing worn yet. Mark an outfit as worn from Outfits and it
                will show up here.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
