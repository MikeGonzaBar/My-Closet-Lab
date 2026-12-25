import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_TEXT_LIMITS,
  garmentAnalysisSuggestionSchema,
} from "../../src/lib/ai/schemas";
import { AIProviderError } from "../../src/lib/ai/errors";
import { toAIProviderFailure } from "../../src/lib/ai/failures";
import {
  normalizeGarmentAnalysis,
  normalizeOutfitExplanation,
  normalizeStylingRequest,
} from "../../src/lib/ai/normalize";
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

function isInvalidResponse(error: unknown): boolean {
  assert.ok(error instanceof AIProviderError);
  assert.equal(error.code, "invalid_response");
  assert.equal(error.retryable, false);
  return true;
}

test("garment suggestions keep valid fields, sanitize partial values, and require review", () => {
  const full = normalizeGarmentAnalysis({
    name: "  Linen overshirt  ",
    category: "top",
    subcategory: "Shirt",
    color: "Oatmeal",
    brand: "Everlane",
    size: "M",
    fabric: "100% linen",
    care: "Machine wash cold.\nLine dry.",
    styleCode: "EV-123",
    confidence: 0.87,
    requiresReview: false,
    unexpected: "drop me",
  });
  assert.deepEqual(full, {
    name: "Linen overshirt",
    category: "top",
    subcategory: "Shirt",
    color: "Oatmeal",
    brand: "Everlane",
    size: "M",
    fabric: "100% linen",
    care: "Machine wash cold. Line dry.",
    styleCode: "EV-123",
    confidence: 0.87,
    requiresReview: true,
  });
  assert.equal("unexpected" in full, false);
  assert.equal(
    garmentAnalysisSuggestionSchema.safeParse({ requiresReview: false }).success,
    false
  );

  const partial = normalizeGarmentAnalysis({
    name: "  Tee  ",
    color: "   ",
    brand: 42,
    category: null,
    confidence: 4,
  });
  assert.deepEqual(partial, {
    name: "Tee",
    confidence: 1,
    requiresReview: true,
  });

  const clamped = normalizeGarmentAnalysis({
    confidence: -0.5,
    care: "x".repeat(AI_TEXT_LIMITS.detail + 25),
  });
  assert.equal(clamped.confidence, 0);
  assert.equal(clamped.care?.length, AI_TEXT_LIMITS.detail);
  assert.equal(clamped.requiresReview, true);

  for (const invalid of [null, "shirt", [], 42]) {
    assert.throws(() => normalizeGarmentAnalysis(invalid), isInvalidResponse);
  }
});

test("styling interpretations sanitize lists, allowlist owned items, and bound counts", () => {
  const partial = normalizeStylingRequest(
    {
      occasion: "  Date night ",
      dressCode: 42,
      weatherContext: "Cool evening",
      styles: [" Minimalist ", "", 7, "Minimalist", "Smart Casual"],
      colors: ["Indigo", null, "Indigo", "  "],
      excludeTerms: "leather",
      featureItemIds: ["item-1", "item-2", "item-2", "unknown"],
      requiresReview: false,
      unexpected: "drop me",
    },
    ["item-2", "item-3"]
  );
  assert.deepEqual(partial, {
    occasion: "Date night",
    weatherContext: "Cool evening",
    styles: ["Minimalist", "Smart Casual"],
    colors: ["Indigo"],
    excludeTerms: [],
    featureItemIds: ["item-2"],
    requiresReview: true,
  });
  assert.equal("dressCode" in partial, false);
  assert.equal("unexpected" in partial, false);

  const manyStyles = Array.from(
    { length: AI_TEXT_LIMITS.styles + 10 },
    (_, index) => `style-${index}`
  );
  const bounded = normalizeStylingRequest({
    styles: manyStyles,
    colors: ["indigo, ".repeat(200)],
    featureItemIds: Array.from(
      { length: AI_TEXT_LIMITS.featureItemIds + 10 },
      (_, index) => `item-${index}`
    ),
  });
  assert.equal(bounded.styles.length, AI_TEXT_LIMITS.styles);
  assert.equal(bounded.colors.length, 1);
  assert.equal(bounded.colors[0].length, AI_TEXT_LIMITS.listItem);
  assert.equal(bounded.featureItemIds.length, AI_TEXT_LIMITS.featureItemIds);
  assert.equal(bounded.featureItemIds[0], "item-0");
  assert.ok(bounded.featureItemIds.every((id) => id.startsWith("item-")));

  const empty = normalizeStylingRequest({});
  assert.deepEqual(empty, {
    styles: [],
    colors: [],
    excludeTerms: [],
    featureItemIds: [],
    requiresReview: true,
  });

  for (const invalid of [null, "minimal", [], 7]) {
    assert.throws(() => normalizeStylingRequest(invalid), isInvalidResponse);
  }
});

test("outfit explanations reject missing summaries and normalize partial valid text", () => {
  const normalized = normalizeOutfitExplanation({
    summary: "  A\nlayered\tlook for cool evenings.  ",
    requiresReview: false,
    extra: "ignored",
  });
  assert.deepEqual(normalized, {
    summary: "A layered look for cool evenings.",
    requiresReview: true,
  });
  assert.equal(
    normalizeOutfitExplanation({
      summary: "x".repeat(AI_TEXT_LIMITS.summary + 50),
    }).summary.length,
    AI_TEXT_LIMITS.summary
  );

  for (const invalid of [
    null,
    "summary",
    [],
    {},
    { summary: "   " },
    { summary: 42 },
  ]) {
    assert.throws(() => normalizeOutfitExplanation(invalid), isInvalidResponse);
  }
});

test("OpenAI provider normalizes partial payloads and fails safely on malformed JSON or payloads", async () => {
  let attempts = 0;
  const provider = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 2,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      attempts += 1;
      return completion(
        JSON.stringify({
          name: "  Linen tee ",
          confidence: 4,
          requiresReview: false,
          unexpected: "drop me",
        })
      );
    },
  });
  const suggestion = await provider.analyzeGarment({ textContext: "tee" });
  assert.deepEqual(suggestion, {
    name: "Linen tee",
    confidence: 1,
    requiresReview: true,
  });
  assert.equal(attempts, 1);

  let malformedAttempts = 0;
  const malformedJson = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 2,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      malformedAttempts += 1;
      return completion("this is not json");
    },
  });
  await assert.rejects(
    malformedJson.explainOutfit({
      outfitTitle: "Test",
      pieceNames: ["Shirt"],
    }),
    isInvalidResponse
  );
  assert.equal(malformedAttempts, 1);

  let payloadAttempts = 0;
  const malformedPayload = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    maxRetries: 2,
    retryBaseDelayMs: 0,
    sleep: async () => {},
    fetchImpl: async () => {
      payloadAttempts += 1;
      return completion("[]");
    },
  });
  await assert.rejects(
    malformedPayload.analyzeGarment({ textContext: "shirt" }),
    isInvalidResponse
  );
  assert.equal(payloadAttempts, 1);

  const filtered = new OpenAIProvider(FAKE_API_KEY, "gpt-test", {
    fetchImpl: async () =>
      completion(
        JSON.stringify({
          styles: ["Minimalist"],
          featureItemIds: ["owned-1", "other-user"],
        })
      ),
  });
  const interpretation = await filtered.interpretStylingRequest({
    prompt: "Minimalist dinner look",
    availableItemIds: ["owned-1", "owned-2"],
  });
  assert.deepEqual(interpretation, {
    styles: ["Minimalist"],
    colors: [],
    excludeTerms: [],
    featureItemIds: ["owned-1"],
    requiresReview: true,
  });
});

test("provider failures map to clear malformed, timed-out, or unavailable states", () => {
  const timeout = toAIProviderFailure(
    new AIProviderError("safe", { code: "timeout", retryable: true })
  );
  assert.equal(timeout.state, "timed_out");
  assert.equal(timeout.retryable, true);
  assert.match(timeout.message, /timed out/i);

  const malformed = toAIProviderFailure(
    new AIProviderError("safe", { code: "invalid_response", retryable: false })
  );
  assert.equal(malformed.state, "malformed");
  assert.equal(malformed.retryable, false);
  assert.match(malformed.message, /unusable response/i);

  const unavailableCases: Array<[ConstructorParameters<typeof AIProviderError>[1], boolean]> = [
    [{ code: "network", retryable: true }, true],
    [{ code: "rate_limited", retryable: true }, true],
    [{ code: "unavailable", retryable: true }, true],
    [{ code: "invalid_request", retryable: false }, false],
  ];
  for (const [options, expectedRetryable] of unavailableCases) {
    const failure = toAIProviderFailure(new AIProviderError("safe", options));
    assert.equal(failure.state, "unavailable");
    assert.equal(failure.retryable, expectedRetryable);
    assert.match(failure.message, /unavailable/i);
  }

  const unknown = toAIProviderFailure(new Error("internal secret detail"));
  assert.equal(unknown.state, "unavailable");
  assert.equal(unknown.retryable, false);
  assert.ok(!unknown.message.includes("internal secret detail"));
});
