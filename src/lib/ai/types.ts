export interface GarmentAnalysisInput {
  garmentImageUrl?: string;
  tagImageUrl?: string;
  textContext?: string;
}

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
