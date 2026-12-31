"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Save,
  Shirt,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  EssentialDetailsSection,
  GarmentMeasurementsSection,
  StylingAvailabilitySection,
} from "@/components/closet/item-form-sections";
import {
  ERROR_ORDER,
  FIT_OPTIONS,
  MEASUREMENT_FIELDS,
  buildInitialDraft,
  buildInitialMeasurement,
  parseMeasurement,
  photoMetaFromExisting,
  storedImageRefFromExisting,
  type AiState,
  type AiStatus,
  type ErrorKey,
  type FormErrors,
  type ItemDraft,
  type MeasurementDraft,
  type MeasurementField,
  type PhotoMeta,
  type SaveItemPayload,
  type StoredImageRef,
} from "@/components/closet/item-form-types";
import { ItemPhotoPanel } from "@/components/closet/item-photo-panel";
import {
  SAMPLE_PHOTO_SUGGESTION,
  type ItemSuggestion,
} from "@/features/closet/item-suggestions";
import type { GarmentAnalysisSuggestion } from "@/lib/ai/types";
import {
  mapClosetItemDetail,
  type ClosetItemDetail,
  type ClosetItemRow,
} from "@/features/closet/live-mappers";
import { useAuthProfile } from "@/features/profile/use-auth-profile";
import { extractApiError } from "@/lib/api-error";
import { createUuid } from "@/lib/id";
import {
  GARMENT_ANALYSIS_MAX_DIMENSION,
  TAG_ANALYSIS_MAX_DIMENSION,
  fileToAnalysisDataUrl,
  normalizeClosetImageFile,
  prepareClosetImageForClient,
  removeStagedClosetUploads,
  uploadClosetImage,
  validateClosetImageFile,
  type UploadedClosetImage,
} from "@/lib/image-upload";
import { convertLength } from "@/lib/units";
import {
  ITEM_CATEGORIES,
  type GarmentMeasurement,
  type ItemCategory,
  type ItemImage,
  type Season,
  type Unit,
  type WardrobeItem,
} from "@/types/domain";

export function ItemFormFallback() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-8 lg:px-8 lg:py-9 lg:pb-12"
    >
      <div className="flex flex-col gap-2">
        <div className="h-4 w-32 rounded-[4px] bg-surface-container" />
        <div className="h-8 w-56 rounded-[8px] bg-surface-container" />
        <div className="h-4 w-full max-w-lg rounded-[4px] bg-surface-container" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <div className="aspect-[4/3] rounded-[12px] border border-outline-variant bg-surface-container-low lg:col-span-5 lg:aspect-[3/4]" />
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="h-48 rounded-[12px] border border-outline-variant bg-surface-container-low" />
          <div className="h-52 rounded-[12px] border border-outline-variant bg-surface-container-low" />
        </div>
      </div>
    </div>
  );
}

interface ItemFormEditorProps {
  mode: "create" | "edit";
  item: WardrobeItem | null;
  measurement: GarmentMeasurement | null;
  existingImage: ItemImage | null;
  existingTagImage: ItemImage | null;
  unitPreference: Unit;
  onResetCreateForm?: () => void;
}

function ItemFormEditor({
  mode,
  item,
  measurement,
  existingImage,
  existingTagImage,
  unitPreference,
  onResetCreateForm,
}: ItemFormEditorProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tagFileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const tagObjectUrlRef = useRef<string | null>(null);
  const photoJobRef = useRef(0);
  const tagPhotoJobRef = useRef(0);
  const analyzeJobRef = useRef(0);
  const itemIdRef = useRef<string | null>(item?.id ?? null);
  const formId = "closet-item-form";
  const initialDetailsOpen = Boolean(
    measurement ||
      item?.fabric ||
      (item && !FIT_OPTIONS.includes(item.fit)) ||
      item?.styleTags.length
  );

  const [draft, setDraft] = useState<ItemDraft>(() => buildInitialDraft(item));
  const [detailsOpen, setDetailsOpen] = useState(initialDetailsOpen);
  const [measurementDraft, setMeasurementDraft] =
    useState<MeasurementDraft>(() =>
      buildInitialMeasurement(measurement, unitPreference)
    );
  const [photoUrl, setPhotoUrl] = useState(
    item?.imageUrl || item?.thumbnailUrl || ""
  );
  const [photoAlt, setPhotoAlt] = useState(item?.imageAlt ?? "");
  const [photoMeta, setPhotoMeta] = useState<PhotoMeta | null>(() =>
    photoMetaFromExisting(existingImage)
  );
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoStored, setPhotoStored] = useState<StoredImageRef | null>(() =>
    storedImageRefFromExisting(existingImage)
  );
  const [tagPhotoUrl, setTagPhotoUrl] = useState(
    existingTagImage?.url || existingTagImage?.thumbnailUrl || ""
  );
  const [tagPhotoMeta, setTagPhotoMeta] = useState<PhotoMeta | null>(() =>
    photoMetaFromExisting(existingTagImage)
  );
  const [tagPhotoFile, setTagPhotoFile] = useState<File | null>(null);
  const [tagPhotoStored, setTagPhotoStored] = useState<StoredImageRef | null>(
    () => storedImageRefFromExisting(existingTagImage)
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isProcessingTagPhoto, setIsProcessingTagPhoto] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitErrorRef = useRef<HTMLDivElement>(null);
  const [aiState, setAiState] = useState<AiState>({
    status: "idle",
    confidence: null,
  });
  const [aiError, setAiError] = useState<{ message: string; retryable: boolean } | null>(
    null
  );

  const itemId = item?.id ?? null;
  const backHref = itemId ? `/closet?item=${itemId}` : "/closet";
  const isBusy =
    isProcessingPhoto || isProcessingTagPhoto || isScanning || isSubmitting;
  const hasErrors = Object.values(errors).some(Boolean);

  useEffect(() => {
    if (submitError) submitErrorRef.current?.focus();
  }, [submitError]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      if (tagObjectUrlRef.current) {
        URL.revokeObjectURL(tagObjectUrlRef.current);
      }
    };
  }, []);

  const clearError = useCallback((key: ErrorKey) => {
    setErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }, []);

  const updateDraft = useCallback(
    (patch: Partial<ItemDraft>, clearErrorKey?: ErrorKey) => {
      setDraft((previous) => ({ ...previous, ...patch }));
      if (clearErrorKey) clearError(clearErrorKey);
    },
    [clearError]
  );

  function revokePreviewObjectUrl() {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }

  function revokeTagPreviewObjectUrl() {
    if (tagObjectUrlRef.current) {
      URL.revokeObjectURL(tagObjectUrlRef.current);
      tagObjectUrlRef.current = null;
    }
  }

  function applySuggestion(
    suggestion: ItemSuggestion,
    status: Extract<AiStatus, "applied" | "refreshed">
  ) {
    setDraft((previous) => ({
      ...previous,
      name: suggestion.name,
      category: suggestion.category,
      subcategory: suggestion.subcategory,
      color: suggestion.color,
      brand: suggestion.brand,
      size: suggestion.size,
      fabric: suggestion.fabric,
      fit: suggestion.fit,
      seasons: [...suggestion.seasons],
      styleTags: suggestion.styleTags.join(", "),
      formality: suggestion.formality,
    }));
    setPhotoAlt(suggestion.imageAlt);
    setErrors({});
    setAiState({ status, confidence: suggestion.confidence });
  }

  /**
   * Applies a partial AI garment suggestion without discarding fields the
   * provider did not return. All values stay editable and require review.
   */
  function applyAnalysisSuggestion(suggestion: GarmentAnalysisSuggestion) {
    setDraft((previous) => {
      const next = { ...previous };
      if (suggestion.name) next.name = suggestion.name;
      if (suggestion.subcategory) next.subcategory = suggestion.subcategory;
      if (suggestion.color) next.color = suggestion.color;
      if (suggestion.brand) next.brand = suggestion.brand;
      if (suggestion.size) next.size = suggestion.size;
      if (suggestion.fabric) next.fabric = suggestion.fabric;
      if (
        suggestion.category &&
        ITEM_CATEGORIES.includes(suggestion.category as ItemCategory)
      ) {
        next.category = suggestion.category as ItemCategory;
      }
      return next;
    });
    setErrors({});
    setAiState({
      status: "applied",
      confidence:
        suggestion.confidence !== undefined
          ? Math.round(suggestion.confidence * 100)
          : null,
    });
  }

  function handleUseSamplePhoto() {
    const sampleUrl = SAMPLE_PHOTO_SUGGESTION.sampleImage;
    if (!sampleUrl) return;
    photoJobRef.current += 1;
    analyzeJobRef.current += 1;
    setIsProcessingPhoto(false);
    setIsScanning(false);
    revokePreviewObjectUrl();
    setPhotoUrl(sampleUrl);
    setPhotoFile(null);
    setPhotoStored(null);
    setPhotoMeta({ width: 896, height: 1200 });
    setPhotoAlt(SAMPLE_PHOTO_SUGGESTION.imageAlt);
    setAiError(null);
    applySuggestion(SAMPLE_PHOTO_SUGGESTION, "applied");
  }

  async function handlePhotoFile(file: File) {
    const normalizedFile = normalizeClosetImageFile(file);
    const validationError = validateClosetImageFile(normalizedFile);
    if (validationError) {
      setErrors((prev) => ({ ...prev, photo: validationError }));
      return;
    }

    const jobId = ++photoJobRef.current;
    analyzeJobRef.current += 1;
    const previous = {
      url: photoUrl,
      alt: photoAlt,
      meta: photoMeta,
      file: photoFile,
      stored: photoStored,
    };
    const previousObjectUrl = objectUrlRef.current;

    clearError("photo");
    const previewUrl = URL.createObjectURL(file);
    objectUrlRef.current = previewUrl;
    setPhotoUrl(previewUrl);
    setPhotoFile(normalizedFile);
    setPhotoStored(null);
    setPhotoMeta(null);
    setPhotoAlt("Garment photo preview");
    setIsProcessingPhoto(true);

    try {
      const { dimensions } = await prepareClosetImageForClient(
        normalizedFile,
        GARMENT_ANALYSIS_MAX_DIMENSION
      );
      if (jobId !== photoJobRef.current) return;
      if (previousObjectUrl && previousObjectUrl !== previewUrl) {
        URL.revokeObjectURL(previousObjectUrl);
      }
      setPhotoMeta(dimensions);
      // Analyze after the preview is ready; the AI call manages its own
      // scanning state and never blocks photo validation.
      void analyzeWithAI(previewUrl, normalizedFile);
    } catch (error) {
      if (jobId !== photoJobRef.current) return;
      URL.revokeObjectURL(previewUrl);
      if (objectUrlRef.current === previewUrl) {
        objectUrlRef.current = previousObjectUrl;
      }
      setPhotoUrl(previous.url);
      setPhotoAlt(previous.alt);
      setPhotoMeta(previous.meta);
      setPhotoFile(previous.file);
      setPhotoStored(previous.stored);
      setErrors((prev) => ({
        ...prev,
        photo:
          error instanceof Error
            ? error.message
            : "We couldn't read that photo. Try a JPEG, PNG, WebP, or HEIC photo.",
      }));
    } finally {
      if (jobId === photoJobRef.current) {
        setIsProcessingPhoto(false);
      }
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      void handlePhotoFile(file);
    }
  }

  async function handleTagPhotoFile(file: File) {
    const normalizedFile = normalizeClosetImageFile(file);
    const validationError = validateClosetImageFile(normalizedFile);
    if (validationError) {
      setErrors((prev) => ({ ...prev, tagPhoto: validationError }));
      return;
    }

    const jobId = ++tagPhotoJobRef.current;
    const previous = {
      url: tagPhotoUrl,
      meta: tagPhotoMeta,
      file: tagPhotoFile,
      stored: tagPhotoStored,
    };
    const previousObjectUrl = tagObjectUrlRef.current;

    clearError("tagPhoto");
    const previewUrl = URL.createObjectURL(file);
    tagObjectUrlRef.current = previewUrl;
    setTagPhotoUrl(previewUrl);
    setTagPhotoFile(normalizedFile);
    setTagPhotoStored(null);
    setTagPhotoMeta(null);
    setIsProcessingTagPhoto(true);

    try {
      const { dimensions } = await prepareClosetImageForClient(
        normalizedFile,
        TAG_ANALYSIS_MAX_DIMENSION
      );
      if (jobId !== tagPhotoJobRef.current) return;
      if (previousObjectUrl && previousObjectUrl !== previewUrl) {
        URL.revokeObjectURL(previousObjectUrl);
      }
      if (dimensions) setTagPhotoMeta(dimensions);
      if (photoUrl) {
        void analyzeWithAI(photoUrl, undefined, previewUrl, normalizedFile);
      }
    } catch (error) {
      if (jobId !== tagPhotoJobRef.current) return;
      URL.revokeObjectURL(previewUrl);
      if (tagObjectUrlRef.current === previewUrl) {
        tagObjectUrlRef.current = previousObjectUrl;
      }
      setTagPhotoUrl(previous.url);
      setTagPhotoMeta(previous.meta);
      setTagPhotoFile(previous.file);
      setTagPhotoStored(previous.stored);
      setErrors((prev) => ({
        ...prev,
        tagPhoto:
          error instanceof Error
            ? error.message
            : "We couldn't read that label photo. Try a JPEG, PNG, WebP, or HEIC photo.",
      }));
    } finally {
      if (jobId === tagPhotoJobRef.current) {
        setIsProcessingTagPhoto(false);
      }
    }
  }

  function handleTagFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) {
      void handleTagPhotoFile(file);
    }
  }

  function handleRemoveTagPhoto() {
    tagPhotoJobRef.current += 1;
    revokeTagPreviewObjectUrl();
    setTagPhotoUrl("");
    setTagPhotoMeta(null);
    setTagPhotoFile(null);
    setTagPhotoStored(null);
    setIsProcessingTagPhoto(false);
    clearError("tagPhoto");
  }

  function handleRescan() {
    if (!photoUrl || isBusy) return;
    void analyzeWithAI(photoUrl);
  }

  async function analyzeWithAI(
    imageUrl: string = photoUrl,
    garmentFileOverride?: File | null,
    tagUrlOverride?: string,
    tagFileOverride?: File | null
  ) {
    if (!imageUrl) return;
    const jobId = ++analyzeJobRef.current;
    setIsScanning(true);
    setAiError(null);
    setAiState({ status: "scanning", confidence: null });

    try {
      const activeGarmentFile =
        garmentFileOverride !== undefined ? garmentFileOverride : photoFile;
      const activeTagUrl =
        tagUrlOverride !== undefined ? tagUrlOverride : tagPhotoUrl;
      const activeTagFile =
        tagFileOverride !== undefined ? tagFileOverride : tagPhotoFile;

      const isHttpUrl = (url: string) =>
        url.startsWith("http://") || url.startsWith("https://");

      const [garmentImageData, tagImageData] = await Promise.all([
        activeGarmentFile
          ? fileToAnalysisDataUrl(
              activeGarmentFile,
              GARMENT_ANALYSIS_MAX_DIMENSION
            )
          : Promise.resolve(undefined),
        activeTagFile
          ? fileToAnalysisDataUrl(activeTagFile, TAG_ANALYSIS_MAX_DIMENSION)
          : Promise.resolve(undefined),
      ]);
      if (jobId !== analyzeJobRef.current) return;

      const payload: Record<string, string> = {};
      if (garmentImageData) {
        payload.garmentImageData = garmentImageData;
      } else if (isHttpUrl(imageUrl)) {
        payload.garmentImageUrl = imageUrl;
      }
      if (tagImageData) {
        payload.tagImageData = tagImageData;
      } else if (activeTagUrl && isHttpUrl(activeTagUrl)) {
        payload.tagImageUrl = activeTagUrl;
      }
      if (draft.name.trim()) {
        payload.textContext = draft.name.trim();
      }

      if (
        !payload.garmentImageData &&
        !payload.garmentImageUrl &&
        !payload.textContext
      ) {
        setAiError({
          message:
            "We couldn't prepare that photo for AI analysis. Try a JPEG, PNG, or WebP photo.",
          retryable: false,
        });
        setAiState({ status: "idle", confidence: null });
        return;
      }

      const response = await fetch("/api/closet/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (jobId !== analyzeJobRef.current) return;

      const data = (await response.json().catch(() => null)) as
        | {
            suggestion?: unknown;
            error?: unknown;
            aiFailure?: { state?: string; retryable?: boolean };
            provider?: string;
          }
        | null;

      if (!response.ok || !data?.suggestion) {
        const failure = data?.aiFailure ?? {
          state: "unavailable",
          retryable: false,
        };
        setAiError({
          message:
            typeof data?.error === "string"
              ? data.error
              : "The AI provider is unavailable right now.",
          retryable: Boolean(failure.retryable),
        });
        setAiState({ status: "idle", confidence: null });
        return;
      }

      applyAnalysisSuggestion(data.suggestion as GarmentAnalysisSuggestion);
    } catch (error) {
      if (jobId !== analyzeJobRef.current) return;
      setAiError({
        message:
          error instanceof Error
            ? error.message
            : "We couldn't analyze the photo right now.",
        retryable: false,
      });
      setAiState({ status: "idle", confidence: null });
    } finally {
      if (jobId === analyzeJobRef.current) setIsScanning(false);
    }
  }

  const toggleSeason = useCallback(
    (season: Season) => {
      setDraft((previous) => ({
        ...previous,
        seasons: previous.seasons.includes(season)
          ? previous.seasons.filter((candidate) => candidate !== season)
          : [...previous.seasons, season],
      }));
      clearError("seasons");
    },
    [clearError]
  );

  const updateMeasurement = useCallback(
    (key: MeasurementField | "notes", value: string) => {
      setMeasurementDraft((previous) => ({ ...previous, [key]: value }));
      clearError("measurements");
    },
    [clearError]
  );

  const changeMeasurementUnit = useCallback(
    (nextUnit: Unit) => {
      if (nextUnit === measurementDraft.unit) return;
      setMeasurementDraft((previous) => {
        const next: MeasurementDraft = { ...previous, unit: nextUnit };
        for (const field of MEASUREMENT_FIELDS) {
          const raw = previous[field.key].trim();
          if (!raw) continue;
          const numeric = Number(raw);
          if (Number.isFinite(numeric) && numeric > 0) {
            next[field.key] = String(
              convertLength(numeric, previous.unit, nextUnit)
            );
          }
        }
        return next;
      });
      clearError("measurements");
    },
    [measurementDraft.unit, clearError]
  );

  function focusFirstError(nextErrors: FormErrors) {
    const firstKey = ERROR_ORDER.find((key) => nextErrors[key]);
    if (!firstKey) return;

    if (firstKey === "measurements") {
      setDetailsOpen(true);
      window.requestAnimationFrame(() => {
        const invalidField =
          MEASUREMENT_FIELDS.find((field) => {
            const raw = measurementDraft[field.key].trim();
            if (!raw) return false;
            const value = Number(raw);
            return !Number.isFinite(value) || value <= 0;
          }) ?? MEASUREMENT_FIELDS[0];
        document.getElementById(`item-measure-${invalidField.key}`)?.focus();
      });
      return;
    }

    const idMap: Record<Exclude<ErrorKey, "measurements">, string> = {
      photo: "item-photo-upload",
      tagPhoto: "item-tag-photo-upload",
      name: "item-name",
      subcategory: "item-subcategory",
      color: "item-color",
      brand: "item-brand",
      size: "item-size",
      seasons: "item-season-spring",
    };
    document.getElementById(idMap[firstKey])?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;

    const nextErrors: FormErrors = {};
    const trimmedName = draft.name.trim();
    const trimmedSubcategory = draft.subcategory.trim();
    const trimmedColor = draft.color.trim();
    const trimmedBrand = draft.brand.trim();
    const trimmedSize = draft.size.trim();

    if (!photoUrl) {
      nextErrors.photo =
        "Add a photo of this piece before saving it to your closet.";
    }
    if (!trimmedName) {
      nextErrors.name = "Add a name so you can recognize this piece.";
    }
    if (!trimmedSubcategory) {
      nextErrors.subcategory = "Add a subcategory, like Jacket or Chino.";
    }
    if (!trimmedColor) {
      nextErrors.color = "Add the primary color.";
    }
    if (!trimmedBrand) {
      nextErrors.brand = "Add the brand, or enter Unbranded.";
    }
    if (!trimmedSize) {
      nextErrors.size = "Add the size label, or enter One size.";
    }
    if (draft.seasons.length === 0) {
      nextErrors.seasons =
        "Pick at least one season so recommendations know when to use it.";
    }

    const parsedMeasurements = Object.fromEntries(
      MEASUREMENT_FIELDS.map((field) => [
        field.key,
        parseMeasurement(measurementDraft[field.key]),
      ])
    ) as Record<MeasurementField, number | null>;

    const invalidMeasurement = MEASUREMENT_FIELDS.some((field) => {
      const raw = measurementDraft[field.key].trim();
      if (!raw) return false;
      const value = parsedMeasurements[field.key];
      return value === null || !Number.isFinite(value) || value <= 0;
    });
    if (invalidMeasurement) {
      nextErrors.measurements =
        "Enter positive numbers for garment measurements, or leave them blank.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      focusFirstError(nextErrors);
      return;
    }

    setErrors({});
    setSubmitError(null);
    setIsSubmitting(true);

    const trimmedNotes = measurementDraft.notes.trim();
    const hasMeasurementValues = MEASUREMENT_FIELDS.some(
      (field) => parsedMeasurements[field.key] !== null
    );
    const hasAnyMeasurement = hasMeasurementValues || trimmedNotes !== "";

    const styleTags = draft.styleTags
      .split(",")
      .map((tag) => tag.trim())
      .filter(
        (tag, index, list) => tag.length > 0 && list.indexOf(tag) === index
      );

    const isEdit = mode === "edit" && Boolean(item);
    const resolvedPhotoAlt =
      photoAlt.trim() ||
      `Uploaded photo of ${trimmedName || "clothing item"}`;
    const resolvedTagAlt = `Care label photo for ${trimmedName || "clothing item"}`;

    if (!itemIdRef.current) itemIdRef.current = createUuid();
    const targetItemId = itemIdRef.current;

    // Upload selected photos before saving the item. Each upload gets a fresh
    // owner-scoped object path; if the save does not complete, staged objects
    // are cleaned up (the API also cleans up on its own write failures).
    const stagedPaths: string[] = [];
    let uploadedPrimary: UploadedClosetImage | null = null;
    let uploadedTag: UploadedClosetImage | null = null;

    try {
      const [primaryResult, tagResult] = await Promise.allSettled([
        photoFile
          ? uploadClosetImage(photoFile, targetItemId, "primary")
          : Promise.resolve(null),
        tagPhotoFile
          ? uploadClosetImage(tagPhotoFile, targetItemId, "tag")
          : Promise.resolve(null),
      ]);

      if (primaryResult.status === "fulfilled" && primaryResult.value) {
        uploadedPrimary = primaryResult.value;
        stagedPaths.push(
          uploadedPrimary.storagePath,
          uploadedPrimary.thumbnailPath
        );
      }
      if (tagResult.status === "fulfilled" && tagResult.value) {
        uploadedTag = tagResult.value;
        stagedPaths.push(uploadedTag.storagePath, uploadedTag.thumbnailPath);
      }

      if (primaryResult.status === "rejected") {
        throw primaryResult.reason;
      }
      if (tagResult.status === "rejected") {
        throw tagResult.reason;
      }
    } catch (error) {
      await removeStagedClosetUploads(stagedPaths);
      setSubmitError(
        error instanceof Error
          ? error.message
          : "We couldn't upload that photo. Check your connection and try again."
      );
      setIsSubmitting(false);
      return;
    }

    function buildStoredImagePayload(
      stored: StoredImageRef,
      alt: string,
      width: number | null,
      height: number | null
    ): SaveItemPayload["primaryImage"] | null {
      if (!stored.storagePath) return null;
      return {
        storagePath: stored.storagePath,
        ...(stored.thumbnailPath
          ? { thumbnailPath: stored.thumbnailPath }
          : {}),
        ...(stored.thumbnailWidth !== null
          ? { thumbnailWidth: stored.thumbnailWidth }
          : {}),
        ...(stored.thumbnailHeight !== null
          ? { thumbnailHeight: stored.thumbnailHeight }
          : {}),
        url: "",
        alt,
        width,
        height,
      };
    }

    const primaryUploaded: SaveItemPayload["primaryImage"] | null =
      uploadedPrimary
        ? {
            storagePath: uploadedPrimary.storagePath,
            thumbnailPath: uploadedPrimary.thumbnailPath,
            thumbnailWidth: uploadedPrimary.thumbnailWidth,
            thumbnailHeight: uploadedPrimary.thumbnailHeight,
            url: "",
            alt: resolvedPhotoAlt,
            width: uploadedPrimary.width,
            height: uploadedPrimary.height,
          }
        : null;

    const primaryStored =
      !primaryUploaded && photoStored
        ? buildStoredImagePayload(
            photoStored,
            resolvedPhotoAlt,
            photoMeta?.width ?? null,
            photoMeta?.height ?? null
          )
        : null;

    const primaryImage: SaveItemPayload["primaryImage"] =
      primaryUploaded ??
      primaryStored ?? {
        url: photoUrl,
        alt: resolvedPhotoAlt,
        width: photoMeta?.width ?? null,
        height: photoMeta?.height ?? null,
      };

    let tagImage: SaveItemPayload["tagImage"] = null;
    if (tagPhotoUrl) {
      if (uploadedTag) {
        tagImage = {
          storagePath: uploadedTag.storagePath,
          thumbnailPath: uploadedTag.thumbnailPath,
          thumbnailWidth: uploadedTag.thumbnailWidth,
          thumbnailHeight: uploadedTag.thumbnailHeight,
          url: "",
          alt: resolvedTagAlt,
          width: uploadedTag.width,
          height: uploadedTag.height,
        };
      } else if (tagPhotoStored) {
        tagImage = buildStoredImagePayload(
          tagPhotoStored,
          resolvedTagAlt,
          tagPhotoMeta?.width ?? null,
          tagPhotoMeta?.height ?? null
        );
      } else {
        tagImage = {
          url: tagPhotoUrl,
          alt: resolvedTagAlt,
          width: tagPhotoMeta?.width ?? null,
          height: tagPhotoMeta?.height ?? null,
        };
      }
    }

    const payload: SaveItemPayload = {
      ...(isEdit ? {} : { id: targetItemId }),
      name: trimmedName,
      category: draft.category,
      subcategory: trimmedSubcategory,
      color: trimmedColor,
      brand: trimmedBrand,
      size: trimmedSize,
      fit: draft.fit,
      fabric: draft.fabric.trim(),
      seasons: [...draft.seasons],
      styleTags,
      formality: draft.formality,
      status: draft.status,
      imageUrl: primaryUploaded || primaryStored ? "" : photoUrl,
      imageAlt: resolvedPhotoAlt,
      favorite: item?.favorite ?? false,
      primaryImage,
      tagImage,
      garmentMeasurement: hasAnyMeasurement
        ? {
            unit: measurementDraft.unit,
            chest: parsedMeasurements.chest,
            waist: parsedMeasurements.waist,
            length: parsedMeasurements.length,
            inseam: parsedMeasurements.inseam,
            sleeve: parsedMeasurements.sleeve,
            shoulder: parsedMeasurements.shoulder,
            notes: trimmedNotes || null,
          }
        : null,
    };

    const endpoint = isEdit && item ? `/api/closet/${item.id}` : "/api/closet";

    try {
      const response = await fetch(endpoint, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        await removeStagedClosetUploads(stagedPaths);
        setSubmitError(
          extractApiError(data) ??
            "We couldn't save this piece. Check your connection and try again."
        );
        setIsSubmitting(false);
        return;
      }

      const saved = (data as { item?: { id?: unknown } } | null)?.item;
      const savedItemId =
        typeof saved?.id === "string" ? saved.id : targetItemId;
      setIsSubmitting(false);
      if (!isEdit) {
        onResetCreateForm?.();
      }
      router.push(`/closet?item=${savedItemId}`);
    } catch {
      await removeStagedClosetUploads(stagedPaths);
      setSubmitError(
        "We couldn't reach the server to save this piece. Check your connection and try again."
      );
      setIsSubmitting(false);
    }
  }

  const fitOptions = useMemo(
    () =>
      item && !FIT_OPTIONS.includes(item.fit)
        ? [...FIT_OPTIONS, item.fit]
        : FIT_OPTIONS,
    [item]
  );

  const essentialErrors = useMemo(
    () => ({
      name: errors.name,
      subcategory: errors.subcategory,
      color: errors.color,
      brand: errors.brand,
      size: errors.size,
    }),
    [errors.name, errors.subcategory, errors.color, errors.brand, errors.size]
  );

  let aiTitle = "AI prefill ready";
  let aiDescription =
    "Add a photo and we'll suggest category, color, fabric, and fit. You can review and adjust everything before saving.";
  if (aiState.status === "scanning") {
    aiTitle = "Analyzing image attributes...";
    aiDescription =
      "Reading category, color, fabric, and fit from your photo.";
  } else if (aiState.status === "applied") {
    aiTitle = "AI suggestions applied";
    aiDescription =
      "Suggested details were prefilled from your photo. Review and edit every field below before saving.";
  } else if (aiState.status === "refreshed") {
    aiTitle = "AI suggestions refreshed";
    aiDescription =
      "Fresh prefill values are in place. Adjust any field before saving.";
  } else if (item) {
    aiTitle = "Saved details loaded";
    aiDescription =
      "Edit any field, replace the photo, or re-scan to refresh AI suggestions.";
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 pb-28 pt-6 sm:px-6 lg:gap-8 lg:px-8 lg:py-9 lg:pb-12">
      {/* Page header */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 rounded-[4px] text-label-lg text-on-surface-variant transition-colors duration-[120ms] ease-out hover:text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to My Closet
          </Link>

          <div className="flex items-center gap-2.5">
            <span className="hidden text-label-md text-on-surface-variant sm:inline">
              {mode === "edit" ? "Edit garment" : "Add or edit garment"}
            </span>
            <Button
              type="submit"
              form={formId}
              size="md"
              disabled={isBusy}
              className="h-9"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span className="sm:hidden">Save</span>
              <span className="hidden sm:inline">Save to closet</span>
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-headline-lg text-on-surface">
            {mode === "edit" ? "Edit clothing item" : "Add clothing item"}
          </h1>
          <p className="max-w-prose text-body-md text-on-surface-variant">
            {mode === "edit"
              ? "Review the details of this piece, update its availability, or refresh the photo. Changes save to your closet."
              : "Upload or snap a photo. AI suggests attributes that you can review and adjust before saving."}
          </p>
        </div>
      </div>

      {hasErrors ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container"
        >
          <AlertCircle
            className="mt-0.5 h-[18px] w-[18px] shrink-0"
            aria-hidden="true"
          />
          <p>Check the highlighted fields before saving your piece.</p>
        </div>
      ) : null}

      {submitError ? (
        <div
          ref={submitErrorRef}
          id="item-submit-error"
          tabIndex={-1}
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] border border-error/40 bg-error-container px-4 py-3 text-body-md text-on-error-container focus:outline-none"
        >
          <AlertCircle
            className="mt-0.5 h-[18px] w-[18px] shrink-0"
            aria-hidden="true"
          />
          <p>{submitError}</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
        <ItemPhotoPanel
          photoUrl={photoUrl}
          tagPhotoUrl={tagPhotoUrl}
          photoError={errors.photo}
          tagPhotoError={errors.tagPhoto}
          isProcessingPhoto={isProcessingPhoto}
          isProcessingTagPhoto={isProcessingTagPhoto}
          isScanning={isScanning}
          isBusy={isBusy}
          aiState={aiState}
          aiTitle={aiTitle}
          aiDescription={aiDescription}
          aiError={aiError}
          wearCount={item ? item.wearCount : null}
          fileInputRef={fileInputRef}
          tagFileInputRef={tagFileInputRef}
          onFileChange={handleFileChange}
          onTagFileChange={handleTagFileChange}
          onRescan={handleRescan}
          onUseSamplePhoto={handleUseSamplePhoto}
          onRemoveTagPhoto={handleRemoveTagPhoto}
          onRetryAi={() => {
            if (photoUrl) void analyzeWithAI(photoUrl);
          }}
        />

        {/* Right column: structured item form */}
        <form
          id={formId}
          noValidate
          onSubmit={handleSubmit}
          className="flex flex-col gap-5 lg:col-span-7"
        >
          <EssentialDetailsSection
            name={draft.name}
            category={draft.category}
            subcategory={draft.subcategory}
            color={draft.color}
            brand={draft.brand}
            size={draft.size}
            errors={essentialErrors}
            onUpdateDraft={updateDraft}
          />

          <StylingAvailabilitySection
            seasons={draft.seasons}
            formality={draft.formality}
            status={draft.status}
            seasonsError={errors.seasons}
            onToggleSeason={toggleSeason}
            onUpdateDraft={updateDraft}
          />

          <GarmentMeasurementsSection
            detailsOpen={detailsOpen}
            fabric={draft.fabric}
            fit={draft.fit}
            fitOptions={fitOptions}
            styleTags={draft.styleTags}
            measurementDraft={measurementDraft}
            measurementsError={errors.measurements}
            onToggleOpen={setDetailsOpen}
            onUpdateDraft={updateDraft}
            onUpdateMeasurement={updateMeasurement}
            onChangeMeasurementUnit={changeMeasurementUnit}
          />

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
            <p className="mr-auto hidden text-label-sm text-on-surface-variant sm:block">
              Saved securely to your closet.
            </p>
            <Link
              href={backHref}
              onClick={() => {
                if (mode === "create") onResetCreateForm?.();
              }}
              className={buttonVariants({
                variant: "secondary",
                size: "lg",
                className: "w-full sm:w-auto",
              })}
            >
              Cancel
            </Link>
            <Button
              type="submit"
              size="lg"
              disabled={isBusy}
              className="w-full sm:w-auto"
            >
              <Save className="h-[18px] w-[18px]" aria-hidden="true" />
              Save to closet
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ItemFormMissing() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 pb-28 pt-12 text-center sm:px-6 lg:py-20">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-container text-primary">
        <Shirt className="h-7 w-7" aria-hidden="true" />
      </span>
      <div className="flex max-w-md flex-col gap-1.5">
        <h1 className="text-headline-lg text-on-surface">
          We couldn&apos;t find that piece
        </h1>
        <p className="text-body-md text-on-surface-variant">
          It may have been archived or removed from your closet. Head back to My
          Closet to pick another piece or add a new one.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link
          href="/closet"
          className={buttonVariants({ variant: "primary", size: "md" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Closet
        </Link>
        <Link
          href="/closet/new"
          className={buttonVariants({ variant: "secondary", size: "md" })}
        >
          Add clothing item
        </Link>
      </div>
    </div>
  );
}

interface ItemFormProps {
  mode: "create" | "edit";
  itemId?: string;
}

type ItemDetailState =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | ({ status: "ready" } & ClosetItemDetail);

function ItemFormLoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-4 px-4 pb-28 pt-12 text-center sm:px-6 lg:py-20">
      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-error-container text-error">
        <AlertCircle className="h-7 w-7" aria-hidden="true" />
      </span>
      <div className="flex max-w-md flex-col gap-1.5">
        <h1 className="text-headline-lg text-on-surface">
          We couldn&apos;t load that piece
        </h1>
        <p className="text-body-md text-on-surface-variant">{message}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" size="md" onClick={onRetry}>
          Try again
        </Button>
        <Link
          href="/closet"
          className={buttonVariants({ variant: "secondary", size: "md" })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to My Closet
        </Link>
      </div>
    </div>
  );
}

function CreateItemForm() {
  const { profile, loading } = useAuthProfile();
  const [formKey, setFormKey] = useState(0);

  if (loading) {
    return <ItemFormFallback />;
  }

  return (
    <ItemFormEditor
      key={`create-${formKey}`}
      mode="create"
      item={null}
      measurement={null}
      existingImage={null}
      existingTagImage={null}
      unitPreference={profile?.unitPreference ?? "in"}
      onResetCreateForm={() => setFormKey((key) => key + 1)}
    />
  );
}

function EditItemFormLoader({ itemId }: { itemId?: string }) {
  const { profile, loading: profileLoading } = useAuthProfile();
  const [detail, setDetail] = useState<ItemDetailState>(() =>
    itemId ? { status: "loading" } : { status: "missing" }
  );
  const [reloadCount, setReloadCount] = useState(0);

  useEffect(() => {
    if (!itemId) return;
    let cancelled = false;

    const load = async () => {
      try {
        const response = await fetch(`/api/closet/${itemId}`);
        if (cancelled) return;
        if (response.status === 404) {
          setDetail({ status: "missing" });
          return;
        }
        const data: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          setDetail({
            status: "error",
            message:
              extractApiError(data) ??
              "We couldn't load this piece right now. Please try again.",
          });
          return;
        }
        const row = (data as { item?: ClosetItemRow } | null)?.item;
        if (!row) {
          setDetail({ status: "missing" });
          return;
        }
        setDetail({ status: "ready", ...mapClosetItemDetail(row) });
      } catch {
        if (!cancelled) {
          setDetail({
            status: "error",
            message:
              "We couldn't reach the server to load this piece. Check your connection and try again.",
          });
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [itemId, reloadCount]);

  if (!itemId || detail.status === "missing") {
    return <ItemFormMissing />;
  }

  if (profileLoading || detail.status === "loading") {
    return <ItemFormFallback />;
  }

  if (detail.status === "error") {
    return (
      <ItemFormLoadError
        message={detail.message}
        onRetry={() => {
          setDetail({ status: "loading" });
          setReloadCount((count) => count + 1);
        }}
      />
    );
  }

  return (
    <ItemFormEditor
      key={detail.item.id}
      mode="edit"
      item={detail.item}
      measurement={detail.measurement}
      existingImage={detail.existingImage}
      existingTagImage={detail.existingTagImage}
      unitPreference={profile?.unitPreference ?? "in"}
    />
  );
}

export function ItemForm({ mode, itemId }: ItemFormProps) {
  if (mode === "edit") {
    return <EditItemFormLoader itemId={itemId} />;
  }
  return <CreateItemForm />;
}
