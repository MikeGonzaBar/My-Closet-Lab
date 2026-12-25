export type AIProviderErrorCode =
  | "timeout"
  | "network"
  | "rate_limited"
  | "unavailable"
  | "invalid_request"
  | "invalid_response";

export interface AIProviderErrorOptions {
  code: AIProviderErrorCode;
  retryable: boolean;
  status?: number;
  cause?: unknown;
}

/**
 * Safe provider failure that callers can map to user-facing fallback/error
 * states. Messages never include API keys, prompts, or raw provider bodies.
 */
export class AIProviderError extends Error {
  readonly code: AIProviderErrorCode;
  readonly retryable: boolean;
  readonly status?: number;

  constructor(message: string, options: AIProviderErrorOptions) {
    super(message, { cause: options.cause });
    this.name = "AIProviderError";
    this.code = options.code;
    this.retryable = options.retryable;
    if (options.status !== undefined) this.status = options.status;
  }
}
