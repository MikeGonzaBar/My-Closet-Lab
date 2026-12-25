import {
  normalizeGarmentAnalysis,
  normalizeOutfitExplanation,
  normalizeStylingRequest,
} from "../normalize";
import type {
  AIProvider,
  GarmentAnalysisInput,
  GarmentAnalysisSuggestion,
  OutfitExplanation,
  OutfitExplanationInput,
  StylingRequestInterpretation,
  StylingRequestInput,
} from "../types";

export class MockAIProvider implements AIProvider {
  readonly name = "mock";

  async analyzeGarment(
    input: GarmentAnalysisInput
  ): Promise<GarmentAnalysisSuggestion> {
    return normalizeGarmentAnalysis({
      requiresReview: true,
      confidence: 0.5,
      ...(input.textContext ? { name: input.textContext } : {}),
    });
  }

  async interpretStylingRequest(
    input: StylingRequestInput
  ): Promise<StylingRequestInterpretation> {
    const prompt = input.prompt.toLowerCase();
    return normalizeStylingRequest(
      {
        styles: prompt.includes("minimal") ? ["Minimalist"] : [],
        colors: [],
        excludeTerms: prompt.includes("no denim") ? ["denim"] : [],
        featureItemIds: [],
        requiresReview: true,
      },
      input.availableItemIds
    );
  }

  async explainOutfit(
    input: OutfitExplanationInput
  ): Promise<OutfitExplanation> {
    return normalizeOutfitExplanation({
      summary: `${input.outfitTitle} combines ${input.pieceNames.join(", ")} for ${input.occasion ?? "the requested occasion"}.`,
      requiresReview: true,
    });
  }
}
