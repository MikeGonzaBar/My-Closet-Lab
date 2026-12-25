import { AIProviderError } from "./errors";

export type AIProviderFailureState = "malformed" | "timed_out" | "unavailable";

export interface AIProviderFailure {
  state: AIProviderFailureState;
  message: string;
  retryable: boolean;
}

const MESSAGES = {
  malformed:
    "The AI provider returned an unusable response. Try again, or fill in the fields yourself.",
  timedOut:
    "The AI provider timed out. Try again, or fill in the fields yourself.",
  unavailable:
    "The AI provider is unavailable right now. Try again, or fill in the fields yourself.",
} as const;

/**
 * Maps any provider failure to a small set of safe UI/API states. Messages are
 * fixed copy and never echo provider payloads, prompts, or credentials.
 */
export function toAIProviderFailure(error: unknown): AIProviderFailure {
  if (error instanceof AIProviderError) {
    if (error.code === "timeout") {
      return {
        state: "timed_out",
        message: MESSAGES.timedOut,
        retryable: error.retryable,
      };
    }
    if (error.code === "invalid_response") {
      return {
        state: "malformed",
        message: MESSAGES.malformed,
        retryable: false,
      };
    }
    return {
      state: "unavailable",
      message: MESSAGES.unavailable,
      retryable: error.retryable,
    };
  }

  return {
    state: "unavailable",
    message: MESSAGES.unavailable,
    retryable: false,
  };
}
