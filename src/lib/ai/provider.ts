import { MockAIProvider } from "./providers/mock";
import { OpenAIProvider } from "./providers/openai";
import type { AIProvider } from "./types";

export function getAIProvider(): AIProvider {
  const provider = process.env.AI_PROVIDER?.toLowerCase() ?? "mock";
  if (provider === "openai") {
    const apiKey =
      process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY;
    if (apiKey) {
      return new OpenAIProvider(
        apiKey,
        process.env.AI_MODEL ?? "gpt-4o-mini"
      );
    }
  }
  return new MockAIProvider();
}
