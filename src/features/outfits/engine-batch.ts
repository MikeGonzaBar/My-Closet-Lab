import {
  DEFAULT_CUSTOM_WEATHER_SUMMARY,
  DEFAULT_DAILY_WEATHER_SUMMARY,
} from "@/features/weather/format";
import { CATEGORY_TO_ROLE } from "@/lib/catalog";
import { generateCandidates } from "@/lib/recommendations/engine";
import type { CandidateOutfit, EngineState } from "@/lib/recommendations/types";
import type {
  BodyMeasurement,
  ItemCategory,
  ItemEvent,
  Outfit,
  OutfitConstraints,
  OutfitFeedback,
  OutfitItem,
  OutfitRole,
  OutfitSource,
  RecommendationBatch,
  StylePreferences,
  WardrobeItem,
} from "@/types/domain";
import { isItemExcludedByConstraints } from "./request-constraints";

/** Engine inputs loaded from the live wardrobe/history tables. */
export interface EngineBatchInput {
  wardrobeItems: WardrobeItem[];
  bodyMeasurements: BodyMeasurement[];
  preferences: StylePreferences;
  outfits: Outfit[];
  outfitFeedback: OutfitFeedback[];
  itemEvents: ItemEvent[];
}

export interface BatchRecords {
  batch: RecommendationBatch;
  outfits: Outfit[];
  outfitItems: OutfitItem[];
}

export interface CreateEngineBatchRecordsInput {
  input: EngineBatchInput;
  batchId: string;
  localDate: string;
  now: string;
  source: OutfitSource;
  prompt?: string | null;
  constraints?: OutfitConstraints | null;
  /** User id to stamp on created rows. */
  userId: string;
  /**
   * Optional id factory for outfit / outfit_item primary keys. Live API passes
   * a UUID factory so rows satisfy Postgres uuid columns; tests may omit it to
   * keep readable composite ids.
   */
  idFactory?: () => string;
  /** Skips the leading ranked outfits so "another batch" visibly rotates. */
  offset?: number;
  limit?: number;
}

const PIECE_ORDER: readonly OutfitRole[] = [
  "one_piece",
  "top",
  "base_layer",
  "bottom",
  "outerwear",
  "footwear",
  "accessory",
];

function capitalizeWords(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function shortItemName(item: WardrobeItem): string {
  const descriptor = `${item.color} ${item.subcategory}`.trim();
  return capitalizeWords(descriptor || item.name);
}

function formatNameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

function buildTitle(candidate: CandidateOutfit): string {
  const byCategory = (category: ItemCategory) =>
    candidate.items.find((item) => item.category === category);

  const onePiece = byCategory("one-piece");
  if (onePiece) return shortItemName(onePiece);

  const anchors = [byCategory("tops"), byCategory("bottoms")]
    .filter((item): item is WardrobeItem => Boolean(item))
    .map(shortItemName);
  const outerwear = byCategory("outerwear");
  const baseTitle =
    anchors.length > 0
      ? anchors.join(" & ")
      : candidate.items.slice(0, 2).map(shortItemName).join(" & ");
  return outerwear
    ? `${shortItemName(outerwear)} over ${baseTitle}`
    : baseTitle || "Wardrobe Edit";
}

function candidateUsedRelaxation(
  candidate: CandidateOutfit,
  constraints: OutfitConstraints | null | undefined
): boolean {
  if (!constraints) return false;
  if (
    candidate.items.some((item) =>
      isItemExcludedByConstraints(item, constraints)
    )
  ) {
    return true;
  }
  return (constraints.featureItemIds ?? []).some(
    (featureId) => !candidate.items.some((item) => item.id === featureId)
  );
}

function buildReason(
  candidate: CandidateOutfit,
  constraints: OutfitConstraints | null | undefined
): string {
  const parts: string[] = [];
  const occasion = constraints?.occasion?.trim();
  if (occasion) parts.push(`for ${occasion.toLowerCase()}`);
  const styles = constraints?.styles ?? [];
  if (styles.length > 0) {
    parts.push(`with a ${styles.join(" / ").toLowerCase()} feel`);
  }
  const context = parts.length > 0 ? ` ${parts.join(" ")}` : "";
  const pieceList = formatNameList(candidate.items.map((item) => item.name));

  let reason = `Built from ready-to-wear pieces${context}: ${pieceList}.`;
  if (candidate.isOnePieceVariant) {
    reason += " The one-piece silhouette keeps the look simple.";
  }
  if (candidateUsedRelaxation(candidate, constraints)) {
    reason +=
      " Some preferences were relaxed to keep a complete outfit available.";
  }
  return reason;
}

function toEngineConstraints(
  constraints: OutfitConstraints | null | undefined
): EngineState["constraints"] {
  return {
    occasion: constraints?.occasion ?? "",
    dressCode: constraints?.dressCode ?? "",
    weatherContext: constraints?.weatherContext ?? "",
    excludeTerms: [...(constraints?.excludeTerms ?? [])],
    excludeCategories: [...(constraints?.excludeCategories ?? [])],
    styles: [...(constraints?.styles ?? [])],
    colors: [...(constraints?.colors ?? [])],
    featureItemIds: [...(constraints?.featureItemIds ?? [])],
  };
}

/**
 * Builds a complete batch with the recommendation engine. Pure: it reads the
 * engine input snapshot but writes nothing, so the caller controls persistence.
 */
export function createEngineBatchRecords({
  input,
  batchId,
  localDate,
  now,
  source,
  prompt = null,
  constraints = null,
  userId,
  idFactory,
  offset = 0,
  limit = 5,
}: CreateEngineBatchRecordsInput): BatchRecords {
  const batch: RecommendationBatch = {
    id: batchId,
    userId,
    localDate,
    source,
    prompt,
    constraints,
    createdAt: now,
  };

  const state: EngineState = {
    now,
    wardrobeItems: input.wardrobeItems,
    bodyMeasurements: input.bodyMeasurements,
    stylePreferences: input.preferences,
    history: {
      outfits: input.outfits,
      feedback: input.outfitFeedback,
      events: input.itemEvents,
    },
    constraints: toEngineConstraints(constraints),
  };

  const candidates = generateCandidates(state, { limit, offset });
  if (candidates.length === 0) {
    return { batch, outfits: [], outfitItems: [] };
  }

  const occasion = constraints?.occasion?.trim()
    ? constraints.occasion.trim()
    : source === "daily"
      ? "Daily Rotation"
      : "Custom Request";
  const weatherSummary = constraints?.weatherContext?.trim()
    ? constraints.weatherContext.trim()
    : source === "daily"
      ? DEFAULT_DAILY_WEATHER_SUMMARY
      : DEFAULT_CUSTOM_WEATHER_SUMMARY;

  const outfits: Outfit[] = [];
  const outfitItems: OutfitItem[] = [];

  candidates.forEach((candidate, index) => {
    const outfitId = idFactory
      ? idFactory()
      : `${batchId}-outfit-${index + 1}`;
    outfits.push({
      id: outfitId,
      userId,
      batchId,
      title: buildTitle(candidate),
      score: candidate.score,
      reason: buildReason(candidate, constraints),
      occasion,
      weatherSummary,
      source,
      isSaved: false,
      wornAt: null,
      createdAt: now,
    });

    const orderedPieces = [...candidate.items].sort(
      (a, b) =>
        PIECE_ORDER.indexOf(CATEGORY_TO_ROLE[a.category]) -
        PIECE_ORDER.indexOf(CATEGORY_TO_ROLE[b.category])
    );
    orderedPieces.forEach((item, pieceIndex) => {
      const role = CATEGORY_TO_ROLE[item.category];
      outfitItems.push({
        id: idFactory ? idFactory() : `${outfitId}-${role}`,
        userId,
        outfitId,
        itemId: item.id,
        role,
        sortOrder: pieceIndex,
      });
    });
  });

  return { batch, outfits, outfitItems };
}
