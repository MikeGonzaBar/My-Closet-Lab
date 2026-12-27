"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useMockDatabase, useMockStoreHydrated } from "@/data/hooks";
import { outfitsRepository } from "@/features/outfits/repository";
import {
  DEFAULT_REQUEST_PROMPT,
  DRESS_CODE_OPTIONS,
  extractedToConstraints,
  getPreferenceChips,
  OCCASION_OPTIONS,
  parseOutfitRequest,
  QUICK_PROMPTS,
  removePreferenceChip,
  WEATHER_CONTEXT_OPTIONS,
  type ExtractedRequest,
  type PreferenceChip,
} from "@/features/outfits/request-constraints";
import type { StylingRequestInterpretation } from "@/lib/ai/types";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function CustomRequestView() {
  const db = useMockDatabase();
  const hydrated = useMockStoreHydrated();
  const router = useRouter();
  const [prompt, setPrompt] = useState(DEFAULT_REQUEST_PROMPT);
  const [extracted, setExtracted] = useState<ExtractedRequest>(() =>
    parseOutfitRequest(DEFAULT_REQUEST_PROMPT, db.wardrobeItems)
  );
  const [aiError, setAiError] = useState<{ message: string; retryable: boolean } | null>(
    null
  );
  const interpretJobRef = useRef(0);
  const interpretDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const interpretPrompt = (nextPrompt: string) => {
    setPrompt(nextPrompt);
    setExtracted(parseOutfitRequest(nextPrompt, db.wardrobeItems));
    void interpretWithAI(nextPrompt);
  };

  const removeChip = (chip: PreferenceChip) => {
    setExtracted((current) => removePreferenceChip(current, chip));
  };

  const generate = () => {
    if (!prompt.trim()) return;
    const batchId = outfitsRepository.generateCustomBatch(
      prompt.trim(),
      extractedToConstraints(extracted)
    );
    if (batchId) router.push(`/outfits?batch=${encodeURIComponent(batchId)}`);
  };

  useEffect(() => {
    return () => {
      if (interpretDebounceRef.current !== null) {
        clearTimeout(interpretDebounceRef.current);
      }
    };
  }, []);

  const interpretWithAI = (nextPrompt: string) => {
    if (interpretDebounceRef.current !== null) {
      clearTimeout(interpretDebounceRef.current);
    }
    interpretDebounceRef.current = setTimeout(() => {
      interpretDebounceRef.current = null;
      void requestInterpretation(nextPrompt);
    }, 300);
  };

  async function requestInterpretation(nextPrompt: string) {
    const jobId = ++interpretJobRef.current;
    setAiError(null);
    try {
      const response = await fetch("/api/outfits/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: nextPrompt,
          itemIds: db.wardrobeItems.map((item) => item.id),
        }),
      });
      if (jobId !== interpretJobRef.current) return;
      if (response.status === 401) {
        // No session (UI-first mode): keep the deterministic local extraction.
        return;
      }
      const data = (await response.json().catch(() => null)) as
        | {
            request?: unknown;
            error?: string;
            aiFailure?: { state?: string; retryable?: boolean };
            provider?: string;
          }
        | null;
      if (!response.ok || !data?.request) {
        setAiError({
          message:
            typeof data?.error === "string"
              ? data.error
              : "The AI provider is unavailable right now.",
          retryable: Boolean(data?.aiFailure?.retryable),
        });
        return;
      }
      setExtracted((current) =>
        mergeAiRequest(
          current,
          data.request as StylingRequestInterpretation
        )
      );
    } catch (error) {
      if (jobId !== interpretJobRef.current) return;
      setAiError({
        message:
          error instanceof Error
            ? error.message
            : "The AI provider is unavailable right now.",
        retryable: false,
      });
    }
  }

  function mergeAiRequest(
    current: ExtractedRequest,
    ai: StylingRequestInterpretation
  ): ExtractedRequest {
    return {
      ...current,
      occasion: ai.occasion?.trim() ? ai.occasion : current.occasion,
      dressCode: ai.dressCode?.trim() ? ai.dressCode : current.dressCode,
      weatherContext: ai.weatherContext?.trim()
        ? ai.weatherContext
        : current.weatherContext,
      styles: ai.styles.length > 0 ? ai.styles : current.styles,
      colors: ai.colors.length > 0 ? ai.colors : current.colors,
      excludeTerms:
        ai.excludeTerms.length > 0 ? ai.excludeTerms : current.excludeTerms,
      featureItemIds:
        ai.featureItemIds.length > 0
          ? ai.featureItemIds
          : current.featureItemIds,
    };
  }

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="h-48 animate-pulse rounded-[16px] border border-outline-variant bg-surface-container-low" />
      </div>
    );
  }

  const chips = getPreferenceChips(extracted, db.wardrobeItems);

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <Link
          href="/outfits"
          className="inline-flex items-center gap-2 text-label-lg text-on-surface-variant transition-colors hover:text-primary"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Outfits
        </Link>
        <Button type="button" onClick={generate} disabled={!prompt.trim()}>
          <Sparkles className="h-4 w-4" />
          Generate outfits
        </Button>
      </div>

      <header className="mb-7">
        <p className="mb-2 text-label-sm uppercase tracking-[0.18em] text-secondary">
          Custom request
        </p>
        <h1 className="font-display text-headline-lg text-on-surface">
          Request an outfit
        </h1>
        <p className="mt-2 max-w-2xl text-body-md text-on-surface-variant">
          Describe the occasion. The lab will interpret your prompt and build
          looks only from pieces ready to wear.
        </p>
      </header>

      {aiError ? (
        <div
          role="alert"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
        >
          <p>{aiError.message}</p>
          {aiError.retryable ? (
            <button
              type="button"
              onClick={() => requestInterpretation(prompt)}
              className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.85fr)]">
        <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-primary" />
            <h2 className="font-display text-title-lg text-on-surface">
              Your occasion
            </h2>
          </div>
          <label htmlFor="occasion-prompt" className="text-label-md text-on-surface">
            Natural-language prompt
          </label>
          <Textarea
            id="occasion-prompt"
            value={prompt}
            onChange={(event) => interpretPrompt(event.target.value)}
            className="mt-2 min-h-36"
            placeholder="Describe the occasion, style, weather, and pieces you do or don't want..."
          />

          <div className="mt-4">
            <p className="mb-2 text-label-sm text-on-surface-variant">Quick try</p>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((quickPrompt) => (
                <button
                  key={quickPrompt.label}
                  type="button"
                  onClick={() => interpretPrompt(quickPrompt.prompt)}
                  className="cursor-pointer rounded-full border border-outline-variant bg-surface-container-low px-3 py-2 text-label-sm text-on-surface transition-colors hover:border-primary"
                >
                  {quickPrompt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="rounded-[16px] border border-outline-variant bg-surface-container-lowest p-5 sm:p-6">
          <h2 className="mb-4 font-display text-title-lg text-on-surface">
            Refined constraints
          </h2>
          <div className="grid gap-4">
            <label className="grid gap-1.5 text-label-md text-on-surface">
              Occasion
              <Select
                value={extracted.occasion}
                onChange={(event) =>
                  setExtracted((current) => ({
                    ...current,
                    occasion: event.target.value,
                  }))
                }
              >
                {OCCASION_OPTIONS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1.5 text-label-md text-on-surface">
              Dress code
              <Select
                value={extracted.dressCode}
                onChange={(event) =>
                  setExtracted((current) => ({
                    ...current,
                    dressCode: event.target.value,
                  }))
                }
              >
                {DRESS_CODE_OPTIONS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </Select>
            </label>
            <label className="grid gap-1.5 text-label-md text-on-surface">
              Weather context
              <Select
                value={extracted.weatherContext}
                onChange={(event) =>
                  setExtracted((current) => ({
                    ...current,
                    weatherContext: event.target.value,
                  }))
                }
              >
                {WEATHER_CONTEXT_OPTIONS.map((option) => (
                  <option key={option}>{option}</option>
                ))}
              </Select>
            </label>
          </div>

          <div className="mt-5">
            <p className="mb-2 text-label-sm text-on-surface-variant">
              Detected preferences
            </p>
            {chips.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {chips.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => removeChip(chip)}
                    aria-label={`Remove ${chip.label}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-secondary-container px-3 py-1.5 text-label-sm text-on-secondary-container"
                  >
                    {chip.label}
                    <X className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-body-sm text-on-surface-variant">
                No preferences detected yet.
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
