import type {
  Outfit,
  OutfitItem,
  RecommendationBatch,
  WardrobeItem,
} from "@/types/domain";

export type OutfitReaction = "like" | "dislike" | null;

export interface OutfitPieceView {
  row: OutfitItem;
  item: WardrobeItem;
  roleLabel: string;
}

export interface OutfitView {
  outfit: Outfit;
  pieces: OutfitPieceView[];
  reaction: OutfitReaction;
  isSaved: boolean;
  isWornToday: boolean;
  /** False when a piece was archived or moved to laundry after generation. */
  isFullyAvailable: boolean;
}

export interface DailyOutfitsView {
  batch: RecommendationBatch;
  outfits: OutfitView[];
}
