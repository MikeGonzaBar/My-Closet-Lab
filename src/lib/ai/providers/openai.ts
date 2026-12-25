import "server-only";

import {
  AI_DEFAULTS,
  normalizeIntegerOption,
} from "../config";
import { AIProviderError } from "../errors";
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

const OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
const MAX_RETRY_DELAY_MS = 30_000;

export interface OpenAIProviderOptions {
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class OpenAIProvider implements AIProvider {
  readonly name = "openai";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    apiKey: string,
    model: string,
    options: OpenAIProviderOptions = {}
  ) {
    this.apiKey = apiKey;
    this.model = model;
    this.timeoutMs = normalizeIntegerOption(
      options.timeoutMs,
      AI_DEFAULTS.timeoutMs,
      1
    );
    this.maxRetries = normalizeIntegerOption(
      options.maxRetries,
      AI_DEFAULTS.maxRetries,
      0
    );
    this.retryBaseDelayMs = normalizeIntegerOption(
      options.retryBaseDelayMs,
      AI_DEFAULTS.retryBaseDelayMs,
      0
    );
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep =
      options.sleep ??
      ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  }

  private async completeOnce(prompt: string): Promise<string> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      let response: Response;
      try {
        response = await this.fetchImpl(OPENAI_CHAT_COMPLETIONS_URL, {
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
      } catch (error) {
        if (timedOut) {
          throw new AIProviderError(
            `OpenAI request timed out after ${this.timeoutMs}ms.`,
            { code: "timeout", retryable: true, cause: error }
          );
        }
        throw new AIProviderError(
          "OpenAI request failed before a response was received.",
          { code: "network", retryable: true, cause: error }
        );
      }

      if (!response.ok) {
        const status = response.status;
        if (status === 429) {
          throw new AIProviderError("OpenAI rate limit reached (429).", {
            code: "rate_limited",
            retryable: true,
            status,
          });
        }
        if (status >= 500) {
          throw new AIProviderError(
            `OpenAI service is unavailable (${status}).`,
            { code: "unavailable", retryable: true, status }
          );
        }
        if (status === 408) {
          throw new AIProviderError("OpenAI request timed out (408).", {
            code: "timeout",
            retryable: true,
            status,
          });
        }
        throw new AIProviderError(
          `OpenAI rejected the request (${status}).`,
          { code: "invalid_request", retryable: false, status }
        );
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        if (timedOut) {
          throw new AIProviderError(
            `OpenAI request timed out after ${this.timeoutMs}ms.`,
            { code: "timeout", retryable: true, cause: error }
          );
        }
        throw new AIProviderError("OpenAI returned an invalid response.", {
          code: "invalid_response",
          retryable: false,
          cause: error,
        });
      }

      const choices = (payload as { choices?: unknown } | null)?.choices;
      const firstChoice = Array.isArray(choices) ? choices[0] : undefined;
      const content =
        firstChoice && typeof firstChoice === "object"
          ? (firstChoice as { message?: { content?: unknown } }).message
              ?.content
          : undefined;
      if (typeof content !== "string" || content.trim() === "") {
        throw new AIProviderError(
          "OpenAI returned an empty response.",
          { code: "invalid_response", retryable: false }
        );
      }
      return content;
    } finally {
      clearTimeout(timer);
    }
  }

  private async complete(prompt: string): Promise<string> {
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await this.completeOnce(prompt);
      } catch (error) {
        const providerError =
          error instanceof AIProviderError
            ? error
            : new AIProviderError("OpenAI request failed unexpectedly.", {
                code: "network",
                retryable: true,
                cause: error,
              });

        if (!providerError.retryable || attempt >= this.maxRetries) {
          throw providerError;
        }

        const delay = Math.min(
          this.retryBaseDelayMs * 2 ** attempt,
          MAX_RETRY_DELAY_MS
        );
        await this.sleep(delay);
      }
    }

    throw new AIProviderError("OpenAI request failed.", {
      code: "unavailable",
      retryable: false,
    });
  }

  private parseJson(content: string): unknown {
    try {
      return JSON.parse(
        content.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")
      );
    } catch (error) {
      throw new AIProviderError("OpenAI returned malformed JSON.", {
        code: "invalid_response",
        retryable: false,
        cause: error,
      });
    }
  }

  async analyzeGarment(
    input: GarmentAnalysisInput
  ): Promise<GarmentAnalysisSuggestion> {
    return normalizeGarmentAnalysis(
      this.parseJson(
        await this.complete(
          `Analyze this garment and return editable suggestion fields: ${JSON.stringify(input)}`
        )
      )
    );
  }

  async interpretStylingRequest(
    input: StylingRequestInput
  ): Promise<StylingRequestInterpretation> {
    return normalizeStylingRequest(
      this.parseJson(
        await this.complete(
          `Interpret this styling request and return editable constraints: ${JSON.stringify(input)}`
        )
      ),
      input.availableItemIds
    );
  }

  async explainOutfit(
    input: OutfitExplanationInput
  ): Promise<OutfitExplanation> {
    return normalizeOutfitExplanation(
      this.parseJson(
        await this.complete(
          `Explain this outfit and return editable text: ${JSON.stringify(input)}`
        )
      )
    );
  }
}
