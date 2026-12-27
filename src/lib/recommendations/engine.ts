import type { EngineState, CandidateOutfit } from "./types";
import type {
  Formality,
  ItemEvent,
  Season,
  StylePreferences,
  WardrobeItem,
} from "@/types/domain";

const DAY_MS = 86_400_000;
const DECAY_WINDOW_DAYS = 30;
/** 6/10 rotation strictness: never outweighs a strong style match. */
const ROTATION_STRICTNESS = 0.6;
const DEFAULT_LIMIT = 5;
const MAX_POOL_SIZE = 20_000;

export interface GenerateCandidatesOptions {
  /** Maximum outfits to return (default 5). */
  limit?: number;
  /** Rotate the sorted list before slicing (used for "another batch"). */
  offset?: number;
}

const FORMALITY_RANK: Record<Formality, number> = {
  casual: 0,
  "smart-casual": 1,
  formal: 2,
};

const COLOR_ALIASES: Record<string, readonly string[]> = {
  charcoal: ["charcoal", "gray", "grey"],
  navy: ["navy", "indigo", "blue"],
  black: ["black"],
  olive: ["olive", "army"],
  terracotta: ["terracotta", "rust"],
  rust: ["rust", "terracotta"],
  oatmeal: ["oatmeal", "cream", "beige"],
  tan: ["tan", "brown", "camel"],
  indigo: ["indigo", "navy", "blue", "denim"],
  white: ["white", "ivory", "cream"],
  brown: ["brown", "tan", "camel"],
  blue: ["blue", "navy", "indigo"],
  gray: ["gray", "grey", "charcoal"],
  grey: ["grey", "gray", "charcoal"],
  green: ["green", "olive"],
};

interface NormalizedConstraints {
  occasion: string;
  dressCode: string;
  weatherContext: string;
  excludeTerms: string[];
  excludeCategories: EngineState["constraints"]["excludeCategories"];
  styles: string[];
  colors: string[];
  featureItemIds: string[];
}

/**
 * Number of hard rules a candidate violates, grouped by priority. Compared
 * lexicographically: keep featured items first, then category exclusions,
 * then term exclusions. A candidate only needs to satisfy the maximum subset
 * of hard constraints that any outfit in the wardrobe can satisfy.
 */
interface RuleViolations {
  features: number;
  categories: number;
  terms: number;
}

function compareViolations(a: RuleViolations, b: RuleViolations): number {
  return (
    a.features - b.features ||
    a.categories - b.categories ||
    a.terms - b.terms
  );
}

interface PoolCandidate {
  items: WardrobeItem[];
  isOnePieceVariant: boolean;
}

interface WearStats {
  lastWornMs: number | null;
  wornCount: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeConstraints(
  constraints: EngineState["constraints"]
): NormalizedConstraints {
  return {
    occasion: constraints.occasion ?? "",
    dressCode: constraints.dressCode ?? "",
    weatherContext: constraints.weatherContext ?? "",
    excludeTerms: constraints.excludeTerms ?? [],
    excludeCategories: constraints.excludeCategories ?? [],
    styles: constraints.styles ?? [],
    colors: constraints.colors ?? [],
    featureItemIds: Array.from(new Set(constraints.featureItemIds ?? [])),
  };
}

function itemMatchesStyle(item: WardrobeItem, style: string): boolean {
  const normalized = style.trim().toLowerCase();
  if (!normalized) return false;
  const tags = item.styleTags.map((tag) => tag.toLowerCase());
  const fit = item.fit.toLowerCase();
  const subcategory = item.subcategory.toLowerCase();
  const name = item.name.toLowerCase();

  switch (normalized) {
    case "minimalist":
      return tags.some((tag) => tag.includes("minimalist"));
    case "relaxed":
      return (
        fit.includes("relaxed") ||
        tags.some((tag) => tag.includes("weekend casual") || tag.includes("relaxed"))
      );
    case "layered":
      return (
        item.category === "outerwear" ||
        item.category === "base-layers" ||
        tags.some((tag) => tag.includes("layering"))
      );
    case "heritage":
      return tags.some(
        (tag) => tag.includes("heritage") || tag.includes("workwear")
      );
    default:
      return (
        tags.some((tag) => tag.includes(normalized)) ||
        subcategory.includes(normalized) ||
        name.includes(normalized)
      );
  }
}

function itemMatchesColor(itemColor: string, requestedColor: string): boolean {
  const normalized = requestedColor.trim().toLowerCase();
  if (!normalized) return false;
  const aliases = COLOR_ALIASES[normalized] ?? [normalized];
  const itemValue = itemColor.toLowerCase();
  return aliases.some(
    (alias) => itemValue.includes(alias) || normalized.includes(itemValue.trim())
  );
}

function resolveDressTarget(
  occasion: string,
  dressCode: string
): Formality | null {
  const dress = dressCode.trim().toLowerCase();
  if (dress) {
    if (dress.includes("formal") && !dress.includes("casual")) return "formal";
    if (dress.includes("smart") || dress.includes("business")) {
      return "smart-casual";
    }
    if (dress.includes("casual")) return "casual";
  }

  const event = occasion.trim().toLowerCase();
  if (event.includes("dinner") || event.includes("evening")) {
    return "smart-casual";
  }
  if (event.includes("work") || event.includes("studio")) {
    return "smart-casual";
  }
  if (event.includes("weekend") || event.includes("travel")) {
    return "casual";
  }
  return null;
}

function resolveWeatherSeasons(weatherContext: string): Season[] | null {
  const weather = weatherContext.trim().toLowerCase();
  if (!weather) return null;
  if (weather.includes("cold") || weather.includes("38")) {
    return ["fall", "winter"];
  }
  if (weather.includes("cool") || weather.includes("54")) {
    return ["fall", "winter", "spring"];
  }
  if (
    weather.includes("mild") ||
    weather.includes("sunny") ||
    weather.includes("68")
  ) {
    return ["spring", "summer"];
  }
  if (weather.includes("rain") || weather.includes("wind")) {
    return ["spring", "fall"];
  }
  return null;
}

function preferenceMatchScore(
  item: WardrobeItem,
  prefs: StylePreferences
): number {
  let score = 0;
  const preferredStyles = prefs.preferredStyles ?? [];
  const avoidStyles = prefs.avoidStyles ?? [];
  const preferredColors = prefs.preferredColors ?? [];
  const avoidedColors = prefs.avoidedColors ?? [];

  if (preferredStyles.some((style) => itemMatchesStyle(item, style))) {
    score += 0.5;
  }
  if (avoidStyles.some((style) => itemMatchesStyle(item, style))) {
    score -= 1.5;
  }
  if (preferredColors.some((color) => itemMatchesColor(item.color, color))) {
    score += 0.5;
  }
  if (avoidedColors.some((color) => itemMatchesColor(item.color, color))) {
    score -= 1.5;
  }
  return score;
}

/** Per-item soft preference/constraint score normalized to 0..10. */
function itemMatchScore(
  item: WardrobeItem,
  constraints: NormalizedConstraints,
  prefs: StylePreferences
): number {
  let score = 0;

  if (constraints.styles.length > 0) {
    const matches = constraints.styles.filter((style) =>
      itemMatchesStyle(item, style)
    ).length;
    score += Math.min(matches * 2, 4);
  } else {
    score += 1;
  }

  if (constraints.colors.length > 0) {
    if (constraints.colors.some((color) => itemMatchesColor(item.color, color))) {
      score += 2;
    }
  } else {
    score += 1;
  }

  const dressTarget = resolveDressTarget(
    constraints.occasion,
    constraints.dressCode
  );
  if (dressTarget) {
    const distance = Math.abs(
      FORMALITY_RANK[item.formality] - FORMALITY_RANK[dressTarget]
    );
    score += distance === 0 ? 2 : distance === 1 ? 1 : 0;
  } else {
    score += 1;
  }

  const weatherSeasons = resolveWeatherSeasons(constraints.weatherContext);
  if (weatherSeasons) {
    if (item.seasons.some((season) => weatherSeasons.includes(season))) {
      score += 1;
    }
  } else {
    score += 0.5;
  }

  score += preferenceMatchScore(item, prefs);
  return clamp(score, 0, 10);
}

function buildWearStats(
  items: readonly WardrobeItem[],
  events: readonly ItemEvent[]
): Map<string, WearStats> {
  const stats = new Map<string, WearStats>();
  for (const item of items) {
    const parsed = item.lastWornAt ? Date.parse(item.lastWornAt) : NaN;
    stats.set(item.id, {
      lastWornMs: Number.isFinite(parsed) ? parsed : null,
      wornCount: item.wearCount,
    });
  }

  const eventWornCounts = new Map<string, number>();
  for (const event of events) {
    if (event.type !== "worn") continue;
    eventWornCounts.set(
      event.itemId,
      (eventWornCounts.get(event.itemId) ?? 0) + 1
    );
    const stat = stats.get(event.itemId);
    if (!stat) continue;
    const eventMs = Date.parse(event.createdAt);
    if (
      Number.isFinite(eventMs) &&
      (stat.lastWornMs === null || eventMs > stat.lastWornMs)
    ) {
      stat.lastWornMs = eventMs;
    }
  }

  for (const [itemId, count] of eventWornCounts) {
    const stat = stats.get(itemId);
    if (stat) stat.wornCount = Math.max(stat.wornCount, count);
  }

  return stats;
}

/**
 * 0..1 recency pressure. Never-worn or 30+ day old items get 0; items worn
 * recently with high wear counts approach 1.
 */
function rotationPenaltyRatio(
  stats: WearStats | undefined,
  nowMs: number
): number {
  if (!stats || stats.lastWornMs === null || !Number.isFinite(nowMs)) return 0;
  const daysSince = Math.max(0, (nowMs - stats.lastWornMs) / DAY_MS);
  const recency = clamp(
    (DECAY_WINDOW_DAYS - daysSince) / DECAY_WINDOW_DAYS,
    0,
    1
  );
  if (recency <= 0) return 0;
  const wearPressure = clamp(stats.wornCount / 8, 0, 1);
  return recency * (0.5 + 0.5 * wearPressure);
}

function termMatchesItem(item: WardrobeItem, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return false;
  const haystack =
    `${item.name} ${item.subcategory} ${item.fabric} ${item.color}`.toLowerCase();
  return haystack.includes(needle);
}

function countRuleViolations(
  candidate: PoolCandidate,
  constraints: NormalizedConstraints
): RuleViolations {
  let features = 0;
  for (const featureId of constraints.featureItemIds) {
    if (!candidate.items.some((item) => item.id === featureId)) {
      features += 1;
    }
  }

  const excludedCategories = new Set(constraints.excludeCategories);
  const violatedCategories = new Set<string>();
  for (const item of candidate.items) {
    if (excludedCategories.has(item.category)) {
      violatedCategories.add(item.category);
    }
  }

  let terms = 0;
  for (const term of constraints.excludeTerms) {
    if (candidate.items.some((item) => termMatchesItem(item, term))) {
      terms += 1;
    }
  }

  return { features, categories: violatedCategories.size, terms };
}

function buildOptionalVariants(
  core: readonly WardrobeItem[],
  optionalGroups: ReadonlyArray<readonly WardrobeItem[]>
): WardrobeItem[][] {
  let variants: WardrobeItem[][] = [[...core]];
  for (const group of optionalGroups) {
    if (group.length === 0) continue;
    const next: WardrobeItem[][] = [];
    for (const variant of variants) {
      next.push(variant);
      for (const option of group) {
        if (variant.some((item) => item.id === option.id)) continue;
        next.push([...variant, option]);
      }
    }
    variants = next;
  }
  return variants;
}

function buildCandidatePool(
  items: readonly WardrobeItem[]
): PoolCandidate[] {
  const available = Array.from(
    new Map(
      items
        .filter((item) => item.status === "available")
        .map((item) => [item.id, item])
    ).values()
  );

  const byCategory = (category: WardrobeItem["category"]) =>
    available.filter((item) => item.category === category);

  const tops = byCategory("tops");
  const bottoms = byCategory("bottoms");
  const onePieces = byCategory("one-piece");
  const footwear = byCategory("footwear");
  const outerwear = byCategory("outerwear");
  const baseLayers = byCategory("base-layers");
  const accessories = byCategory("accessories");
  const optionalGroups = [outerwear, baseLayers, accessories] as const;
  const footwearOptions: ReadonlyArray<WardrobeItem | null> =
    footwear.length > 0 ? footwear : [null];

  const pool: PoolCandidate[] = [];
  // Reserve room so a large separates wardrobe cannot starve one-piece looks.
  const separatesCap = Math.floor(MAX_POOL_SIZE * 0.7);

  const pushVariants = (
    core: WardrobeItem[],
    isOnePieceVariant: boolean,
    cap: number
  ): boolean => {
    for (const variant of buildOptionalVariants(core, optionalGroups)) {
      if (pool.length >= cap) return true;
      pool.push({ items: variant, isOnePieceVariant });
    }
    return pool.length >= cap;
  };

  // Separates: top + bottom + footwear (plus optional layers/accessories).
  if (tops.length > 0 && bottoms.length > 0) {
    outer: for (const top of tops) {
      for (const bottom of bottoms) {
        for (const foot of footwearOptions) {
          const core = foot ? [top, bottom, foot] : [top, bottom];
          if (pushVariants(core, false, separatesCap)) break outer;
        }
      }
    }
  }

  // One-piece: substitutes for top + bottom, paired with footwear.
  if (pool.length < MAX_POOL_SIZE && onePieces.length > 0) {
    outer: for (const piece of onePieces) {
      for (const foot of footwearOptions) {
        const core = foot ? [piece, foot] : [piece];
        if (pushVariants(core, true, MAX_POOL_SIZE)) break outer;
      }
    }
  }

  return pool;
}

function buildExplanation(candidate: PoolCandidate): string {
  const names = candidate.items.map((item) => item.name).join(" + ");
  return candidate.isOnePieceVariant
    ? `One-piece look: ${names}`
    : `Outfit: ${names}`;
}

/**
 * Pure deterministic outfit recommender.
 *
 * 1. Builds candidate outfits from available items. One-piece items are a
 *    first-class alternative to top + bottom; outerwear, base layers, and
 *    accessories are optional additions.
 * 2. Scores each candidate from soft constraint/style match and a 6/10
 *    rotation penalty derived from `lastWornAt`/`wearCount` plus `worn` events.
 * 3. Keeps as many hard constraints as possible. Hard rules are violated only
 *    as far as necessary: feature items are kept first, then category
 *    exclusions, then term exclusions (so `no denim` relaxes to denim while
 *    other constraints still hold).
 */
export function generateCandidates(
  state: EngineState,
  options: GenerateCandidatesOptions = {}
): CandidateOutfit[] {
  const constraints = normalizeConstraints(state.constraints);
  const pool = buildCandidatePool(state.wardrobeItems);
  if (pool.length === 0) return [];
  const limit = Math.max(1, Math.trunc(options.limit ?? DEFAULT_LIMIT));
  const offset = Math.max(0, Math.trunc(options.offset ?? 0));

  const nowMs = state.now ? Date.parse(state.now) : Date.now();
  const referenceNowMs = Number.isFinite(nowMs) ? nowMs : Date.now();
  const prefs: StylePreferences = state.stylePreferences;
  const wearStats = buildWearStats(
    state.wardrobeItems,
    state.history?.events ?? []
  );

  const matchScores = new Map<string, number>();
  const penalties = new Map<string, number>();
  for (const item of state.wardrobeItems) {
    matchScores.set(item.id, itemMatchScore(item, constraints, prefs));
    penalties.set(
      item.id,
      rotationPenaltyRatio(wearStats.get(item.id), referenceNowMs)
    );
  }

  const scored = pool.map((candidate) => {
    const itemCount = candidate.items.length;
    let matchSum = 0;
    let penaltySum = 0;
    for (const item of candidate.items) {
      matchSum += matchScores.get(item.id) ?? 0;
      penaltySum += penalties.get(item.id) ?? 0;
    }
    const matchAvg = itemCount > 0 ? matchSum / itemCount : 0;
    const rotationAvg = itemCount > 0 ? penaltySum / itemCount : 0;
    const featureCount = constraints.featureItemIds.filter((featureId) =>
      candidate.items.some((item) => item.id === featureId)
    ).length;
    const featureBonus = Math.min(featureCount, 3) * 3;

    const rawScore =
      55 +
      matchAvg * 5 +
      featureBonus -
      rotationAvg * ROTATION_STRICTNESS * 50;
    const score = clamp(Math.round(rawScore), 0, 100);
    return {
      candidate,
      score,
      violations: countRuleViolations(candidate, constraints),
      explanation: buildExplanation(candidate),
      tieKey: candidate.items
        .map((item) => item.id)
        .sort()
        .join("|"),
    };
  });

  let fewestViolations = scored[0].violations;
  for (const entry of scored) {
    if (compareViolations(entry.violations, fewestViolations) < 0) {
      fewestViolations = entry.violations;
    }
  }

  const eligible = scored.filter(
    (entry) => compareViolations(entry.violations, fewestViolations) === 0
  );
  eligible.sort(
    (a, b) =>
      b.score - a.score ||
      a.candidate.items.length - b.candidate.items.length ||
      a.tieKey.localeCompare(b.tieKey)
  );

  const ordered = eligible.map(({ candidate, score, explanation }) => ({
    items: candidate.items,
    score,
    explanation,
    isOnePieceVariant: candidate.isOnePieceVariant,
  }));
  const rotated =
    offset > 0 && ordered.length > 1
      ? [
          ...ordered.slice(offset % ordered.length),
          ...ordered.slice(0, offset % ordered.length),
        ]
      : ordered;
  return rotated.slice(0, limit);
}
