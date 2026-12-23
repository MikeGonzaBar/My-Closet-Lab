import { OUTFIT_TEMPLATES, type OutfitTemplate } from "@/data/outfit-templates";
import { CATEGORY_TO_ROLE } from "@/lib/catalog";
import {
  MOCK_USER_ID,
  type Outfit,
  type OutfitConstraints,
  type OutfitItem,
  type OutfitRole,
  type RecommendationBatch,
  type WardrobeItem,
} from "@/types/domain";
import { isItemExcludedByConstraints } from "./request-constraints";

interface ResolvedPiece {
  role: OutfitRole;
  item: WardrobeItem;
}

interface CandidateOutfit {
  template: OutfitTemplate;
  templateIndex: number;
  pieces: ResolvedPiece[];
  swapped: boolean;
  score: number;
}

export interface CreateCustomBatchRecordsInput {
  batchId: string;
  localDate: string;
  now: string;
  prompt: string;
  constraints: OutfitConstraints;
  items: readonly WardrobeItem[];
}

export interface CustomBatchRecords {
  batch: RecommendationBatch;
  outfits: Outfit[];
  outfitItems: OutfitItem[];
}

const COLOR_ALIASES: Record<string, readonly string[]> = {
  Charcoal: ["charcoal", "gray", "grey"],
  Navy: ["navy", "indigo", "blue"],
  Black: ["black"],
  Olive: ["olive"],
  Terracotta: ["terracotta", "rust"],
  Oatmeal: ["oatmeal", "cream"],
  Tan: ["tan", "brown", "camel"],
  Indigo: ["indigo", "navy", "blue"],
};

function styleMatches(piece: ResolvedPiece, style: string): boolean {
  const tags = piece.item.styleTags.join(" ").toLowerCase();
  const normalized = style.toLowerCase();
  switch (style) {
    case "Minimalist":
      return tags.includes("minimalist");
    case "Relaxed":
      return (
        piece.item.fit.toLowerCase().includes("relaxed") ||
        tags.includes("weekend casual")
      );
    case "Layered":
      return piece.role === "outerwear" || tags.includes("layering");
    case "Heritage":
      return tags.includes("heritage") || tags.includes("workwear");
    default:
      return tags.includes(normalized);
  }
}

function colorMatches(item: WardrobeItem, color: string): boolean {
  const aliases = COLOR_ALIASES[color] ?? [color.toLowerCase()];
  const itemColor = item.color.toLowerCase();
  return aliases.some((alias) => itemColor.includes(alias));
}

function occasionMatches(template: OutfitTemplate, occasion: string): boolean {
  const value = template.occasion.toLowerCase();
  switch (occasion) {
    case "Dinner / Evening":
      return value.includes("evening") || value.includes("dinner");
    case "Work / Studio":
      return value.includes("work") || value.includes("studio");
    case "Weekend Casual":
      return (
        value.includes("weekend") ||
        value.includes("coffee") ||
        value.includes("gallery")
      );
    case "Travel":
      return value.includes("travel") || value.includes("commute");
    default:
      return false;
  }
}

function dressCodeMatches(template: OutfitTemplate, dressCode: string): boolean {
  const value = template.occasion.toLowerCase();
  switch (dressCode) {
    case "Casual":
      return (
        value.includes("weekend") ||
        value.includes("coffee") ||
        value.includes("gallery")
      );
    case "Smart Casual":
      return value.includes("smart casual") || value.includes("evening");
    case "Business Casual":
      return value.includes("studio") || value.includes("smart casual");
    default:
      return false;
  }
}

function scoreCandidate(
  template: OutfitTemplate,
  pieces: readonly ResolvedPiece[],
  constraints: OutfitConstraints
): number {
  let score = template.score;
  const styles = constraints.styles ?? [];
  const colors = constraints.colors ?? [];

  for (const piece of pieces) {
    for (const style of styles) {
      if (styleMatches(piece, style)) score += 2;
    }
    for (const color of colors) {
      if (colorMatches(piece.item, color)) score += 2;
    }
  }
  if (
    constraints.occasion &&
    occasionMatches(template, constraints.occasion)
  ) {
    score += 3;
  }
  if (
    constraints.dressCode &&
    dressCodeMatches(template, constraints.dressCode)
  ) {
    score += 2;
  }
  return Math.max(60, Math.min(99, Math.round(score)));
}

function resolveCandidate(
  template: OutfitTemplate,
  templateIndex: number,
  itemById: ReadonlyMap<string, WardrobeItem>,
  constraints: OutfitConstraints,
  featureItems: readonly WardrobeItem[]
): CandidateOutfit | null {
  const pieces = template.pieces.map((piece) => ({
    role: piece.role,
    itemId: piece.itemId,
  }));
  let swapped = false;

  for (const featureItem of featureItems) {
    const role = CATEGORY_TO_ROLE[featureItem.category];

    if (role === "one_piece") {
      const hadSeparates = pieces.some(
        (piece) => piece.role === "top" || piece.role === "bottom"
      );
      if (hadSeparates) {
        swapped = true;
        for (let index = pieces.length - 1; index >= 0; index -= 1) {
          if (pieces[index].role === "top" || pieces[index].role === "bottom") {
            pieces.splice(index, 1);
          }
        }
      }
      const existing = pieces.find((piece) => piece.role === "one_piece");
      if (existing) {
        if (existing.itemId !== featureItem.id) {
          existing.itemId = featureItem.id;
          swapped = true;
        }
      } else {
        pieces.unshift({ role: "one_piece", itemId: featureItem.id });
        swapped = true;
      }
      continue;
    }

    const existing = pieces.find((piece) => piece.role === role);
    if (existing) {
      if (existing.itemId !== featureItem.id) {
        existing.itemId = featureItem.id;
        swapped = true;
      }
    } else {
      pieces.push({ role, itemId: featureItem.id });
      swapped = true;
    }
  }

  const resolved: ResolvedPiece[] = [];
  const seenItemIds = new Set<string>();
  for (const piece of pieces) {
    const item = itemById.get(piece.itemId);
    if (!item || item.status !== "available") return null;
    if (seenItemIds.has(item.id)) return null;
    if (isItemExcludedByConstraints(item, constraints)) return null;
    seenItemIds.add(item.id);
    resolved.push({ role: piece.role, item });
  }
  if (resolved.length < 2) return null;
  if (!featureItems.every((feature) => seenItemIds.has(feature.id))) {
    return null;
  }

  return {
    template,
    templateIndex,
    pieces: resolved,
    swapped,
    score: scoreCandidate(template, resolved, constraints),
  };
}

function formatNameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`;
}

/**
 * Builds a custom batch from the deterministic outfit templates:
 * 1. Validates every piece is available and respects hard exclusions.
 * 2. Adapts templates to include explicitly featured items.
 * 3. Re-scores against requested styles, colors, occasion, and dress code.
 *
 * Phase 5 replaces this with the full combinatorial engine.
 */
export function createCustomBatchRecords({
  batchId,
  localDate,
  now,
  prompt,
  constraints,
  items,
}: CreateCustomBatchRecordsInput): CustomBatchRecords {
  const batch: RecommendationBatch = {
    id: batchId,
    userId: MOCK_USER_ID,
    localDate,
    source: "custom",
    prompt,
    constraints,
    createdAt: now,
  };

  const emptyResult: CustomBatchRecords = {
    batch,
    outfits: [],
    outfitItems: [],
  };

  const itemById = new Map(items.map((item) => [item.id, item]));
  const featureItemIds = constraints.featureItemIds ?? [];
  const featureItems: WardrobeItem[] = [];
  for (const itemId of featureItemIds) {
    const item = itemById.get(itemId);
    if (!item || item.status !== "available") return emptyResult;
    featureItems.push(item);
  }
  const featureRoles = featureItems.map(
    (item) => CATEGORY_TO_ROLE[item.category]
  );
  if (new Set(featureRoles).size !== featureRoles.length) {
    // Two featured pieces can't share one outfit slot (e.g. two tops).
    return emptyResult;
  }

  const candidates: CandidateOutfit[] = [];
  OUTFIT_TEMPLATES.forEach((template, index) => {
    const candidate = resolveCandidate(
      template,
      index,
      itemById,
      constraints,
      featureItems
    );
    if (candidate) candidates.push(candidate);
  });

  candidates.sort(
    (a, b) => b.score - a.score || a.templateIndex - b.templateIndex
  );
  const selected = candidates.slice(0, 5);
  const featuredIds = new Set(featureItems.map((item) => item.id));

  const outfits: Outfit[] = [];
  const outfitItems: OutfitItem[] = [];

  selected.forEach((candidate, index) => {
    const outfitId = `${batchId}-outfit-${index + 1}`;
    let title = candidate.template.title;
    let reason = candidate.template.reason;

    if (candidate.swapped) {
      const anchors = featureItems.map((item) => item.name);
      const companions = candidate.pieces
        .filter((piece) => !featuredIds.has(piece.item.id))
        .map((piece) => piece.item.name);
      const occasionLabel =
        constraints.occasion ?? candidate.template.occasion;
      title = `Styled around ${anchors.join(" & ")}`;
      reason =
        companions.length > 0
          ? `${formatNameList(anchors)} anchors this look, paired with ${formatNameList(companions)} for ${occasionLabel.toLowerCase()}. Every piece is ready to wear from your closet.`
          : `${formatNameList(anchors)} anchors this look for ${occasionLabel.toLowerCase()}, built only from pieces that are ready to wear in your closet.`;
    }

    outfits.push({
      id: outfitId,
      userId: MOCK_USER_ID,
      batchId,
      title,
      score: candidate.score,
      reason,
      occasion: constraints.occasion ?? candidate.template.occasion,
      weatherSummary:
        constraints.weatherContext ?? candidate.template.weatherSummary,
      source: "custom",
      isSaved: false,
      wornAt: null,
      createdAt: now,
    });

    candidate.pieces.forEach((piece, pieceIndex) => {
      outfitItems.push({
        id: `${outfitId}-${piece.role}`,
        userId: MOCK_USER_ID,
        outfitId,
        itemId: piece.item.id,
        role: piece.role,
        sortOrder: pieceIndex,
      });
    });
  });

  return { batch, outfits, outfitItems };
}
