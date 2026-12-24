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
    return {
      requiresReview: true,
      confidence: 0.5,
      ...(input.textContext ? { name: input.textContext } : {}),
    };
  }

  async interpretStylingRequest(
    input: StylingRequestInput
  ): Promise<StylingRequestInterpretation> {
    const prompt = input.prompt.toLowerCase();
    return {
      styles: prompt.includes("minimal") ? ["Minimalist"] : [],
      colors: [],
      excludeTerms: prompt.includes("no denim") ? ["denim"] : [],
      featureItemIds: [],
      requiresReview: true,
    };
  }

  async explainOutfit(
    input: OutfitExplanationInput
  ): Promise<OutfitExplanation> {
    return {
      summary: `${input.outfitTitle} combines ${input.pieceNames.join(", ")} for ${input.occasion ?? "the requested occasion"}.`,
      requiresReview: true,
    };
  }
}
