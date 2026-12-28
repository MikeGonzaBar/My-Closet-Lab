import "server-only";
import { resolveAIConfig } from "./config";
import { GoogleAIStudioProvider } from "./providers/google";
import { MockAIProvider } from "./providers/mock";
import { OpenAIProvider } from "./providers/openai";
import type { AIProvider } from "./types";

/**
 * Select the server-only AI provider from environment configuration.
 * Missing keys or unknown providers fall back to the deterministic mock
 * provider; API keys never enter client bundles.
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
  if (config.provider === "google" && config.apiKey) {
    return new GoogleAIStudioProvider(config.apiKey, config.model, {
      timeoutMs: config.timeoutMs,
      maxRetries: config.maxRetries,
      retryBaseDelayMs: config.retryBaseDelayMs,
    });
  }
  return new MockAIProvider();
}
