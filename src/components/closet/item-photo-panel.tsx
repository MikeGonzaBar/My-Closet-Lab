"use client";

import { memo, type ChangeEvent, type RefObject } from "react";
import Image from "next/image";
import {
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AiState } from "@/components/closet/item-form-types";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-label-sm text-error">
      {message}
    </p>
  );
}

interface ItemPhotoPanelProps {
  photoUrl: string;
  tagPhotoUrl: string;
  photoError?: string;
  tagPhotoError?: string;
  isProcessingPhoto: boolean;
  isProcessingTagPhoto: boolean;
  isScanning: boolean;
  isBusy: boolean;
  aiState: AiState;
  aiTitle: string;
  aiDescription: string;
  aiError: { message: string; retryable: boolean } | null;
  wearCount: number | null;
  fileInputRef: RefObject<HTMLInputElement | null>;
  tagFileInputRef: RefObject<HTMLInputElement | null>;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onTagFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onRescan: () => void;
  onUseSamplePhoto: () => void;
  onRemoveTagPhoto: () => void;
  onRetryAi: () => void;
}

export const ItemPhotoPanel = memo(function ItemPhotoPanel({
  photoUrl,
  tagPhotoUrl,
  photoError,
  tagPhotoError,
  isProcessingPhoto,
  isProcessingTagPhoto,
  isScanning,
  isBusy,
  aiState,
  aiTitle,
  aiDescription,
  aiError,
  wearCount,
  fileInputRef,
  tagFileInputRef,
  onFileChange,
  onTagFileChange,
  onRescan,
  onUseSamplePhoto,
  onRemoveTagPhoto,
  onRetryAi,
}: ItemPhotoPanelProps) {
  return (
    <section
      aria-label="Garment photography"
      className="flex flex-col gap-4 lg:col-span-5"
    >
      <div className="overflow-hidden rounded-[12px] border border-outline-variant bg-surface-container-lowest shadow-[var(--shadow-ambient)]">
        {photoUrl ? (
          <div className="relative aspect-[4/3] w-full bg-surface-container-low lg:aspect-[3/4]">
            <Image
              src={photoUrl}
              alt="Garment photo preview"
              fill
              unoptimized={shouldBypassImageOptimization(photoUrl)}
              sizes="(min-width: 1024px) 420px, (min-width: 640px) 70vw, 100vw"
              className="object-cover"
            />
            <span className="absolute left-3 top-3 rounded-full border border-outline-variant bg-surface-container-lowest/95 px-2.5 py-1 text-label-sm text-on-surface">
              Primary photo
            </span>
            {isProcessingPhoto ? (
              <div className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-surface-container-lowest/95 px-3 py-2 text-label-sm text-on-surface-variant">
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  aria-hidden="true"
                />
                Checking photo...
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 bg-surface-container-low p-6 text-center lg:aspect-[3/4]">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-container text-primary">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="flex max-w-xs flex-col gap-1">
              <p className="text-title-md text-on-surface">No photo yet</p>
              <p className="text-body-md text-on-surface-variant">
                Upload or snap a clear flat-lay or hanger photo. It stays
                private to your account.
              </p>
            </div>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={onFileChange}
      />

      <FieldError id="item-photo-error" message={photoError} />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          id="item-photo-upload"
          variant="secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={isProcessingPhoto}
          aria-describedby={photoError ? "item-photo-error" : undefined}
          aria-invalid={Boolean(photoError)}
        >
          <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
          {photoUrl ? "Replace photo" : "Upload or snap photo"}
        </Button>
        <Button
          variant="olive"
          onClick={onRescan}
          disabled={!photoUrl || isBusy}
          aria-busy={isScanning}
        >
          {isScanning ? (
            <Loader2
              className="h-[18px] w-[18px] animate-spin"
              aria-hidden="true"
            />
          ) : (
            <RefreshCw className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
          {isScanning ? "Analyzing..." : "Re-scan with AI"}
        </Button>
      </div>

      <p className="text-label-sm text-on-surface-variant">
        {photoUrl ? (
          <>
            Photos upload privately to your account and are shown only to you.{" "}
            <button
              type="button"
              onClick={onUseSamplePhoto}
              disabled={isBusy}
              className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              Try a sample photo instead
            </button>
          </>
        ) : (
          <>
            No photo handy?{" "}
            <button
              type="button"
              onClick={onUseSamplePhoto}
              disabled={isBusy}
              className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              Use a sample photo
            </button>{" "}
            to preview the flow.
          </>
        )}
      </p>

      {/* Optional tag / care-label photo */}
      <div className="flex flex-col gap-3 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-4">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container text-primary">
            <Tag className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label-lg text-on-surface">
                Tag or care-label photo
              </span>
              <span className="rounded-full border border-outline-variant bg-surface-container-low px-2 py-0.5 text-[11px] font-medium leading-4 text-on-surface-variant">
                Optional
              </span>
            </div>
            <p className="text-label-sm text-on-surface-variant">
              {tagPhotoUrl
                ? "Stored with this piece for brand, size, fabric, and care cues."
                : "Add a close-up of the label so AI can read brand, size, fabric, and care."}
            </p>
          </div>
        </div>

        <input
          ref={tagFileInputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={onTagFileChange}
        />

        {tagPhotoUrl ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[8px] border border-outline-variant bg-surface-container-low p-2.5">
            <div className="relative h-14 w-12 shrink-0 overflow-hidden rounded-[6px] border border-outline-variant bg-surface-container">
              <Image
                src={tagPhotoUrl}
                alt="Tag or care-label photo preview"
                fill
                unoptimized={shouldBypassImageOptimization(tagPhotoUrl)}
                sizes="48px"
                className="object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-label-md text-on-surface">
                {isProcessingTagPhoto
                  ? "Checking label photo..."
                  : "Label photo attached"}
              </p>
              <p className="text-label-sm text-on-surface-variant">
                You can replace or remove it anytime.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                id="item-tag-photo-upload"
                variant="secondary"
                size="sm"
                onClick={() => tagFileInputRef.current?.click()}
                disabled={isProcessingTagPhoto}
                aria-describedby={
                  tagPhotoError ? "item-tag-photo-error" : undefined
                }
              >
                Replace
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={onRemoveTagPhoto}
                disabled={isProcessingTagPhoto}
                aria-label="Remove tag photo"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remove
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button
              id="item-tag-photo-upload"
              variant="secondary"
              size="sm"
              onClick={() => tagFileInputRef.current?.click()}
              disabled={isProcessingTagPhoto || isProcessingPhoto}
              aria-describedby={
                tagPhotoError ? "item-tag-photo-error" : undefined
              }
              aria-invalid={Boolean(tagPhotoError)}
            >
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              Add label photo
            </Button>
          </div>
        )}

        <FieldError id="item-tag-photo-error" message={tagPhotoError} />
      </div>

      {/* AI prefill status */}
      <section
        aria-label="AI suggestions"
        aria-busy={isScanning}
        className="flex items-start gap-3 rounded-[12px] border border-outline-variant bg-surface-container-low p-4"
      >
        <span
          className={cn(
            "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
            aiState.status === "applied" || aiState.status === "refreshed"
              ? "bg-secondary-container text-on-secondary-container"
              : "bg-surface-container text-primary"
          )}
        >
          {isScanning ? (
            <Loader2
              className="h-[18px] w-[18px] animate-spin"
              aria-hidden="true"
            />
          ) : aiState.status === "applied" || aiState.status === "refreshed" ? (
            <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </span>
        <div
          className="flex min-w-0 flex-col gap-1"
          aria-live="polite"
          role="status"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-title-md text-on-surface">{aiTitle}</span>
            {aiState.confidence !== null && aiState.status !== "scanning" ? (
              <span className="rounded-full border border-outline-variant bg-surface-container-lowest px-2 py-0.5 font-mono text-[11px] leading-4 text-on-surface-variant">
                AI scan · {aiState.confidence}% confidence
              </span>
            ) : null}
          </div>
          <p className="text-body-md text-on-surface-variant">
            {aiDescription}
          </p>
        </div>
      </section>

      {aiError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
        >
          <p>{aiError.message}</p>
          {aiError.retryable && photoUrl ? (
            <button
              type="button"
              onClick={onRetryAi}
              disabled={isScanning}
              className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}

      {wearCount !== null ? (
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-outline-variant bg-surface-container-low px-4 py-3">
          <span className="text-label-md text-on-surface-variant">
            In your closet
          </span>
          <span className="font-mono text-mono-md text-on-surface">
            Worn {wearCount} {wearCount === 1 ? "time" : "times"}
          </span>
        </div>
      ) : null}
    </section>
  );
});
