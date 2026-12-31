export type FieldSource = "garmentPhoto" | "careLabel" | "conflict" | "unknown";

export interface FieldConfidence {
  /** Field-level confidence estimate (0-1). Not a calibrated probability. */
  confidence: number;
  /** Which image contributed this value. */
  source: FieldSource;
}

/** A garment analysis suggestion with optional field-level provenance. */
export interface GarmentAnalysisSuggestion {
  name?: string;
  category?: string;
  subcategory?: string;
  color?: string;
  brand?: string;
  size?: string;
  fabric?: string;
  care?: string;
  styleCode?: string;
  confidence?: number;
  requiresReview: boolean;
  /** Which source each field came from (garmentPhoto | careLabel | conflict | unknown). */
  sources?: Record<string, FieldSource>;
  /** Per-field confidence estimates (0-1). Missing fields have no entry. */
  confidences?: Record<string, number>;
  /** Fields where the two images disagreed, with preferred source flagged. */
  conflicts?: Array<{
    field: string;
    values: string[];
    sources: FieldSource[];
    preferredSource: FieldSource;
    requiresReview: boolean;
  }>;
}

export interface GarmentAnalysisInput {
  garmentImageUrl?: string;
  tagImageUrl?: string;
  garmentImageData?: string;
  tagImageData?: string;
  textContext?: string;
}

export interface StylingRequestInput {
  prompt: string;
  availableItemIds?: string[];
}

export interface StylingRequestInterpretation {
  occasion?: string;
  dressCode?: string;
  weatherContext?: string;
  styles: string[];
  colors: string[];
  excludeTerms: string[];
  featureItemIds: string[];
  requiresReview: boolean;
}

export interface OutfitExplanationInput {
  outfitTitle: string;
  occasion?: string;
  pieceNames: string[];
  constraints?: Record<string, unknown>;
}

export interface OutfitExplanation {
  summary: string;
  requiresReview: boolean;
}

export interface AIProvider {
  name: string;
  analyzeGarment(
    input: GarmentAnalysisInput
  ): Promise<GarmentAnalysisSuggestion>;
  interpretStylingRequest(
    input: StylingRequestInput
  ): Promise<StylingRequestInterpretation>;
  explainOutfit(input: OutfitExplanationInput): Promise<OutfitExplanation>;
}

export interface AIProviderResult<T> {
  provider: string;
  output: T;
  editable: true;
}
