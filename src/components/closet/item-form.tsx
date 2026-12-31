"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  Loader2,
  RefreshCw,
  Save,
  Shirt,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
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
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  FORMALITY_LABELS,
  SEASON_LABELS,
  STATUS_META,
} from "@/lib/catalog";
import { extractApiError } from "@/lib/api-error";
import { createUuid } from "@/lib/id";
import {
  fileToAnalysisDataUrl,
  normalizeClosetImageFile,
  readClosetImageDimensions,
  removeStagedClosetUploads,
  uploadClosetImage,
  validateClosetImageFile,
  type PhotoDimensions,
  type UploadedClosetImage,
} from "@/lib/image-upload";
import { isOwnedClosetStoragePath } from "@/lib/storage/closet-paths";
import { convertLength } from "@/lib/units";
import { cn, shouldBypassImageOptimization } from "@/lib/utils";
import {
  FORMALITIES,
  ITEM_CATEGORIES,
  ITEM_STATUSES,
  SEASONS,
  UNITS,
  type Formality,
  type GarmentMeasurement,
  type ItemCategory,
  type ItemImage,
  type ItemStatus,
  type Season,
  type Unit,
  type WardrobeItem,
} from "@/types/domain";

const MEASUREMENT_FIELDS = [
  { key: "chest", label: "Chest" },
  { key: "waist", label: "Waist" },
  { key: "length", label: "Length" },
  { key: "inseam", label: "Inseam" },
  { key: "sleeve", label: "Sleeve" },
  { key: "shoulder", label: "Shoulder" },
] as const;

type MeasurementField = (typeof MEASUREMENT_FIELDS)[number]["key"];

type ErrorKey =
  | "photo"
  | "tagPhoto"
  | "name"
  | "subcategory"
  | "color"
  | "brand"
  | "size"
  | "seasons"
  | "measurements";

type FormErrors = Partial<Record<ErrorKey, string>>;

type AiStatus = "idle" | "scanning" | "applied" | "refreshed";

interface AiState {
  status: AiStatus;
  confidence: number | null;
}

interface ItemDraft {
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fabric: string;
  fit: string;
  seasons: Season[];
  styleTags: string;
  formality: Formality;
  status: ItemStatus;
}

interface MeasurementDraft {
  unit: Unit;
  chest: string;
  waist: string;
  length: string;
  inseam: string;
  sleeve: string;
  shoulder: string;
  notes: string;
}

type PhotoMeta = PhotoDimensions;

interface StoredImageRef {
  userId: string;
  storagePath: string | null;
  thumbnailPath: string | null;
  thumbnailWidth: number | null;
  thumbnailHeight: number | null;
}

const SUBCATEGORY_SUGGESTIONS = [
  "Henley",
  "Cardigan",
  "Flannel shirt",
  "Sweater",
  "Denim jacket",
  "Shirt jacket",
  "Coat",
  "Chinos",
  "Jeans",
  "Trousers",
  "Chukka boots",
  "Loafers",
  "Dress",
  "Jumpsuit",
  "Belt",
  "Scarf",
  "Tank",
  "Long-sleeve crew",
];

const FIT_OPTIONS = [
  "Slim",
  "Regular",
  "Relaxed",
  "Oversized",
  "Standard",
  "Slim-Straight",
];

const ERROR_ORDER: ErrorKey[] = [
  "photo",
  "tagPhoto",
  "name",
  "subcategory",
  "color",
  "brand",
  "size",
  "seasons",
  "measurements",
];

function numberToInput(value: number | null | undefined): string {
  return value == null ? "" : String(value);
}

function parseMeasurement(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

function storedImageRefFromExisting(
  image: ItemImage | null
): StoredImageRef | null {
  if (!image) return null;
  return {
    userId: image.userId,
    storagePath: isOwnedClosetStoragePath(image.userId, image.storagePath)
      ? image.storagePath
      : null,
    thumbnailPath: isOwnedClosetStoragePath(image.userId, image.thumbnailPath)
      ? image.thumbnailPath
      : null,
    thumbnailWidth: image.thumbnailWidth,
    thumbnailHeight: image.thumbnailHeight,
  };
}

function photoMetaFromExisting(image: ItemImage | null): PhotoMeta | null {
  if (!image || image.width === null || image.height === null) return null;
  return { width: image.width, height: image.height };
}

interface SaveItemPayload {
  id?: string;
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fit: string;
  fabric: string;
  seasons: Season[];
  styleTags: string[];
  formality: Formality;
  status: ItemStatus;
  imageUrl: string;
  imageAlt: string;
  favorite: boolean;
  primaryImage: {
    storagePath?: string;
    thumbnailPath?: string;
    url: string;
    alt: string;
    width: number | null;
    height: number | null;
    thumbnailWidth?: number | null;
    thumbnailHeight?: number | null;
  };
  tagImage: {
    storagePath?: string;
    thumbnailPath?: string;
    url: string;
    alt: string;
    width: number | null;
    height: number | null;
    thumbnailWidth?: number | null;
    thumbnailHeight?: number | null;
  } | null;
  garmentMeasurement: {
    unit: Unit;
    chest: number | null;
    waist: number | null;
    length: number | null;
    inseam: number | null;
    sleeve: number | null;
    shoulder: number | null;
    notes: string | null;
  } | null;
}

function buildInitialDraft(item: WardrobeItem | null): ItemDraft {
  return {
    name: item?.name ?? "",
    category: item?.category ?? "outerwear",
    subcategory: item?.subcategory ?? "",
    color: item?.color ?? "",
    brand: item?.brand ?? "",
    size: item?.size ?? "",
    fabric: item?.fabric ?? "",
    fit: item?.fit ?? "Regular",
    seasons: item ? [...item.seasons] : [],
    styleTags: item ? item.styleTags.join(", ") : "",
    formality: item?.formality ?? "casual",
    status: item?.status ?? "available",
  };
}

function buildInitialMeasurement(
  measurement: GarmentMeasurement | null,
  unitPreference: Unit
): MeasurementDraft {
  return {
    unit: measurement?.unit ?? unitPreference,
    chest: numberToInput(measurement?.chest),
    waist: numberToInput(measurement?.waist),
    length: numberToInput(measurement?.length),
    inseam: numberToInput(measurement?.inseam),
    sleeve: numberToInput(measurement?.sleeve),
    shoulder: numberToInput(measurement?.shoulder),
    notes: measurement?.notes ?? "",
  };
}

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

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-label-sm text-error">
      {message}
    </p>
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

  function clearError(key: ErrorKey) {
    setErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  }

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
      const dimensions = await readClosetImageDimensions(normalizedFile);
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
      const dimensions = await readClosetImageDimensions(normalizedFile);
      if (jobId !== tagPhotoJobRef.current) return;
      if (previousObjectUrl && previousObjectUrl !== previewUrl) {
        URL.revokeObjectURL(previousObjectUrl);
      }
      if (dimensions) setTagPhotoMeta(dimensions);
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
          ? fileToAnalysisDataUrl(activeGarmentFile)
          : Promise.resolve(undefined),
        activeTagFile
          ? fileToAnalysisDataUrl(activeTagFile)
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

  function toggleSeason(season: Season) {
    setDraft((previous) => ({
      ...previous,
      seasons: previous.seasons.includes(season)
        ? previous.seasons.filter((candidate) => candidate !== season)
        : [...previous.seasons, season],
    }));
    clearError("seasons");
  }

  function updateMeasurement(
    key: MeasurementField | "notes",
    value: string
  ) {
    setMeasurementDraft((previous) => ({ ...previous, [key]: value }));
    clearError("measurements");
  }

  function changeMeasurementUnit(nextUnit: Unit) {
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
  }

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
      if (photoFile) {
        uploadedPrimary = await uploadClosetImage(
          photoFile,
          targetItemId,
          "primary"
        );
        stagedPaths.push(
          uploadedPrimary.storagePath,
          uploadedPrimary.thumbnailPath
        );
      }
      if (tagPhotoFile) {
        uploadedTag = await uploadClosetImage(
          tagPhotoFile,
          targetItemId,
          "tag"
        );
        stagedPaths.push(uploadedTag.storagePath, uploadedTag.thumbnailPath);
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

  const fitOptions =
    item && !FIT_OPTIONS.includes(item.fit)
      ? [...FIT_OPTIONS, item.fit]
      : FIT_OPTIONS;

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
        {/* Left column: photo & AI status */}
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
            onChange={handleFileChange}
          />

          <FieldError id="item-photo-error" message={errors.photo} />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              id="item-photo-upload"
              variant="secondary"
              onClick={() => fileInputRef.current?.click()}
              disabled={isProcessingPhoto}
              aria-describedby={errors.photo ? "item-photo-error" : undefined}
              aria-invalid={Boolean(errors.photo)}
            >
              <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
              {photoUrl ? "Replace photo" : "Upload or snap photo"}
            </Button>
            <Button
              variant="olive"
              onClick={handleRescan}
              disabled={!photoUrl || isBusy}
              aria-busy={isScanning}
            >
              {isScanning ? (
                <Loader2
                  className="h-[18px] w-[18px] animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw
                  className="h-[18px] w-[18px]"
                  aria-hidden="true"
                />
              )}
              {isScanning ? "Analyzing..." : "Re-scan with AI"}
            </Button>
          </div>

          <p className="text-label-sm text-on-surface-variant">
            {photoUrl ? (
              <>
                Photos upload privately to your account and are shown only to
                you.{" "}
                <button
                  type="button"
                  onClick={handleUseSamplePhoto}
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
                  onClick={handleUseSamplePhoto}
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
              onChange={handleTagFileChange}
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
                      errors.tagPhoto ? "item-tag-photo-error" : undefined
                    }
                  >
                    Replace
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleRemoveTagPhoto}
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
                    errors.tagPhoto ? "item-tag-photo-error" : undefined
                  }
                  aria-invalid={Boolean(errors.tagPhoto)}
                >
                  <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                  Add label photo
                </Button>
              </div>
            )}

            <FieldError id="item-tag-photo-error" message={errors.tagPhoto} />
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
                aiState.status === "applied" ||
                  aiState.status === "refreshed"
                  ? "bg-secondary-container text-on-secondary-container"
                  : "bg-surface-container text-primary"
              )}
            >
              {isScanning ? (
                <Loader2
                  className="h-[18px] w-[18px] animate-spin"
                  aria-hidden="true"
                />
              ) : aiState.status === "applied" ||
                aiState.status === "refreshed" ? (
                <CheckCircle2
                  className="h-[18px] w-[18px]"
                  aria-hidden="true"
                />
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
                <span className="text-title-md text-on-surface">
                  {aiTitle}
                </span>
                {aiState.confidence !== null &&
                aiState.status !== "scanning" ? (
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
                  onClick={() => void analyzeWithAI(photoUrl)}
                  disabled={isScanning}
                  className="cursor-pointer rounded-[4px] font-semibold text-primary underline underline-offset-2 hover:text-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Try again
                </button>
              ) : null}
            </div>
          ) : null}

          {item ? (
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-outline-variant bg-surface-container-low px-4 py-3">
              <span className="text-label-md text-on-surface-variant">
                In your closet
              </span>
              <span className="font-mono text-mono-md text-on-surface">
                Worn {item.wearCount} {item.wearCount === 1 ? "time" : "times"}
              </span>
            </div>
          ) : null}
        </section>

        {/* Right column: structured item form */}
        <form
          id={formId}
          noValidate
          onSubmit={handleSubmit}
          className="flex flex-col gap-5 lg:col-span-7"
        >
          {/* Essential details */}
          <section
            aria-labelledby="essential-details-heading"
            className="flex flex-col gap-5 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-5 shadow-[var(--shadow-ambient)] sm:p-6"
          >
            <h2
              id="essential-details-heading"
              className="text-title-lg text-on-surface"
            >
              Essential details
            </h2>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="item-name"
                className="text-label-md text-on-surface"
              >
                Item name
              </label>
              <Input
                id="item-name"
                type="text"
                value={draft.name}
                onChange={(event) => {
                  setDraft((previous) => ({
                    ...previous,
                    name: event.target.value,
                  }));
                  clearError("name");
                }}
                placeholder="e.g. Oatmeal waffle henley"
                autoComplete="off"
                className="h-11"
                aria-required="true"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? "item-name-error" : undefined}
              />
              <FieldError id="item-name-error" message={errors.name} />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-category"
                  className="text-label-md text-on-surface"
                >
                  Category
                </label>
                <Select
                  id="item-category"
                  value={draft.category}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      category: event.target.value as ItemCategory,
                    }))
                  }
                  className="h-11"
                >
                  {CATEGORY_ORDER.map((category) => (
                    <option key={category} value={category}>
                      {CATEGORY_LABELS[category]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-subcategory"
                  className="text-label-md text-on-surface"
                >
                  Subcategory
                </label>
                <Input
                  id="item-subcategory"
                  type="text"
                  list="item-subcategory-options"
                  value={draft.subcategory}
                  onChange={(event) => {
                    setDraft((previous) => ({
                      ...previous,
                      subcategory: event.target.value,
                    }));
                    clearError("subcategory");
                  }}
                  placeholder="e.g. Jacket or Cardigan"
                  autoComplete="off"
                  className="h-11"
                  aria-required="true"
                  aria-invalid={Boolean(errors.subcategory)}
                  aria-describedby={
                    errors.subcategory ? "item-subcategory-error" : undefined
                  }
                />
                <datalist id="item-subcategory-options">
                  {SUBCATEGORY_SUGGESTIONS.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
                <FieldError
                  id="item-subcategory-error"
                  message={errors.subcategory}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-color"
                  className="text-label-md text-on-surface"
                >
                  Primary color
                </label>
                <Input
                  id="item-color"
                  type="text"
                  value={draft.color}
                  onChange={(event) => {
                    setDraft((previous) => ({
                      ...previous,
                      color: event.target.value,
                    }));
                    clearError("color");
                  }}
                  placeholder="e.g. Washed Indigo"
                  autoComplete="off"
                  className="h-11"
                  aria-required="true"
                  aria-invalid={Boolean(errors.color)}
                  aria-describedby={
                    errors.color ? "item-color-error" : undefined
                  }
                />
                <FieldError id="item-color-error" message={errors.color} />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-brand"
                  className="text-label-md text-on-surface"
                >
                  Brand
                </label>
                <Input
                  id="item-brand"
                  type="text"
                  value={draft.brand}
                  onChange={(event) => {
                    setDraft((previous) => ({
                      ...previous,
                      brand: event.target.value,
                    }));
                    clearError("brand");
                  }}
                  placeholder="e.g. Levi's"
                  autoComplete="off"
                  className="h-11"
                  aria-required="true"
                  aria-invalid={Boolean(errors.brand)}
                  aria-describedby={
                    errors.brand ? "item-brand-error" : undefined
                  }
                />
                <FieldError id="item-brand-error" message={errors.brand} />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-size"
                  className="text-label-md text-on-surface"
                >
                  Size label
                </label>
                <Input
                  id="item-size"
                  type="text"
                  value={draft.size}
                  onChange={(event) => {
                    setDraft((previous) => ({
                      ...previous,
                      size: event.target.value,
                    }));
                    clearError("size");
                  }}
                  placeholder="e.g. M or 32×30"
                  autoComplete="off"
                  className="h-11 font-mono text-[13px]"
                  aria-required="true"
                  aria-invalid={Boolean(errors.size)}
                  aria-describedby={errors.size ? "item-size-error" : undefined}
                />
                <FieldError id="item-size-error" message={errors.size} />
              </div>
            </div>
          </section>

          {/* Styling & availability */}
          <section
            aria-labelledby="styling-heading"
            className="flex flex-col gap-5 rounded-[12px] border border-outline-variant bg-surface-container-lowest p-5 shadow-[var(--shadow-ambient)] sm:p-6"
          >
            <h2
              id="styling-heading"
              className="text-title-lg text-on-surface"
            >
              Styling &amp; availability
            </h2>

            <div className="flex flex-col gap-2">
              <span
                id="item-seasons-label"
                className="text-label-md text-on-surface"
              >
                Seasons
              </span>
              <div
                role="group"
                aria-labelledby="item-seasons-label"
                aria-describedby={
                  errors.seasons ? "item-seasons-error" : undefined
                }
                className="flex flex-wrap gap-2"
              >
                {SEASONS.map((season) => (
                  <Chip
                    key={season}
                    id={`item-season-${season}`}
                    selected={draft.seasons.includes(season)}
                    onClick={() => toggleSeason(season)}
                  >
                    {SEASON_LABELS[season]}
                  </Chip>
                ))}
              </div>
              {errors.seasons ? (
                <p
                  id="item-seasons-error"
                  role="alert"
                  className="text-label-sm text-error"
                >
                  {errors.seasons}
                </p>
              ) : (
                <p className="text-label-sm text-on-surface-variant">
                  Choose every season this piece fits into.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-formality"
                  className="text-label-md text-on-surface"
                >
                  Style / formality
                </label>
                <Select
                  id="item-formality"
                  value={draft.formality}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      formality: event.target.value as Formality,
                    }))
                  }
                  className="h-11"
                >
                  {FORMALITIES.map((formality) => (
                    <option key={formality} value={formality}>
                      {FORMALITY_LABELS[formality]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-status"
                  className="text-label-md text-on-surface"
                >
                  Availability status
                </label>
                <Select
                  id="item-status"
                  value={draft.status}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      status: event.target.value as ItemStatus,
                    }))
                  }
                  className="h-11"
                >
                  {ITEM_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status === "repair"
                        ? "In repair"
                        : STATUS_META[status].label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </section>

          {/* Progressive disclosure: optional construction & measurements */}
          <details
            open={detailsOpen}
            onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
            className="group rounded-[12px] border border-outline-variant bg-surface-container-low p-5 sm:p-6"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[4px] text-title-md text-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
              <span>Optional construction &amp; garment measurements</span>
              <ChevronDown
                className="h-5 w-5 shrink-0 text-on-surface-variant transition-transform duration-[120ms] ease-out group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="mt-5 flex flex-col gap-5 border-t border-outline-variant pt-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="item-fabric"
                    className="text-label-md text-on-surface"
                  >
                    Material
                  </label>
                  <Input
                    id="item-fabric"
                    type="text"
                    value={draft.fabric}
                    onChange={(event) =>
                      setDraft((previous) => ({
                        ...previous,
                        fabric: event.target.value,
                      }))
                    }
                    placeholder="e.g. 100% cotton denim"
                    autoComplete="off"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="item-fit"
                    className="text-label-md text-on-surface"
                  >
                    Fit
                  </label>
                  <Select
                    id="item-fit"
                    value={draft.fit}
                    onChange={(event) =>
                      setDraft((previous) => ({
                        ...previous,
                        fit: event.target.value,
                      }))
                    }
                  >
                    {fitOptions.map((fit) => (
                      <option key={fit} value={fit}>
                        {fit}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div
                role="group"
                aria-labelledby="measurement-heading"
                aria-describedby={
                  errors.measurements ? "item-measurements-error" : undefined
                }
                className="flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    id="measurement-heading"
                    className="text-label-md text-on-surface"
                  >
                    Garment measurements{" "}
                    <span className="font-normal text-on-surface-variant">
                      (optional)
                    </span>
                  </span>
                  <div
                    role="group"
                    aria-label="Measurement unit"
                    className="inline-flex items-center gap-1 rounded-full border border-outline-variant bg-surface-container-lowest p-1"
                  >
                    {UNITS.map((unit) => {
                      const selected = measurementDraft.unit === unit;
                      return (
                        <button
                          key={unit}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => changeMeasurementUnit(unit)}
                          className={cn(
                            "cursor-pointer rounded-full px-3 py-1 text-label-sm transition-colors duration-[120ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                            selected
                              ? "bg-primary text-on-primary"
                              : "text-on-surface-variant hover:text-on-surface"
                          )}
                        >
                          {unit === "in" ? "Inches" : "Centimetres"}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {MEASUREMENT_FIELDS.map((field) => (
                    <div key={field.key} className="flex flex-col gap-1.5">
                      <label
                        htmlFor={`item-measure-${field.key}`}
                        className="text-label-sm text-on-surface-variant"
                      >
                        {field.label}
                      </label>
                      <div className="relative">
                        <Input
                          id={`item-measure-${field.key}`}
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.1"
                          value={measurementDraft[field.key]}
                          onChange={(event) =>
                            updateMeasurement(field.key, event.target.value)
                          }
                          placeholder="—"
                          className="pr-10 font-mono text-[13px]"
                          aria-invalid={Boolean(errors.measurements)}
                          aria-describedby={
                            errors.measurements
                              ? "item-measurements-error"
                              : undefined
                          }
                        />
                        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-label-sm text-on-surface-variant">
                          {measurementDraft.unit}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {errors.measurements ? (
                  <p
                    id="item-measurements-error"
                    role="alert"
                    className="text-label-sm text-error"
                  >
                    {errors.measurements}
                  </p>
                ) : (
                  <p className="text-label-sm text-on-surface-variant">
                    Measured flat, in the unit selected above. Leave blank if
                    you don&apos;t want to track this piece.
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-notes"
                  className="text-label-md text-on-surface"
                >
                  Personal notes
                </label>
                <Textarea
                  id="item-notes"
                  rows={3}
                  maxLength={280}
                  value={measurementDraft.notes}
                  onChange={(event) =>
                    updateMeasurement("notes", event.target.value)
                  }
                  placeholder="Layers well over waffle henleys and hoodies."
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="item-style-tags"
                  className="text-label-md text-on-surface"
                >
                  Style tags
                </label>
                <Input
                  id="item-style-tags"
                  type="text"
                  value={draft.styleTags}
                  onChange={(event) =>
                    setDraft((previous) => ({
                      ...previous,
                      styleTags: event.target.value,
                    }))
                  }
                  placeholder="Minimalist, Layering"
                  autoComplete="off"
                />
                <p className="text-label-sm text-on-surface-variant">
                  Comma-separated words that describe how you style it.
                </p>
              </div>
            </div>
          </details>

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
