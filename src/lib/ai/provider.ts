import "server-only";
import { resolveAIConfig } from "./config";
import { MockAIProvider } from "./providers/mock";
import { OpenAIProvider } from "./providers/openai";
import type { AIProvider } from "./types";

/**
 * Select the server-only AI provider from environment configuration.
 * Missing keys, unknown providers, or non-OpenAI values fall back to the
 * deterministic mock provider; API keys never enter client bundles.
 */
export function getAIProvider(
  env: Record<string, string | undefined> = process.env
): AIProvider {
  const config = resolveAIConfig(env);
  if (config.provider === "openai" && config.apiKey) {
    return new OpenAIProvider(config.apiKey, config.model, {
      timeoutMs: config.timeoutMs,
      maxRetries: config.maxRetries,
      retryBaseDelayMs: config.retryBaseDelayMs,
    });
  }
  return new MockAIProvider();
}
