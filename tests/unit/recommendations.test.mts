import assert from "node:assert/strict";
import test from "node:test";
import {
  createEngineBatchRecords,
  type EngineBatchInput,
} from "../../src/features/outfits/engine-batch";
import { CATEGORY_TO_ROLE } from "../../src/lib/catalog";
import { generateCandidates } from "../../src/lib/recommendations/engine";
import type { EngineState } from "../../src/lib/recommendations/types";
import type {
  ItemEvent,
  StylePreferences,
  WardrobeItem,
} from "../../src/types/domain";

const NOW = "2026-12-26T12:00:00.000Z";

const BASE_PREFERENCES: StylePreferences = {
  id: "prefs-1",
  userId: "user-1",
  preferredStyles: [],
  avoidStyles: [],
  preferredFit: "Regular",
  preferredColors: [],
  avoidedColors: [],
  layering: "balanced",
  updatedAt: NOW,
};

function daysAgo(days: number): string {
  return new Date(Date.parse(NOW) - days * 86_400_000).toISOString();
}

function makeItem(
  overrides: Partial<WardrobeItem> &
    Pick<WardrobeItem, "id" | "name" | "category">
): WardrobeItem {
  return {
    userId: "user-1",
    subcategory: "Piece",
    color: "Black",
    brand: "Test Brand",
    size: "M",
    fit: "Regular",
    fabric: "Cotton",
    seasons: ["spring", "summer", "fall", "winter"],
    styleTags: [],
    formality: "casual",
    status: "available",
    imageUrl: "",
    imageAlt: "",
    favorite: false,
    wearCount: 0,
    lastWornAt: null,
    archivedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeConstraints(
  overrides: Partial<EngineState["constraints"]> = {}
): EngineState["constraints"] {
  return {
    occasion: "",
    dressCode: "",
    weatherContext: "",
    excludeTerms: [],
    excludeCategories: [],
    styles: [],
    colors: [],
    featureItemIds: [],
    ...overrides,
  };
}

function makeState(
  overrides: Partial<EngineState> & Pick<EngineState, "wardrobeItems">
): EngineState {
  return {
    now: NOW,
    bodyMeasurements: [],
    stylePreferences: BASE_PREFERENCES,
    history: { outfits: [], feedback: [], events: [] },
    constraints: makeConstraints(),
    ...overrides,
  };
}

function idsOf(items: readonly WardrobeItem[]): string[] {
  return items.map((item) => item.id).sort();
}

function makeEngineInput(
  overrides: Partial<EngineBatchInput> = {}
): EngineBatchInput {
  return {
    wardrobeItems: [],
    bodyMeasurements: [],
    preferences: BASE_PREFERENCES,
    outfits: [],
    outfitFeedback: [],
    itemEvents: [],
    ...overrides,
  };
}

test("one-piece items substitute for top + bottom in outfit structure", () => {
  const dress = makeItem({
    id: "dress",
    name: "Linen Wrap Dress",
    category: "one-piece",
    formality: "smart-casual",
    seasons: ["spring", "summer"],
    styleTags: ["Minimalist"],
  });
  const boots = makeItem({
    id: "boots",
    name: "Tan Suede Boots",
    category: "footwear",
    color: "Tan",
    formality: "smart-casual",
    seasons: ["spring", "summer"],
    styleTags: ["Minimalist"],
  });

  const result = generateCandidates(
    makeState({
      wardrobeItems: [dress, boots],
      constraints: makeConstraints({
        dressCode: "Smart Casual",
        styles: ["Minimalist"],
      }),
    })
  );

  assert.equal(result.length, 1);
  assert.equal(result[0]?.isOnePieceVariant, true);
  assert.deepEqual(idsOf(result[0]?.items ?? []), ["boots", "dress"]);
});

test("hard exclusions are respected when alternatives exist, then relaxed gracefully", () => {
  const top = makeItem({
    id: "top",
    name: "Oatmeal Henley",
    category: "tops",
    color: "Oatmeal",
    styleTags: ["Minimalist"],
    formality: "casual",
  });
  const denim = makeItem({
    id: "denim",
    name: "Relaxed Straight Denim",
    category: "bottoms",
    subcategory: "Jeans",
    color: "Indigo",
    fabric: "Stretch cotton denim",
    styleTags: ["Minimalist", "Smart Casual"],
  });
  const chinos = makeItem({
    id: "chinos",
    name: "Olive Chinos",
    category: "bottoms",
    color: "Olive",
    fabric: "Cotton twill",
    styleTags: ["Smart Casual"],
    formality: "smart-casual",
  });
  const boots = makeItem({
    id: "boots",
    name: "Suede Chukkas",
    category: "footwear",
    color: "Tan",
  });
  const jacket = makeItem({
    id: "jacket",
    name: "Indigo Trucker Jacket",
    category: "outerwear",
    fabric: "Rigid cotton denim",
    styleTags: ["Layering"],
  });

  const strict = generateCandidates(
    makeState({
      wardrobeItems: [top, denim, chinos, boots, jacket],
      constraints: makeConstraints({
        styles: ["Minimalist"],
        excludeTerms: ["denim"],
        excludeCategories: ["outerwear"],
      }),
    })
  );
  assert.ok(strict.length > 0, "strict constraints still yield outfits");
  assert.ok(
    strict.every((candidate) =>
      candidate.items.every((item) => item.id !== "denim" && item.id !== "jacket")
    ),
    "strict results never include excluded denim or outerwear"
  );
  assert.ok(
    strict.some((candidate) => candidate.items.some((item) => item.id === "chinos")),
    "the non-denim alternative is used"
  );

  const relaxed = generateCandidates(
    makeState({
      wardrobeItems: [top, denim, boots, jacket],
      constraints: makeConstraints({
        styles: ["Minimalist"],
        excludeTerms: ["denim"],
        excludeCategories: ["outerwear"],
      }),
    })
  );
  assert.ok(relaxed.length > 0, "relaxation returns outfits instead of none");
  assert.ok(
    relaxed.some((candidate) =>
      candidate.items.some((item) => item.id === "denim")
    ),
    "denim is returned once no strict outfit exists"
  );
  assert.ok(
    relaxed.every((candidate) =>
      candidate.items.every((item) => item.id !== "jacket")
    ),
    "other still-satisfiable exclusions are kept during term relaxation"
  );
});

test("rotation favors neglected items over recently worn ones at equal style match", () => {
  const recentTop = makeItem({
    id: "top-recent",
    name: "Recent Henley",
    category: "tops",
    styleTags: ["Minimalist"],
    wearCount: 9,
    lastWornAt: null,
  });
  const neglectedTop = makeItem({
    id: "top-neglected",
    name: "Neglected Henley",
    category: "tops",
    styleTags: ["Minimalist"],
    wearCount: 0,
    lastWornAt: null,
  });
  const bottom = makeItem({
    id: "bottom",
    name: "Charcoal Trousers",
    category: "bottoms",
    styleTags: ["Minimalist"],
  });
  const footwear = makeItem({
    id: "footwear",
    name: "Suede Chukkas",
    category: "footwear",
    styleTags: ["Minimalist"],
  });
  const wornEvent: ItemEvent = {
    id: "event-worn",
    userId: "user-1",
    itemId: "top-recent",
    outfitId: "outfit-old",
    type: "worn",
    createdAt: daysAgo(1),
  };

  const result = generateCandidates(
    makeState({
      wardrobeItems: [recentTop, neglectedTop, bottom, footwear],
      history: { outfits: [], feedback: [], events: [wornEvent] },
      constraints: makeConstraints({ styles: ["Minimalist"] }),
    })
  );

  const recentOutfit = result.find((candidate) =>
    candidate.items.some((item) => item.id === "top-recent")
  );
  const neglectedOutfit = result.find((candidate) =>
    candidate.items.some((item) => item.id === "top-neglected")
  );
  assert.ok(recentOutfit && neglectedOutfit);
  assert.ok(
    neglectedOutfit.score > recentOutfit.score,
    "the never-worn top outranks the event-logged recent top"
  );
});

test("rotation strictness (6/10) does not override a strong style match", () => {
  const rightTop = makeItem({
    id: "top-right",
    name: "Black Minimalist Knit",
    category: "tops",
    color: "Black",
    styleTags: ["Minimalist", "Layering"],
    formality: "casual",
    seasons: ["spring", "summer"],
  });
  const wrongTop = makeItem({
    id: "top-wrong",
    name: "Neon Formal Blazer",
    category: "tops",
    color: "Neon Pink",
    styleTags: [],
    formality: "formal",
    seasons: ["winter"],
  });
  const bottom = makeItem({
    id: "bottom",
    name: "Black Trousers",
    category: "bottoms",
    color: "Black",
    styleTags: ["Minimalist", "Layering"],
    formality: "casual",
    seasons: ["spring", "summer"],
  });
  const footwear = makeItem({
    id: "footwear",
    name: "Black Sneakers",
    category: "footwear",
    color: "Black",
    styleTags: ["Minimalist", "Layering"],
    formality: "casual",
    seasons: ["spring", "summer"],
  });
  const constraints = makeConstraints({
    occasion: "Weekend Casual",
    dressCode: "Casual",
    weatherContext: "Mild & sunny (68°F)",
    styles: ["Minimalist", "Layered"],
    colors: ["Black"],
  });

  const wornRight = generateCandidates(
    makeState({
      wardrobeItems: [
        { ...rightTop, wearCount: 9, lastWornAt: daysAgo(0) },
        wrongTop,
        bottom,
        footwear,
      ],
      constraints,
    })
  );
  const wornRightBest = wornRight[0];
  assert.ok(wornRightBest);
  assert.ok(
    wornRightBest.items.some((item) => item.id === "top-right"),
    "a worn but strongly matching item still beats a neglected mismatch"
  );

  const neglectedWrong = generateCandidates(
    makeState({
      wardrobeItems: [
        rightTop,
        { ...wrongTop, wearCount: 0, lastWornAt: null },
        bottom,
        footwear,
      ],
      constraints,
    })
  );
  assert.ok(neglectedWrong[0]);
  assert.ok(
    neglectedWrong[0].items.some((item) => item.id === "top-right"),
    "style match still wins over rotation when the gap is large"
  );
});

test("relaxation drops only the unsatisfiable exclusion and keeps the rest", () => {
  const top = makeItem({ id: "top", name: "Oatmeal Henley", category: "tops" });
  const denim = makeItem({
    id: "denim",
    name: "Straight Denim",
    category: "bottoms",
    subcategory: "Jeans",
    fabric: "Denim",
  });
  const boots = makeItem({
    id: "boots",
    name: "Suede Boots",
    category: "footwear",
    subcategory: "Boots",
  });
  const sneakers = makeItem({
    id: "sneakers",
    name: "Canvas Sneakers",
    category: "footwear",
    subcategory: "Sneakers",
  });

  const result = generateCandidates(
    makeState({
      wardrobeItems: [top, denim, boots, sneakers],
      constraints: makeConstraints({ excludeTerms: ["denim", "boots"] }),
    })
  );

  assert.ok(result.length > 0);
  assert.ok(
    result.every((candidate) =>
      candidate.items.every((item) => item.id !== "boots")
    ),
    "the avoidable boots exclusion still holds"
  );
  assert.ok(
    result.some((candidate) =>
      candidate.items.some((item) => item.id === "denim")
    ),
    "the unavoidable denim exclusion is relaxed"
  );
});

test("offset rotation shifts the ranked list for another batch", () => {
  const state = makeState({
    wardrobeItems: [
      makeItem({ id: "top-a", name: "Top A", category: "tops", styleTags: ["Minimalist"] }),
      makeItem({ id: "top-b", name: "Top B", category: "tops" }),
      makeItem({ id: "bottom", name: "Bottom", category: "bottoms" }),
      makeItem({ id: "footwear", name: "Footwear", category: "footwear" }),
    ],
    constraints: makeConstraints({ styles: ["Minimalist"] }),
  });

  const ranked = generateCandidates(state, { limit: 10 });
  assert.ok(ranked.length >= 2);
  const rotated = generateCandidates(state, { limit: 1, offset: 1 });
  assert.equal(rotated.length, 1);
  assert.deepEqual(
    idsOf(rotated[0]?.items ?? []),
    idsOf(ranked[1]?.items ?? [])
  );
});

test("engine batch records map candidates to outfits, roles, and available pieces", () => {
  const input = makeEngineInput({
    wardrobeItems: [
      makeItem({
        id: "top-a",
        name: "Oatmeal Henley",
        category: "tops",
        subcategory: "Henley",
        color: "Oatmeal",
      }),
      makeItem({
        id: "top-b",
        name: "Rust Flannel",
        category: "tops",
        subcategory: "Shirt",
        color: "Rust",
      }),
      makeItem({
        id: "top-c",
        name: "Navy Cardigan",
        category: "tops",
        subcategory: "Cardigan",
        color: "Navy",
      }),
      makeItem({
        id: "bottom-a",
        name: "Straight Denim",
        category: "bottoms",
        subcategory: "Jeans",
        color: "Indigo",
      }),
      makeItem({
        id: "bottom-b",
        name: "Olive Chinos",
        category: "bottoms",
        subcategory: "Chinos",
        color: "Olive",
      }),
      makeItem({
        id: "shoe-a",
        name: "Suede Chukkas",
        category: "footwear",
        subcategory: "Chukkas",
        color: "Tan",
      }),
      makeItem({
        id: "shoe-b",
        name: "Cognac Loafers",
        category: "footwear",
        subcategory: "Loafers",
        color: "Cognac",
      }),
    ],
  });
  const batchId = "batch-daily-test";
  const records = createEngineBatchRecords({
    input,
    userId: "user-1",
    batchId,
    localDate: "2026-12-26",
    now: NOW,
    source: "daily",
  });

  assert.equal(records.outfits.length, 5);
  assert.equal(records.batch.id, batchId);
  assert.equal(records.batch.source, "daily");
  assert.equal(records.batch.userId, "user-1");

  const itemById = new Map(input.wardrobeItems.map((item) => [item.id, item]));
  const seenItemIds = new Set<string>();
  for (const outfit of records.outfits) {
    assert.equal(outfit.batchId, batchId);
    assert.ok(outfit.title.length > 0);
    assert.ok(outfit.reason.length > 0);
    assert.ok(outfit.score >= 0 && outfit.score <= 100);

    const rows = records.outfitItems.filter(
      (row) => row.outfitId === outfit.id
    );
    assert.ok(rows.length >= 2);
    const pieceIds = rows.map((row) => row.itemId);
    assert.equal(new Set(pieceIds).size, pieceIds.length);
    for (const row of rows) {
      const item = itemById.get(row.itemId);
      assert.ok(item);
      assert.equal(item.status, "available");
      assert.equal(row.role, CATEGORY_TO_ROLE[item.category]);
      seenItemIds.add(item.id);
    }
  }
  assert.ok(seenItemIds.size > 0);
});

test("engine batch records keep one-piece looks and note relaxed preferences", () => {
  const dress = makeItem({
    id: "dress",
    name: "Linen Wrap Dress",
    category: "one-piece",
    color: "Olive",
    subcategory: "Wrap Dress",
    styleTags: ["Minimalist"],
  });
  const boots = makeItem({
    id: "boots",
    name: "Tan Suede Boots",
    category: "footwear",
    color: "Tan",
    subcategory: "Boots",
    styleTags: ["Minimalist"],
  });
  const input = makeEngineInput({ wardrobeItems: [dress, boots] });

  const records = createEngineBatchRecords({
    input,
    userId: "user-1",
    batchId: "batch-custom-test",
    localDate: "2026-12-26",
    now: NOW,
    source: "custom",
    prompt: "Minimalist dinner",
    constraints: {
      occasion: "Dinner / Evening",
      dressCode: "Smart Casual",
      styles: ["Minimalist"],
      excludeTerms: ["boots"],
    },
  });

  assert.equal(records.outfits.length, 1);
  const outfit = records.outfits[0];
  assert.ok(outfit);
  assert.equal(outfit.title, "Olive Wrap Dress");
  assert.ok(outfit.reason.includes("relaxed"));
  const rows = records.outfitItems.filter(
    (row) => row.outfitId === outfit.id
  );
  assert.deepEqual(
    rows.map((row) => row.role),
    ["one_piece", "footwear"]
  );
  assert.deepEqual(
    rows.map((row) => row.itemId),
    ["dress", "boots"]
  );
});

test("featured items are required while strict, and unavailable items are ignored", () => {
  const topA = makeItem({ id: "top-a", name: "Top A", category: "tops" });
  const topB = makeItem({ id: "top-b", name: "Top B", category: "tops" });
  const bottom = makeItem({ id: "bottom", name: "Bottom", category: "bottoms" });
  const footwear = makeItem({
    id: "footwear",
    name: "Footwear",
    category: "footwear",
  });
  const laundry = makeItem({
    id: "laundry-top",
    name: "Laundry Top",
    category: "tops",
    status: "laundry",
  });

  const result = generateCandidates(
    makeState({
      wardrobeItems: [topA, topB, bottom, footwear, laundry],
      constraints: makeConstraints({ featureItemIds: ["top-b"] }),
    })
  );

  assert.ok(result.length > 0);
  assert.ok(
    result.every((candidate) =>
      candidate.items.some((item) => item.id === "top-b")
    )
  );
  assert.ok(
    result.every((candidate) =>
      candidate.items.every((item) => item.id !== "laundry-top")
    )
  );
});
