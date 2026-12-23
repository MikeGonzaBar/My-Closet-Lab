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
import { useMockDatabase, useMockStoreHydrated } from "@/data/hooks";
import {
  getSuggestionForCategory,
  SAMPLE_PHOTO_SUGGESTION,
  type ItemSuggestion,
} from "@/features/closet/item-suggestions";
import { closetRepository } from "@/features/closet/repository";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  FORMALITY_LABELS,
  SEASON_LABELS,
  STATUS_META,
} from "@/lib/catalog";
import { createId } from "@/lib/id";
import { readCompressedImage } from "@/lib/image-upload";
import { convertLength } from "@/lib/units";
import { cn, isInlineImageSrc } from "@/lib/utils";
import {
  FORMALITIES,
  ITEM_STATUSES,
  MOCK_USER_ID,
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

type PhotoOrigin = "existing" | "upload" | "sample" | null;

interface PhotoMeta {
  width: number;
  height: number;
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
}

function ItemFormEditor({
  mode,
  item,
  measurement,
  existingImage,
  existingTagImage,
  unitPreference,
}: ItemFormEditorProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tagFileInputRef = useRef<HTMLInputElement>(null);
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const tagObjectUrlRef = useRef<string | null>(null);
  const photoJobRef = useRef(0);
  const tagPhotoJobRef = useRef(0);
  const scanIndexRef = useRef(0);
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
  const [photoUrl, setPhotoUrl] = useState(item?.imageUrl ?? "");
  const [photoAlt, setPhotoAlt] = useState(item?.imageAlt ?? "");
  const [photoOrigin, setPhotoOrigin] = useState<PhotoOrigin>(
    item ? "existing" : null
  );
  const [photoMeta, setPhotoMeta] = useState<PhotoMeta | null>(null);
  const [tagPhotoUrl, setTagPhotoUrl] = useState(
    existingTagImage?.url ?? ""
  );
  const [tagPhotoOrigin, setTagPhotoOrigin] = useState<PhotoOrigin>(
    existingTagImage ? "existing" : null
  );
  const [tagPhotoMeta, setTagPhotoMeta] = useState<PhotoMeta | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isProcessingTagPhoto, setIsProcessingTagPhoto] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [aiState, setAiState] = useState<AiState>({
    status: "idle",
    confidence: null,
  });

  const itemId = item?.id ?? null;
  const backHref = itemId ? `/closet?item=${itemId}` : "/closet";
  const isBusy =
    isProcessingPhoto || isProcessingTagPhoto || isScanning || isSubmitting;
  const hasErrors = Object.values(errors).some(Boolean);

  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) {
        clearTimeout(scanTimerRef.current);
      }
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

  function handleUseSamplePhoto() {
    const sampleUrl = SAMPLE_PHOTO_SUGGESTION.sampleImage;
    if (!sampleUrl) return;
    revokePreviewObjectUrl();
    setPhotoUrl(sampleUrl);
    setPhotoOrigin("sample");
    setPhotoMeta({ width: 896, height: 1200 });
    setPhotoAlt(SAMPLE_PHOTO_SUGGESTION.imageAlt);
    applySuggestion(SAMPLE_PHOTO_SUGGESTION, "applied");
    // The next Re-scan should surface the next preset rather than repeating.
    scanIndexRef.current += 1;
  }

  async function handlePhotoFile(file: File) {
    const jobId = ++photoJobRef.current;
    const previous = {
      url: photoUrl,
      alt: photoAlt,
      origin: photoOrigin,
      meta: photoMeta,
    };

    clearError("photo");
    revokePreviewObjectUrl();
    const previewUrl = URL.createObjectURL(file);
    objectUrlRef.current = previewUrl;
    setPhotoUrl(previewUrl);
    setPhotoAlt("Garment photo preview");
    setPhotoOrigin("upload");
    setPhotoMeta(null);
    setIsProcessingPhoto(true);

    try {
      const processed = await readCompressedImage(file);
      if (jobId !== photoJobRef.current) return;
      revokePreviewObjectUrl();
      setPhotoUrl(processed.dataUrl);
      setPhotoMeta({ width: processed.width, height: processed.height });
      const suggestion = getSuggestionForCategory(
        draft.category,
        scanIndexRef.current
      );
      scanIndexRef.current += 1;
      applySuggestion(suggestion, "applied");
    } catch (error) {
      if (jobId !== photoJobRef.current) return;
      revokePreviewObjectUrl();
      setPhotoUrl(previous.url);
      setPhotoAlt(previous.alt);
      setPhotoOrigin(previous.origin);
      setPhotoMeta(previous.meta);
      setErrors((prev) => ({
        ...prev,
        photo:
          error instanceof Error
            ? error.message
            : "We couldn't read that photo. Try a JPEG, PNG, or WebP.",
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
    const jobId = ++tagPhotoJobRef.current;
    const previous = {
      url: tagPhotoUrl,
      origin: tagPhotoOrigin,
      meta: tagPhotoMeta,
    };

    clearError("tagPhoto");
    revokeTagPreviewObjectUrl();
    const previewUrl = URL.createObjectURL(file);
    tagObjectUrlRef.current = previewUrl;
    setTagPhotoUrl(previewUrl);
    setTagPhotoOrigin("upload");
    setTagPhotoMeta(null);
    setIsProcessingTagPhoto(true);

    try {
      const processed = await readCompressedImage(file, 900);
      if (jobId !== tagPhotoJobRef.current) return;
      revokeTagPreviewObjectUrl();
      setTagPhotoUrl(processed.dataUrl);
      setTagPhotoMeta({ width: processed.width, height: processed.height });
    } catch (error) {
      if (jobId !== tagPhotoJobRef.current) return;
      revokeTagPreviewObjectUrl();
      setTagPhotoUrl(previous.url);
      setTagPhotoOrigin(previous.origin);
      setTagPhotoMeta(previous.meta);
      setErrors((prev) => ({
        ...prev,
        tagPhoto:
          error instanceof Error
            ? error.message
            : "We couldn't read that label photo. Try a JPEG, PNG, or WebP.",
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
    setTagPhotoOrigin(null);
    setTagPhotoMeta(null);
    setIsProcessingTagPhoto(false);
    clearError("tagPhoto");
  }

  function handleRescan() {
    if (!photoUrl || isBusy) return;
    setIsScanning(true);
    setAiState({ status: "scanning", confidence: null });
    if (scanTimerRef.current !== null) {
      clearTimeout(scanTimerRef.current);
    }
    scanTimerRef.current = setTimeout(() => {
      scanTimerRef.current = null;
      const suggestion = getSuggestionForCategory(
        draft.category,
        scanIndexRef.current
      );
      scanIndexRef.current += 1;
      applySuggestion(suggestion, "refreshed");
      setIsScanning(false);
    }, 650);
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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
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
    setIsSubmitting(true);

    const now = new Date().toISOString();
    const savedItemId = item?.id ?? createId("item");
    const trimmedNotes = measurementDraft.notes.trim();
    const hasMeasurementValues = MEASUREMENT_FIELDS.some(
      (field) => parsedMeasurements[field.key] !== null
    );
    const hasAnyMeasurement = hasMeasurementValues || trimmedNotes !== "";

    const nextStatus = draft.status;
    const archivedAt =
      nextStatus === "archived"
        ? item?.status === "archived"
          ? (item.archivedAt ?? now)
          : now
        : null;

    const styleTags = draft.styleTags
      .split(",")
      .map((tag) => tag.trim())
      .filter(
        (tag, index, list) => tag.length > 0 && list.indexOf(tag) === index
      );

    const resolvedPhotoAlt =
      photoAlt.trim() ||
      `Uploaded photo of ${trimmedName || "clothing item"}`;

    const nextItem: WardrobeItem = {
      id: savedItemId,
      userId: MOCK_USER_ID,
      name: trimmedName,
      category: draft.category,
      subcategory: trimmedSubcategory,
      color: trimmedColor,
      brand: trimmedBrand,
      size: trimmedSize,
      fit: draft.fit,
      fabric: draft.fabric.trim(),
      seasons: draft.seasons,
      styleTags,
      formality: draft.formality,
      status: nextStatus,
      imageUrl: photoUrl,
      imageAlt: resolvedPhotoAlt,
      favorite: item?.favorite ?? false,
      wearCount: item?.wearCount ?? 0,
      lastWornAt: item?.lastWornAt ?? null,
      archivedAt,
      createdAt: item?.createdAt ?? now,
      updatedAt: now,
    };

    let nextImage: ItemImage;
    const unchangedExistingPhoto =
      Boolean(item && existingImage) &&
      photoOrigin === "existing" &&
      photoUrl === item?.imageUrl;

    if (unchangedExistingPhoto && existingImage) {
      nextImage = {
        ...existingImage,
        alt: resolvedPhotoAlt,
      };
    } else {
      const storagePath = photoUrl.startsWith("/images/")
        ? photoUrl.replace(/^\/images\//, "")
        : `local/${savedItemId}/primary`;
      nextImage = {
        id: existingImage?.id ?? createId("image"),
        userId: MOCK_USER_ID,
        itemId: savedItemId,
        storagePath,
        url: photoUrl,
        alt: resolvedPhotoAlt,
        isPrimary: true,
        width: photoMeta?.width ?? existingImage?.width ?? 896,
        height: photoMeta?.height ?? existingImage?.height ?? 1200,
        createdAt: existingImage?.createdAt ?? now,
      };
    }

    let nextTagImage: ItemImage | null = null;
    if (tagPhotoUrl) {
      const resolvedTagAlt = `Care label photo for ${
        trimmedName || "clothing item"
      }`;
      const unchangedExistingTag =
        Boolean(existingTagImage) &&
        tagPhotoOrigin === "existing" &&
        tagPhotoUrl === existingTagImage?.url;
      if (unchangedExistingTag && existingTagImage) {
        nextTagImage = { ...existingTagImage, alt: resolvedTagAlt };
      } else {
        const tagStoragePath = tagPhotoUrl.startsWith("/images/")
          ? tagPhotoUrl.replace(/^\/images\//, "")
          : `local/${savedItemId}/tag`;
        nextTagImage = {
          id: existingTagImage?.id ?? createId("image"),
          userId: MOCK_USER_ID,
          itemId: savedItemId,
          storagePath: tagStoragePath,
          url: tagPhotoUrl,
          alt: resolvedTagAlt,
          isPrimary: false,
          width: tagPhotoMeta?.width ?? existingTagImage?.width ?? 900,
          height: tagPhotoMeta?.height ?? existingTagImage?.height ?? 900,
          createdAt: existingTagImage?.createdAt ?? now,
        };
      }
    }

    const nextMeasurement: GarmentMeasurement | null = hasAnyMeasurement
      ? {
          id: measurement?.id ?? createId("garment"),
          userId: MOCK_USER_ID,
          itemId: savedItemId,
          unit: measurementDraft.unit,
          chest: parsedMeasurements.chest,
          waist: parsedMeasurements.waist,
          length: parsedMeasurements.length,
          inseam: parsedMeasurements.inseam,
          sleeve: parsedMeasurements.sleeve,
          shoulder: parsedMeasurements.shoulder,
          notes: trimmedNotes || null,
          createdAt: measurement?.createdAt ?? now,
        }
      : null;

    closetRepository.saveItem(nextItem, {
      image: nextImage,
      tagImage: nextTagImage,
      garmentMeasurement: nextMeasurement,
    });
    router.push(`/closet?item=${savedItemId}`);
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
      "Category, color, fabric, and fit were prefilled by a simulated scan. Every field stays editable below.";
  } else if (aiState.status === "refreshed") {
    aiTitle = "AI suggestions refreshed";
    aiDescription =
      "Fresh demo prefill values are in place. Adjust any field before saving.";
  } else if (item) {
    aiTitle = "Saved details loaded";
    aiDescription =
      "Edit any field, replace the photo, or re-scan to refresh the simulated AI suggestions.";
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
              ? "Review the details of this piece, update its availability, or refresh the photo. Changes save to this browser's mock closet."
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
                  unoptimized={isInlineImageSrc(photoUrl)}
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
                    Preparing photo...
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
                    Upload or snap a clear flat-lay or hanger photo. It stays in
                    this browser for the local prototype.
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
                Photo previews stay on this device.{" "}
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
                    unoptimized={isInlineImageSrc(tagPhotoUrl)}
                    sizes="48px"
                    className="object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-label-md text-on-surface">
                    {isProcessingTagPhoto
                      ? "Preparing label photo..."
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
                    Demo scan · {aiState.confidence}% confidence
                  </span>
                ) : null}
              </div>
              <p className="text-body-md text-on-surface-variant">
                {aiDescription}
              </p>
            </div>
          </section>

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
              Saved locally to this browser for the prototype.
            </p>
            <Link
              href={backHref}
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
          It may have been removed from this browser&apos;s mock closet. Head
          back to My Closet to pick another piece or add a new one.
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

export function ItemForm({ mode, itemId }: ItemFormProps) {
  const db = useMockDatabase();
  const hydrated = useMockStoreHydrated();

  if (!hydrated) {
    return <ItemFormFallback />;
  }

  if (mode === "edit") {
    const item = itemId
      ? (db.wardrobeItems.find((candidate) => candidate.id === itemId) ?? null)
      : null;
    if (!item) {
      return <ItemFormMissing />;
    }
    const measurement =
      db.garmentMeasurements.find((candidate) => candidate.itemId === item.id) ??
      null;
    const existingImage =
      db.itemImages.find(
        (candidate) => candidate.itemId === item.id && candidate.isPrimary
      ) ??
      db.itemImages.find((candidate) => candidate.itemId === item.id) ??
      null;
    const existingTagImage =
      db.itemImages.find(
        (candidate) => candidate.itemId === item.id && !candidate.isPrimary
      ) ?? null;

    return (
      <ItemFormEditor
        key={item.id}
        mode="edit"
        item={item}
        measurement={measurement}
        existingImage={existingImage}
        existingTagImage={existingTagImage}
        unitPreference={db.profile.unitPreference}
      />
    );
  }

  return (
    <ItemFormEditor
      key="create"
      mode="create"
      item={null}
      measurement={null}
      existingImage={null}
      existingTagImage={null}
      unitPreference={db.profile.unitPreference}
    />
  );
}
