import { MOCK_USER_ID } from "@/types/domain";
import type {
  Outfit,
  OutfitConstraints,
  OutfitItem,
  OutfitRole,
  OutfitSource,
  RecommendationBatch,
} from "@/types/domain";

export interface OutfitTemplate {
  title: string;
  score: number;
  reason: string;
  occasion: string;
  weatherSummary: string;
  pieces: ReadonlyArray<{ role: OutfitRole; itemId: string }>;
}

/**
 * Deterministic daily outfit templates used by the UI-first mock repository.
 * Phase 5 replaces this with the scoring engine in `src/lib/recommendations/`.
 */
export const OUTFIT_TEMPLATES: readonly OutfitTemplate[] = [
  {
    title: "Sunlit Indigo & Oatmeal Knit",
    score: 96,
    reason:
      "Warm oatmeal waffle texture softens the raw indigo denim and trucker jacket, while tan suede chukkas ground the palette—warm enough for a crisp morning, easy to unlayer indoors.",
    occasion: "Smart Casual",
    weatherSummary: "58°F Layering",
    pieces: [
      { role: "top", itemId: "item-oatmeal-henley" },
      { role: "bottom", itemId: "item-straight-denim" },
      { role: "outerwear", itemId: "item-indigo-trucker" },
      { role: "footwear", itemId: "item-suede-chukkas" },
    ],
  },
  {
    title: "Rust Flannel & Olive Chinos",
    score: 92,
    reason:
      "Earthy terracotta plaid pairs naturally with washed olive twill and grounded tan suede for an effortless daytime look.",
    occasion: "Weekend Casual",
    weatherSummary: "60°F Crisp",
    pieces: [
      { role: "top", itemId: "item-rust-flannel" },
      { role: "bottom", itemId: "item-olive-chinos" },
      { role: "footwear", itemId: "item-suede-chukkas" },
    ],
  },
  {
    title: "Minimal Navy & Charcoal",
    score: 89,
    reason:
      "Clean monochrome charcoal pleats meet a ribbed navy cardigan for understated warmth without denim.",
    occasion: "Evening Dinner",
    weatherSummary: "54°F Cool",
    pieces: [
      { role: "top", itemId: "item-navy-cardigan" },
      { role: "bottom", itemId: "item-charcoal-trousers" },
      { role: "footwear", itemId: "item-suede-chukkas" },
    ],
  },
  {
    title: "Oatmeal & Charcoal Ease",
    score: 87,
    reason:
      "Oatmeal waffle knit softens charcoal pleats, with the indigo trucker adding just enough structure for a gallery afternoon.",
    occasion: "Gallery & Coffee",
    weatherSummary: "58°F Partly Cloudy",
    pieces: [
      { role: "top", itemId: "item-oatmeal-henley" },
      { role: "bottom", itemId: "item-charcoal-trousers" },
      { role: "outerwear", itemId: "item-indigo-trucker" },
      { role: "footwear", itemId: "item-suede-chukkas" },
    ],
  },
  {
    title: "Flannel & Indigo Weekend",
    score: 84,
    reason:
      "Warm plaid and relaxed indigo denim feel broken-in together, finished with suede chukkas for an easy weekend pair.",
    occasion: "Weekend Casual",
    weatherSummary: "59°F Breezy",
    pieces: [
      { role: "top", itemId: "item-rust-flannel" },
      { role: "bottom", itemId: "item-straight-denim" },
      { role: "footwear", itemId: "item-suede-chukkas" },
    ],
  },
];

export function rotateOutfitTemplates(rotation: number): OutfitTemplate[] {
  const count = OUTFIT_TEMPLATES.length;
  const offset = ((rotation % count) + count) % count;
  return [
    ...OUTFIT_TEMPLATES.slice(offset),
    ...OUTFIT_TEMPLATES.slice(0, offset),
  ];
}

export interface CreateBatchRecordsInput {
  batchId: string;
  localDate: string;
  source: OutfitSource;
  now: string;
  rotation?: number;
  prompt?: string | null;
  constraints?: OutfitConstraints | null;
}

export interface BatchRecords {
  batch: RecommendationBatch;
  outfits: Outfit[];
  outfitItems: OutfitItem[];
}

/**
 * Builds a complete batch (outfits + join rows) from static templates. The
 * batch id prefix makes every generated outfit/item id deterministic.
 */
export function createBatchRecords({
  batchId,
  localDate,
  source,
  now,
  rotation = 0,
  prompt = null,
  constraints = null,
}: CreateBatchRecordsInput): BatchRecords {
  const templates = rotateOutfitTemplates(rotation);

  const batch: RecommendationBatch = {
    id: batchId,
    userId: MOCK_USER_ID,
    localDate,
    source,
    prompt,
    constraints,
    createdAt: now,
  };

  const outfits: Outfit[] = templates.map((template, index) => ({
    id: `${batchId}-outfit-${index + 1}`,
    userId: MOCK_USER_ID,
    batchId,
    title: template.title,
    score: template.score,
    reason: template.reason,
    occasion: template.occasion,
    weatherSummary: template.weatherSummary,
    source,
    isSaved: false,
    wornAt: null,
    createdAt: now,
  }));

  const outfitItems: OutfitItem[] = outfits.flatMap((outfit, index) =>
    templates[index].pieces.map((piece, pieceIndex) => ({
      id: `${outfit.id}-${piece.role}`,
      userId: MOCK_USER_ID,
      outfitId: outfit.id,
      itemId: piece.itemId,
      role: piece.role,
      sortOrder: pieceIndex,
    }))
  );

  return { batch, outfits, outfitItems };
}
