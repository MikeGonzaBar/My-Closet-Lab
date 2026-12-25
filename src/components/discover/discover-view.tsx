"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Bookmark, ExternalLink, Sparkles } from "lucide-react";
import { useMockDatabase, useMockStoreHydrated } from "@/data/hooks";
import { updateMockDatabase } from "@/data/mock-store";
import { createId } from "@/lib/id";
import { shouldBypassImageOptimization, cn } from "@/lib/utils";
import { MOCK_USER_ID, type SavedInspiration } from "@/types/domain";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type DiscoverTab = "Outfit Inspiration" | "Shop Similar Items" | "Saved Inspiration";

const TABS: readonly DiscoverTab[] = [
  "Outfit Inspiration",
  "Shop Similar Items",
  "Saved Inspiration",
];

export function DiscoverView() {
  const db = useMockDatabase();
  const hydrated = useMockStoreHydrated();
  const [tab, setTab] = useState<DiscoverTab>("Outfit Inspiration");
  const [url, setUrl] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-64 animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-low" />
      </div>
    );
  }

  const saveLink = () => {
    try {
      const parsed = new URL(url);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
      const entry: SavedInspiration = {
        id: createId("inspiration"),
        userId: MOCK_USER_ID,
        title: parsed.hostname,
        sourceName: parsed.hostname,
        sourceUrl: parsed.toString(),
        imageUrl: "",
        imageAlt: `Saved inspiration from ${parsed.hostname}`,
        notes: "Saved from the Discover URL bookmark.",
        matchedItemIds: [],
        isPreview: false,
        createdAt: new Date().toISOString(),
      };
      updateMockDatabase((current) => ({
        ...current,
        savedInspiration: [entry, ...current.savedInspiration],
      }));
      setUrl("");
      setNotice("Link saved to your inspiration.");
      setTab("Saved Inspiration");
    } catch {
      setNotice("Enter a valid http:// or https:// URL.");
    }
  };

  const preview = db.savedInspiration.filter((entry) => entry.isPreview);
  const saved = db.savedInspiration.filter((entry) => !entry.isPreview);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-9">
      <header className="mb-6">
        <p className="text-label-md text-secondary">External inspiration</p>
        <h1 className="text-headline-lg text-on-surface">Discover</h1>
        <p className="mt-2 max-w-2xl text-body-md text-on-surface-variant">
          Inspiration is separate from your owned closet. Sample previews below
          are clearly labeled and are not verified purchases or garment matches.
        </p>
      </header>

      <section className="mb-6 flex flex-col gap-3 rounded-[16px] border border-outline-variant bg-surface-container-lowest p-4 sm:flex-row sm:items-end">
        <label className="grid flex-1 gap-1.5 text-label-md">
          Permitted inspiration URL
          <Input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com/look"
          />
        </label>
        <Button onClick={saveLink}>
          <Bookmark className="h-4 w-4" />
          Save link
        </Button>
      </section>

      {notice ? (
        <div role="status" className="mb-5 text-body-sm text-on-surface-variant">
          {notice}
        </div>
      ) : null}

      <div role="tablist" className="mb-5 flex flex-wrap gap-2">
        {TABS.map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={tab === option}
            onClick={() => setTab(option)}
            className={cn(
              "cursor-pointer rounded-full border px-3 py-2 text-label-md",
              tab === option
                ? "border-primary bg-primary text-on-primary"
                : "border-outline-variant text-on-surface"
            )}
          >
            {option}
          </button>
        ))}
      </div>

      {tab === "Shop Similar Items" ? (
        <section className="grid gap-5 md:grid-cols-2">
          {preview.map((entry) => (
            <article key={entry.id} className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5">
              <h2 className="font-display text-title-lg">{entry.title}</h2>
              <p className="mt-2 text-body-sm text-on-surface-variant">
                Similar-item browsing is not live. This is a visual-reference
                placeholder, not a verified size or purchase match.
              </p>
              <Link href="/closet" className="mt-4 inline-flex text-label-lg text-primary hover:underline">
                Browse closest owned pieces
              </Link>
            </article>
          ))}
        </section>
      ) : (
        <section className="grid gap-5 md:grid-cols-2">
          {(tab === "Saved Inspiration" ? [...saved, ...preview] : preview).map(
            (entry) => {
              const matched = entry.matchedItemIds.filter((id) =>
                db.wardrobeItems.some((item) => item.id === id)
              ).length;
              return (
                <article
                  key={entry.id}
                  className="overflow-hidden rounded-[16px] border border-outline-variant bg-surface-container-lowest"
                >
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
                    <div className="flex aspect-[16/10] items-center justify-center bg-surface-container text-on-surface-variant">
                      Saved link · no preview image
                    </div>
                  )}
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-label-sm text-secondary">
                          {entry.isPreview ? "Sample preview" : "Saved inspiration"} · {entry.sourceName}
                        </p>
                        <h2 className="mt-1 font-display text-title-lg">
                          {entry.title}
                        </h2>
                      </div>
                      {entry.sourceUrl && (
                        <a
                          href={entry.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${entry.title} source`}
                          className="text-primary"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </div>
                    <p className="mt-3 text-body-sm text-on-surface-variant">
                      {entry.notes}
                    </p>
                    <p className="mt-3 text-label-sm text-on-surface-variant">
                      {matched} owned visual match{matched === 1 ? "" : "es"}
                      {entry.isPreview ? " · visual match, not sizing" : ""}
                    </p>
                    {entry.isPreview && (
                      <Link
                        href="/outfits/request"
                        className="mt-4 inline-flex items-center gap-2 rounded-[8px] border border-primary px-3 py-2 text-label-lg text-primary"
                      >
                        <Sparkles className="h-4 w-4" />
                        Recreate from closet
                      </Link>
                    )}
                  </div>
                </article>
              );
            }
          )}
        </section>
      )}
    </main>
  );
}
