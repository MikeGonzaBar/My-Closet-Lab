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
import { ITEM_CATEGORIES } from "../../../types/domain";

const OPENAI_CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
const MAX_RETRY_DELAY_MS = 30_000;

export interface OpenAIProviderOptions {
  timeoutMs?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Chat-completions endpoint URL; defaults to OpenAI's. */
  endpoint?: string;
  /** Reported provider identifier; defaults to "openai". */
  providerName?: string;
  /** Human-readable provider label used in safe error messages. */
  label?: string;
}

export class OpenAIProvider implements AIProvider {
  readonly name: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly endpoint: string;
  private readonly label: string;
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
    this.name = options.providerName ?? "openai";
    this.apiKey = apiKey;
    this.model = model;
    this.endpoint = options.endpoint ?? OPENAI_CHAT_COMPLETIONS_URL;
    this.label = options.label ?? "OpenAI";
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
        response = await this.fetchImpl(this.endpoint, {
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
            `${this.label} request timed out after ${this.timeoutMs}ms.`,
            { code: "timeout", retryable: true, cause: error }
          );
        }
        throw new AIProviderError(
          `${this.label} request failed before a response was received.`,
          { code: "network", retryable: true, cause: error }
        );
      }

      if (!response.ok) {
        const status = response.status;
        if (status === 429) {
          throw new AIProviderError(`${this.label} rate limit reached (429).`, {
            code: "rate_limited",
            retryable: true,
            status,
          });
        }
        if (status >= 500) {
          throw new AIProviderError(
            `${this.label} service is unavailable (${status}).`,
            { code: "unavailable", retryable: true, status }
          );
        }
        if (status === 408) {
          throw new AIProviderError(`${this.label} request timed out (408).`, {
            code: "timeout",
            retryable: true,
            status,
          });
        }
        throw new AIProviderError(
          `${this.label} rejected the request (${status}).`,
          { code: "invalid_request", retryable: false, status }
        );
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch (error) {
        if (timedOut) {
          throw new AIProviderError(
            `${this.label} request timed out after ${this.timeoutMs}ms.`,
            { code: "timeout", retryable: true, cause: error }
          );
        }
        throw new AIProviderError(`${this.label} returned an invalid response.`, {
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
          `${this.label} returned an empty response.`,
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
            : new AIProviderError(
                `${this.label} request failed unexpectedly.`,
                {
                  code: "network",
                  retryable: true,
                  cause: error,
                }
              );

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

    throw new AIProviderError(`${this.label} request failed.`, {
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
      throw new AIProviderError(`${this.label} returned malformed JSON.`, {
        code: "invalid_response",
        retryable: false,
        cause: error,
      });
    }
  }

  async analyzeGarment(
    input: GarmentAnalysisInput
  ): Promise<GarmentAnalysisSuggestion> {
    const prompt = `Analyze this garment and return a single JSON object with only these optional keys: name (string), category (one of: ${ITEM_CATEGORIES.join(", ")}), subcategory (string), color (string), brand (string), size (string), fabric (string), care (string), styleCode (string), confidence (number between 0 and 1). Use lowercase category values. Do not add other keys or wrap the JSON in prose. Input: ${JSON.stringify(input)}`;
    return normalizeGarmentAnalysis(
      this.parseJson(await this.complete(prompt))
    );
  }

  async interpretStylingRequest(
    input: StylingRequestInput
  ): Promise<StylingRequestInterpretation> {
    const prompt = `Interpret this styling request and return a single JSON object with only these keys: occasion (string), dressCode (one of: casual, smart-casual, formal), weatherContext (string), styles (string[]), colors (string[]), excludeTerms (string[]), featureItemIds (string[] containing only IDs from availableItemIds). Do not add other keys or wrap the JSON in prose. Input: ${JSON.stringify(input)}`;
    return normalizeStylingRequest(
      this.parseJson(await this.complete(prompt)),
      input.availableItemIds
    );
  }

  async explainOutfit(
    input: OutfitExplanationInput
  ): Promise<OutfitExplanation> {
    const prompt = `Explain this outfit and return a single JSON object with only the key summary (string, at most 1000 characters). Do not add other keys or wrap the JSON in prose. Input: ${JSON.stringify(input)}`;
    return normalizeOutfitExplanation(
      this.parseJson(await this.complete(prompt))
    );
  }
}
