import {
  garmentAnalysisSuggestionSchema,
  outfitExplanationSchema,
  stylingRequestInterpretationSchema,
} from "../schemas";
import type {
  AIProvider,
  GarmentAnalysisInput,
  GarmentAnalysisSuggestion,
  OutfitExplanation,
  OutfitExplanationInput,
  StylingRequestInterpretation,
  StylingRequestInput,
} from "../types";

export class OpenAIProvider implements AIProvider {
  readonly name = "openai";

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly timeoutMs = 20_000
  ) {}

  private async complete(prompt: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                "Return only valid JSON. Every result is advisory and requires human review.",
            },
            { role: "user", content: prompt },
          ],
        }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`OpenAI request failed (${response.status})`);
      const payload = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = payload.choices?.[0]?.message?.content;
      if (!content) throw new Error("OpenAI returned no content");
      return content;
    } finally {
      clearTimeout(timer);
    }
  }

  private parseJson(content: string): unknown {
    return JSON.parse(content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, ""));
  }

  async analyzeGarment(
    input: GarmentAnalysisInput
  ): Promise<GarmentAnalysisSuggestion> {
    const output = garmentAnalysisSuggestionSchema.parse(
      this.parseJson(
        await this.complete(
          `Analyze this garment and return editable suggestion fields: ${JSON.stringify(input)}`
        )
      )
    );
    return { ...output, requiresReview: true };
  }

  async interpretStylingRequest(
    input: StylingRequestInput
  ): Promise<StylingRequestInterpretation> {
    const output = stylingRequestInterpretationSchema.parse(
      this.parseJson(
        await this.complete(
          `Interpret this styling request and return editable constraints: ${JSON.stringify(input)}`
        )
      )
    );
    return { ...output, requiresReview: true };
  }

  async explainOutfit(
    input: OutfitExplanationInput
  ): Promise<OutfitExplanation> {
    const output = outfitExplanationSchema.parse(
      this.parseJson(
        await this.complete(
          `Explain this outfit and return editable text: ${JSON.stringify(input)}`
        )
      )
    );
    return { ...output, requiresReview: true };
  }
}
