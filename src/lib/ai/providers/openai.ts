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

/** Maximum base64 characters per image sent to the model (~1.5MB source image). */
const MAX_IMAGE_BASE64_CHARS = 2_000_000;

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

type ImageContentBlock = {
  type: "image_url";
  image_url: { url: string; detail?: "low" | "high" };
};

type TextContentBlock = { type: "text"; text: string };

type UserContent = string | Array<TextContentBlock | ImageContentBlock>;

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

  private async resolveImageDataUrl(
    imageUrl: string
  ): Promise<string | undefined> {
    if (!imageUrl) return undefined;
    if (imageUrl.startsWith("data:")) {
      const comma = imageUrl.indexOf(",");
      if (comma === -1) return undefined;
      const base64 = imageUrl.slice(comma + 1);
      if (base64.length > MAX_IMAGE_BASE64_CHARS) return undefined;
      return imageUrl;
    }
    try {
      const url = new URL(imageUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") {
        return undefined;
      }
      const response = await this.fetchImpl(imageUrl, {
        headers: { Accept: "image/*" },
      });
      if (!response.ok || !response.body) return undefined;
      const arrayBuffer = await response.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      const base64 = btoa(String.fromCharCode(...bytes));
      const contentType =
        response.headers.get("content-type") ?? "image/jpeg";
      return `data:${contentType};base64,${base64}`;
    } catch {
      return undefined;
    }
  }

  private async completeOnce(
    prompt: string
  ): Promise<string> {
    return this.completeWithContent(prompt as string);
  }

  private async completeWithContent(
    userContent: UserContent
  ): Promise<string> {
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
              { role: "user", content: userContent },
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

  private async completeWithRetry(
    userContent: UserContent
  ): Promise<string> {
    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      try {
        return await this.completeWithContent(userContent);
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
    // Build multimodal content blocks: image data URLs + text context
    const imageBlocks: ImageContentBlock[] = [];
    const textBlocks: TextContentBlock[] = [];

    // Add garment image if provided as data URL
    if (input.garmentImageData) {
      imageBlocks.push({
        type: "image_url",
        image_url: {
          url: input.garmentImageData,
          detail: "high",
        },
      });
    }

    // Add tag/care label image if provided as data URL
    if (input.tagImageData) {
      imageBlocks.push({
        type: "image_url",
        image_url: {
          url: input.tagImageData,
          detail: "high",
        },
      });
    }

    // Add text context if provided
    if (input.textContext) {
      textBlocks.push({
        type: "text",
        text: input.textContext,
      });
    }

    // If we have image blocks, build a text prompt asking the model to analyze them
    // The model will see the images and the text prompt together
    const hasImage = imageBlocks.length > 0;
    const promptText = `Analyze the garment image${hasImage ? "" : " and any care label image"} and return a single JSON object with only these optional keys: name (string), category (one of: ${ITEM_CATEGORIES.join(", ")}), subcategory (string), color (string), brand (string), size (string), fabric (string), care (string), styleCode (string), confidence (number between 0 and 1). Use lowercase category values. Do not add other keys or wrap the JSON in prose.`;

    // Insert the text prompt as the first text block
    const userContent: UserContent = [
      { type: "text", text: promptText },
      ...imageBlocks,
      ...textBlocks,
    ];

    return normalizeGarmentAnalysis(
      this.parseJson(await this.completeWithRetry(userContent))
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
