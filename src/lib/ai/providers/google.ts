import "server-only";

import { OpenAIProvider, type OpenAIProviderOptions } from "./openai";

export const GOOGLE_AI_STUDIO_CHAT_COMPLETIONS_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";

/**
 * Google AI Studio (Gemini) provider using its OpenAI-compatible chat
 * completions endpoint. Reuses the bounded timeout, retry/backoff, and
 * normalized error handling from the OpenAI provider; keys stay server-only.
 */
export class GoogleAIStudioProvider extends OpenAIProvider {
  constructor(
    apiKey: string,
    model: string,
    options: OpenAIProviderOptions = {}
  ) {
    super(apiKey, model, {
      ...options,
      endpoint: GOOGLE_AI_STUDIO_CHAT_COMPLETIONS_URL,
      providerName: "google",
      label: "Google AI Studio",
    });
  }
}
