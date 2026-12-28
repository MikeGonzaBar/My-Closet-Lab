import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_DEFAULTS,
  AI_LIMITS,
  resolveAIConfig,
} from "../../src/lib/ai/config";
import { AIProviderError } from "../../src/lib/ai/errors";
import { getAIProvider } from "../../src/lib/ai/provider";
import { GoogleAIStudioProvider } from "../../src/lib/ai/providers/google";
import { OpenAIProvider } from "../../src/lib/ai/providers/openai";

const FAKE_API_KEY = "sk-test-never-real-key";

function completion(content: string): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }
  );
}

function errorResponse(status: number): Response {
  return new Response("{}", {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("AI config defaults to mock without keys and parses server settings", () => {
  const defaults = resolveAIConfig({});
  assert.equal(defaults.provider, "mock");
  assert.equal(defaults.apiKey, undefined);
  assert.equal(defaults.model, AI_DEFAULTS.model);
  assert.equal(defaults.timeoutMs, AI_DEFAULTS.timeoutMs);
  assert.equal(defaults.maxRetries, AI_DEFAULTS.maxRetries);
  assert.equal(defaults.retryBaseDelayMs, AI_DEFAULTS.retryBaseDelayMs);

  const configured = resolveAIConfig({
    AI_PROVIDER: " OpenAI ",
    AI_API_KEY: `  ${FAKE_API_KEY}  `,
    OPENAI_API_KEY: "sk-secondary-key",
    AI_MODEL: "gpt-test-model",
    AI_TIMEOUT_MS: "15000",
    AI_MAX_RETRIES: "3",
    AI_RETRY_BASE_DELAY_MS: "400",
  });
  assert.equal(configured.provider, "openai");
  assert.equal(configured.apiKey, FAKE_API_KEY);
  assert.equal(configured.model, "gpt-test-model");
  assert.equal(configured.timeoutMs, 15_000);
  assert.equal(configured.maxRetries, 3);
  assert.equal(configured.retryBaseDelayMs, 400);

  const fallbackKey = resolveAIConfig({
    AI_PROVIDER: "openai",
    OPENAI_API_KEY: "sk-openai-fallback",
  });
  assert.equal(fallbackKey.provider, "openai");
  assert.equal(fallbackKey.apiKey, "sk-openai-fallback");

  const google = resolveAIConfig({
    AI_PROVIDER: " Google ",
    GOOGLE_AI_STUDIO_KEY: "gm-google-key",
  });
  assert.equal(google.provider, "google");
  assert.equal(google.apiKey, "gm-google-key");
  assert.equal(google.model, AI_DEFAULTS.googleModel);

  const googleFallback = resolveAIConfig({
    AI_PROVIDER: "gemini",
    GEMINI_API_KEY: "gm-fallback-key",
    AI_MODEL: "gemini-custom",
  });
  assert.equal(googleFallback.provider, "google");
  assert.equal(googleFallback.apiKey, "gm-fallback-key");
  assert.equal(googleFallback.model, "gemini-custom");
});

test("AI config falls back for missing keys/unknown providers and bounds numbers", () => {
  const noKey = resolveAIConfig({ AI_PROVIDER: "openai" });
  assert.equal(noKey.provider, "mock");
  assert.equal(noKey.apiKey, undefined);

  const blankKey = resolveAIConfig({
    AI_PROVIDER: "openai",
    AI_API_KEY: "   ",
    OPENAI_API_KEY: "",
  });
  assert.equal(blankKey.provider, "mock");
  assert.equal(blankKey.apiKey, undefined);

  const unknown = resolveAIConfig({
    AI_PROVIDER: "anthropic",
    ANTHROPIC_API_KEY: "not-used-by-this-adapter",
  });
  assert.equal(unknown.provider, "mock");
  assert.equal(unknown.apiKey, undefined);

  const googleWithoutKey = resolveAIConfig({ AI_PROVIDER: "google" });
  assert.equal(googleWithoutKey.provider, "mock");
  assert.equal(googleWithoutKey.apiKey, undefined);

  const mockWithKey = resolveAIConfig({
    AI_PROVIDER: "mock",
    AI_API_KEY: FAKE_API_KEY,
  });
  assert.equal(mockWithKey.provider, "mock");
  assert.equal(mockWithKey.apiKey, undefined);

  const mockWithGoogleKey = resolveAIConfig({
    AI_PROVIDER: "mock",
    GOOGLE_AI_STUDIO_KEY: "gm-google-key",
  });
  assert.equal(mockWithGoogleKey.provider, "mock");
  assert.equal(mockWithGoogleKey.apiKey, undefined);

  const clamped = resolveAIConfig({
    AI_TIMEOUT_MS: "250",
    AI_MAX_RETRIES: "99",
    AI_RETRY_BASE_DELAY_MS: "-5",
  });
  assert.equal(clamped.timeoutMs, AI_LIMITS.timeoutMs.min);
  assert.equal(clamped.maxRetries, AI_LIMITS.maxRetries.max);
  assert.equal(clamped.retryBaseDelayMs, AI_LIMITS.retryBaseDelayMs.min);

  const maxed = resolveAIConfig({
    AI_TIMEOUT_MS: "999999",
    AI_RETRY_BASE_DELAY_MS: "999999",
  });
  assert.equal(maxed.timeoutMs, AI_LIMITS.timeoutMs.max);
  assert.equal(maxed.retryBaseDelayMs, AI_LIMITS.retryBaseDelayMs.max);

  const invalid = resolveAIConfig({
    AI_TIMEOUT_MS: "soon",
    AI_MAX_RETRIES: "1.5",
    AI_RETRY_BASE_DELAY_MS: "",
  });
  assert.equal(invalid.timeoutMs, AI_DEFAULTS.timeoutMs);
  assert.equal(invalid.maxRetries, AI_DEFAULTS.maxRetries);
  assert.equal(invalid.retryBaseDelayMs, AI_DEFAULTS.retryBaseDelayMs);
});

test("getAIProvider selects mock/openai/google and falls back without keys", async () => {
  const mock = getAIProvider({ AI_PROVIDER: "mock" });
  assert.equal(mock.name, "mock");
  const fallback = getAIProvider({ AI_PROVIDER: "openai" });
  assert.equal(fallback.name, "mock");
  const openai = getAIProvider({
    AI_PROVIDER: "openai",
    AI_API_KEY: FAKE_API_KEY,
  });
  assert.equal(openai.name, "openai");
  const google = getAIProvider({
    AI_PROVIDER: "google",
    GOOGLE_AI_STUDIO_KEY: "gm-google-key",
  });
  assert.equal(google.name, "google");
  assert.ok(google instanceof GoogleAIStudioProvider);

  const suggestion = await fallback.analyzeGarment({
    textContext: "Charcoal wool overcoat",
  });
  assert.equal(suggestion.name, "Charcoal wool overcoat");
  assert.equal(suggestion.confidence, 0.5);
  assert.equal(suggestion.requiresReview, true);
});

test("Google AI Studio uses the OpenAI-compatible endpoint and auth", async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const provider = new GoogleAIStudioProvider(
    "gm-test-key",
    "gemini-3.5-flash-lite",
    {
      timeoutMs: 1_000,
      maxRetries: 0,
      fetchImpl: async (input, init) => {
        requests.push({ url: String(input), init });
        return completion(
          JSON.stringify({
            styles: ["Minimalist"],
            colors: ["Indigo"],
            excludeTerms: ["denim"],
            occasion: "dinner",
            requiresReview: false,
          })
        );
      },
    }
  );

  const result = await provider.interpretStylingRequest({
    prompt: "Minimalist dinner, no denim",
    availableItemIds: ["item-1"],
  });
  assert.equal(result.requiresReview, true);
  assert.deepEqual(result.styles, ["Minimalist"]);
  assert.equal(requests.length, 1);
  assert.equal(
    requests[0].url,
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
  );
  const headers = requests[0].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer gm-test-key");
  const body = JSON.parse(String(requests[0].init?.body));
  assert.equal(body.model, "gemini-3.5-flash-lite");
  assert.deepEqual(body.response_format, { type: "json_object" });
});

test("OpenAI retries transient 500/429 failures with exponential backoff", async () => {
  const sleeps: number[] = [];
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  let attempts = 0;
  const provider = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    timeoutMs: 1_000,
    maxRetries: 2,
    retryBaseDelayMs: 10,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchImpl: async (input, init) => {
      attempts += 1;
      requests.push({ url: String(input), init });
      if (attempts === 1) return errorResponse(500);
      if (attempts === 2) return errorResponse(429);
      return completion(
        JSON.stringify({
          name: "Linen overshirt",
          category: "top",
          confidence: 0.82,
          requiresReview: false,
        })
      );
    },
  });

  const result = await provider.analyzeGarment({
    textContext: "Linen overshirt",
  });
  assert.equal(result.name, "Linen overshirt");
  assert.equal(result.category, "top");
  assert.equal(result.confidence, 0.82);
  assert.equal(result.requiresReview, true);
  assert.equal(attempts, 3);
  assert.deepEqual(sleeps, [10, 20]);
  assert.equal(
    requests[0].url,
    "https://api.openai.com/v1/chat/completions"
  );
  const headers = requests[0].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, `Bearer ${FAKE_API_KEY}`);
  assert.ok(requests[0].init?.signal);
});

test("OpenAI retries network failures and bounds attempts by maxRetries", async () => {
  let networkAttempts = 0;
  const recovering = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 1,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      networkAttempts += 1;
      if (networkAttempts === 1) {
        throw new TypeError("socket hang up");
      }
      return completion(
        JSON.stringify({
          summary: "A clean layered look.",
          requiresReview: false,
        })
      );
    },
  });
  const explanation = await recovering.explainOutfit({
    outfitTitle: "Layered neutrals",
    pieceNames: ["Overshirt", "Trousers"],
  });
  assert.equal(explanation.summary, "A clean layered look.");
  assert.equal(explanation.requiresReview, true);
  assert.equal(networkAttempts, 2);

  let exhaustedAttempts = 0;
  const exhausted = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 2,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      exhaustedAttempts += 1;
      return errorResponse(503);
    },
  });
  await assert.rejects(
    exhausted.interpretStylingRequest({ prompt: "Dinner in Austin" }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "unavailable");
      assert.equal(error.retryable, true);
      assert.equal(error.status, 503);
      assert.ok(!error.message.includes(FAKE_API_KEY));
      return true;
    }
  );
  assert.equal(exhaustedAttempts, 3);
});

test("OpenAI does not retry non-retryable 4xx or malformed responses", async () => {
  let rejectedAttempts = 0;
  const rejected = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 3,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      rejectedAttempts += 1;
      return errorResponse(401);
    },
  });
  await assert.rejects(
    rejected.analyzeGarment({ textContext: "Shirt" }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "invalid_request");
      assert.equal(error.retryable, false);
      assert.equal(error.status, 401);
      assert.ok(!error.message.includes(FAKE_API_KEY));
      return true;
    }
  );
  assert.equal(rejectedAttempts, 1);

  let emptyAttempts = 0;
  const emptyContent = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 3,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      emptyAttempts += 1;
      return completion("   ");
    },
  });
  await assert.rejects(
    emptyContent.explainOutfit({
      outfitTitle: "Test",
      pieceNames: ["Shirt"],
    }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "invalid_response");
      assert.equal(error.retryable, false);
      return true;
    }
  );
  assert.equal(emptyAttempts, 1);
});

test("OpenAI aborts timed-out attempts, retries, and surfaces a safe timeout error", async () => {
  let attempts = 0;
  const provider = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    timeoutMs: 15,
    maxRetries: 1,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: (_input, init) => {
      attempts += 1;
      return new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        signal?.addEventListener(
          "abort",
          () => reject(signal.reason),
          { once: true }
        );
      });
    },
  });

  await assert.rejects(
    provider.interpretStylingRequest({ prompt: "Brunch" }),
    (error: unknown) => {
      assert.ok(error instanceof AIProviderError);
      assert.equal(error.code, "timeout");
      assert.equal(error.retryable, true);
      assert.match(error.message, /timed out after 15ms/);
      assert.ok(!error.message.includes(FAKE_API_KEY));
      return true;
    }
  );
  assert.equal(attempts, 2);
});
