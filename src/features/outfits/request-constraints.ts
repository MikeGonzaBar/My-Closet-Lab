import { CATEGORY_LABELS } from "@/lib/catalog";
import type {
  ItemCategory,
  OutfitConstraints,
  WardrobeItem,
} from "@/types/domain";

export const OCCASION_OPTIONS = [
  "Dinner / Evening",
  "Work / Studio",
  "Weekend Casual",
  "Travel",
] as const;

export const DRESS_CODE_OPTIONS = [
  "Casual",
  "Smart Casual",
  "Business Casual",
  "Formal",
] as const;

export const WEATHER_CONTEXT_OPTIONS = [
  "Cool evening (54°F)",
  "Mild & sunny (68°F)",
  "Rainy / Windy",
  "Cold (38°F)",
] as const;

export const DEFAULT_REQUEST_PROMPT =
  "I'm going to a casual dinner tonight. I want something minimalist, mostly dark colors, and I don't want jeans.";

export const QUICK_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  {
    label: "Rainy commute",
    prompt: "Rainy morning commute, warm layers, water-friendly footwear.",
  },
  {
    label: "Weekend coffee",
    prompt: "Weekend coffee & errands, relaxed denim and flannel.",
  },
  {
    label: "Navy Cardigan",
    prompt: "Style my Navy Cardigan for a smart casual Friday.",
  },
];

export interface ExtractedRequest {
  occasion: string;
  dressCode: string;
  weatherContext: string;
  excludeTerms: string[];
  excludeCategories: ItemCategory[];
  styles: string[];
  colors: string[];
  featureItemIds: string[];
}

export type PreferenceChipKind =
  | "excludeTerm"
  | "excludeCategory"
  | "style"
  | "colors"
  | "feature";

export interface PreferenceChip {
  id: string;
  label: string;
  kind: PreferenceChipKind;
  /** Term key, category, style, or featured item id; empty for the grouped colors chip. */
  value: string;
}

interface ExclusionTarget {
  key: string;
  label: string;
  pattern: RegExp;
  kind: "term" | "category";
  category?: ItemCategory;
}

const EXCLUSION_TARGETS: readonly ExclusionTarget[] = [
  {
    key: "denim",
    label: "Denim",
    pattern: /\b(?:denim|jeans?)\b/gi,
    kind: "term",
  },
  {
    key: "boots",
    label: "Boots",
    pattern: /\b(?:boots?|chukkas?)\b/gi,
    kind: "term",
  },
  { key: "suede", label: "Suede", pattern: /\bsuede\b/gi, kind: "term" },
  { key: "leather", label: "Leather", pattern: /\bleather\b/gi, kind: "term" },
  { key: "wool", label: "Wool", pattern: /\bwool(?:en)?\b/gi, kind: "term" },
  { key: "flannel", label: "Flannel", pattern: /\bflannel\b/gi, kind: "term" },
  {
    key: "cardigan",
    label: "Cardigan",
    pattern: /\bcardigans?\b/gi,
    kind: "term",
  },
  { key: "chinos", label: "Chinos", pattern: /\bchinos?\b/gi, kind: "term" },
  {
    key: "outerwear",
    label: "Outerwear",
    pattern: /\b(?:outerwear|layers?|layering|jackets?|coats?|truckers?)\b/gi,
    kind: "category",
    category: "outerwear",
  },
  { key: "shorts", label: "Shorts", pattern: /\bshorts\b/gi, kind: "term" },
];

const TERM_LABELS: Record<string, string> = Object.fromEntries(
  EXCLUSION_TARGETS.filter((target) => target.kind === "term").map(
    (target) => [target.key, target.label]
  )
);

const STYLE_RULES: ReadonlyArray<{ style: string; pattern: RegExp }> = [
  {
    style: "Minimalist",
    pattern:
      /\b(?:minimal(?:ist)?|clean|simple|understated|pared[-\s]?back|monochrome)\b/gi,
  },
  {
    style: "Relaxed",
    pattern:
      /\b(?:relaxed|laid[-\s]?back|effortless|easy|comfortable|comfy|low[-\s]?key)\b/gi,
  },
  { style: "Layered", pattern: /\b(?:layers?|layering|layered)\b/gi },
  {
    style: "Heritage",
    pattern: /\b(?:heritage|rustic|earthy|outdoorsy|workwear)\b/gi,
  },
];

const COLOR_RULES: ReadonlyArray<{
  color: string;
  pattern: RegExp;
  featuredAliases: readonly string[];
}> = [
  {
    color: "Navy",
    pattern: /\b(?:navy|blue)\b/gi,
    featuredAliases: ["navy", "blue"],
  },
  {
    color: "Indigo",
    pattern: /\bindigo\b/gi,
    featuredAliases: ["indigo"],
  },
  {
    color: "Charcoal",
    pattern: /\b(?:charcoal|gr[ae]y)\b/gi,
    featuredAliases: ["charcoal", "gray", "grey"],
  },
  {
    color: "Black",
    pattern: /\bblack\b/gi,
    featuredAliases: ["black"],
  },
  {
    color: "Olive",
    pattern: /\bolive\b/gi,
    featuredAliases: ["olive"],
  },
  {
    color: "Terracotta",
    pattern: /\b(?:terracotta|rust)\b/gi,
    featuredAliases: ["terracotta", "rust"],
  },
  {
    color: "Oatmeal",
    pattern: /\b(?:oatmeal|cream|ivory)\b/gi,
    featuredAliases: ["oatmeal", "cream", "ivory"],
  },
  {
    color: "Tan",
    pattern: /\b(?:tan|camel|brown)\b/gi,
    featuredAliases: ["tan", "camel", "brown"],
  },
];

const DARK_PALETTE_PATTERN =
  /\b(?:(?:mostly|all|in)\s+dark|(?:dark|deeper?)\s+(?:colou?rs?|tones?|palette|shades?)|dark[-\s]?toned)\b/gi;
const LIGHT_PALETTE_PATTERN =
  /\b(?:(?:light|neutral|soft)\s+(?:colou?rs?|tones?|palette|shades?)|mostly\s+(?:light|neutral)|neutral[-\s]?toned)\b/gi;
const EARTHY_PALETTE_PATTERN =
  /\b(?:(?:warm|earthy)\s+(?:colou?rs?|tones?|palette|shades?)|earthy[-\s]?toned)\b/gi;

const NEGATION_PATTERN =
  /\b(?:no|not|never|without|avoid|avoiding|skip|skipping|exclude|excluding|don'?t|do\s+not|doesn'?t|isn'?t|aren'?t|can'?t|won'?t|wouldn'?t)\b/i;
const CONTRAST_PATTERN = /\b(?:but|though|although|instead|rather|except)\b/gi;

const FEATURE_TRIGGER_PATTERNS: readonly RegExp[] = [
  /\b(?:style|wear|feature|showcase|include)\s+(?:(?:my|the|this|that)\s+)?([^.!?;\n]+)/gi,
  /\b(?:build|make|create|put\s+together)\s+(?:an?\s+)?(?:outfit|look)\s+(?:around|with|featuring|including)\s+(?:(?:my|the|this|that)\s+)?([^.!?;\n]+)/gi,
  /\bpair\s+(?:my|the|this|that)\s+([^.!?;\n]+)/gi,
];
const FEATURE_CUT_PATTERN =
  /\b(?:for|to|at|in|on|with|tonight|today|tomorrow|because|since|when|while|this\s+(?:morning|afternoon|evening|weekend))\b/i;
const FEATURE_STOP_WORDS = new Set([
  "the",
  "and",
  "with",
  "for",
  "shirt",
  "shirts",
  "piece",
  "pieces",
  "outfit",
  "outfits",
  "look",
  "item",
  "items",
  "clothes",
  "clothing",
  "something",
  "anything",
  "wear",
  "style",
  "this",
  "that",
  "new",
  "favorite",
  "favourite",
  "pair",
  "pants",
  "bottom",
  "bottoms",
  "top",
  "tops",
]);

/** Iterates every regex match without relying on the shared `lastIndex`. */
function forEachMatch(
  pattern: RegExp,
  text: string,
  callback: (match: RegExpExecArray) => void
): void {
  const flags = pattern.flags.includes("g")
    ? pattern.flags
    : `${pattern.flags}g`;
  const regex = new RegExp(pattern.source, flags);
  let match: RegExpExecArray | null = regex.exec(text);
  while (match !== null) {
    callback(match);
    if (match[0].length === 0) regex.lastIndex += 1;
    match = regex.exec(text);
  }
}

/**
 * Looks at the current clause before a match and reports whether it is
 * negated (e.g. "no denim", "I don't want jeans"). Positive mentions such as
 * "relaxed denim and flannel" return false.
 */
function isNegated(text: string, matchIndex: number): boolean {
  let clauseStart = 0;
  for (let index = matchIndex - 1; index >= 0 && matchIndex - index <= 60; index -= 1) {
    const char = text[index];
    if (
      char === "." ||
      char === "," ||
      char === ";" ||
      char === "!" ||
      char === "?" ||
      char === "\n"
    ) {
      clauseStart = index + 1;
      break;
    }
  }
  let before = text.slice(clauseStart, matchIndex);
  let lastContrastEnd = -1;
  forEachMatch(CONTRAST_PATTERN, before, (match) => {
    lastContrastEnd = match.index + match[0].length;
  });
  if (lastContrastEnd > 0) {
    before = before.slice(lastContrastEnd);
  }
  return NEGATION_PATTERN.test(before);
}

function detectOccasion(text: string): string {
  if (
    /\b(?:dinner|supper|evening|tonight|date\s*night|drinks?|cocktail|anniversary|night\s*out|party|gala|celebration)\b/i.test(
      text
    )
  ) {
    return "Dinner / Evening";
  }
  if (
    /\b(?:work|office|studio|meeting|interview|presentation|commute|conference|client|boardroom|friday)\b/i.test(
      text
    )
  ) {
    return "Work / Studio";
  }
  if (
    /\b(?:travel|flight|airport|train|trip|vacation|road\s*trip|layover|journey)\b/i.test(
      text
    )
  ) {
    return "Travel";
  }
  if (
    /\b(?:weekend|coffee|errands?|brunch|lunch|market|gallery|museum|park|walk|saturday|sunday)\b/i.test(
      text
    )
  ) {
    return "Weekend Casual";
  }
  return "Weekend Casual";
}

function detectDressCode(text: string, occasion: string): string {
  if (/\b(?:business\s+casual|smart\s+business)\b/i.test(text)) {
    return "Business Casual";
  }
  if (/\b(?:smart[-\s]?casual|business\s+attire)\b/i.test(text)) {
    return "Smart Casual";
  }
  if (
    /\b(?:black\s*tie|formal|wedding|gala|dressy|cocktail\s+attire|white\s*tie)\b/i.test(
      text
    )
  ) {
    return "Formal";
  }
  if (
    /\b(?:casual|relaxed|laid[-\s]?back|low[-\s]?key)\b/i.test(text)
  ) {
    return occasion === "Dinner / Evening" ? "Smart Casual" : "Casual";
  }
  if (occasion === "Dinner / Evening") return "Smart Casual";
  if (occasion === "Work / Studio") return "Business Casual";
  return "Casual";
}

function detectWeather(text: string): string {
  if (
    /\b(?:rain|rainy|raining|drizzle|storm|stormy|windy|wind|wet|showers?|umbrella)\b/i.test(
      text
    )
  ) {
    return "Rainy / Windy";
  }
  if (
    /\b(?:cold|freezing|chilly|frost|snow|snowy|winter|frigid)\b/i.test(text)
  ) {
    return "Cold (38°F)";
  }
  if (
    /\b(?:warm|hot|sunny|sun|summer|bright|heat|heatwave)\b/i.test(text)
  ) {
    return "Mild & sunny (68°F)";
  }
  if (/\b(?:cool|crisp|breezy|breeze|autumn|fall)\b/i.test(text)) {
    return "Cool evening (54°F)";
  }
  if (
    /\b(?:morning|coffee|brunch|afternoon|lunch|weekend|saturday|sunday|daylight|friday|errands?)\b/i.test(
      text
    )
  ) {
    return "Mild & sunny (68°F)";
  }
  return "Cool evening (54°F)";
}

function tokenizeFeatureText(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !FEATURE_STOP_WORDS.has(token));
}

function matchItemsInChunk(
  chunk: string,
  items: readonly WardrobeItem[]
): string[] {
  const chunkTokens = new Set(tokenizeFeatureText(chunk));
  if (chunkTokens.size === 0) return [];

  const candidates = items
    .filter((item) => item.status !== "archived")
    .map((item) => ({
      item,
      tokens: new Set(
        tokenizeFeatureText(`${item.name} ${item.subcategory} ${item.color}`)
      ),
    }));
  if (candidates.length === 0) return [];

  const frequency = new Map<string, number>();
  for (const candidate of candidates) {
    for (const token of candidate.tokens) {
      frequency.set(token, (frequency.get(token) ?? 0) + 1);
    }
  }

  const matches: Array<{ itemId: string; score: number }> = [];
  for (const candidate of candidates) {
    let score = 0;
    let matchedCount = 0;
    for (const token of candidate.tokens) {
      if (!chunkTokens.has(token)) continue;
      matchedCount += 1;
      score += 1 / (frequency.get(token) ?? 1);
    }
    // Two matching tokens, or one token that uniquely identifies an item.
    if (matchedCount >= 2 || (matchedCount >= 1 && score >= 0.99)) {
      matches.push({ itemId: candidate.item.id, score });
    }
  }

  matches.sort(
    (a, b) => b.score - a.score || a.itemId.localeCompare(b.itemId)
  );
  return matches.map((match) => match.itemId);
}

interface FeatureDetection {
  featureItemIds: string[];
  /** Character ranges of trigger matches, used to avoid duplicate color chips. */
  ranges: Array<{ start: number; end: number }>;
}

function detectFeatures(
  text: string,
  items: readonly WardrobeItem[]
): FeatureDetection {
  const featureItemIds: string[] = [];
  const ranges: Array<{ start: number; end: number }> = [];

  for (const trigger of FEATURE_TRIGGER_PATTERNS) {
    forEachMatch(trigger, text, (match) => {
      const start = match.index;
      if (isNegated(text, start)) return;
      const rawChunk = match[1] ?? "";
      const cutIndex = rawChunk.search(FEATURE_CUT_PATTERN);
      const chunk = cutIndex === -1 ? rawChunk : rawChunk.slice(0, cutIndex);
      const matchedIds = matchItemsInChunk(chunk, items);
      if (matchedIds.length === 0) return;
      ranges.push({ start, end: start + match[0].length });
      for (const id of matchedIds) {
        if (!featureItemIds.includes(id)) featureItemIds.push(id);
      }
    });
  }

  return { featureItemIds, ranges };
}

function detectExclusions(text: string): {
  excludeTerms: string[];
  excludeCategories: ItemCategory[];
} {
  const excludeTerms: string[] = [];
  const excludeCategories: ItemCategory[] = [];

  for (const target of EXCLUSION_TARGETS) {
    let matched = false;
    forEachMatch(target.pattern, text, (match) => {
      if (matched) return;
      if (isNegated(text, match.index)) matched = true;
    });
    if (!matched) continue;
    if (target.kind === "category" && target.category) {
      if (!excludeCategories.includes(target.category)) {
        excludeCategories.push(target.category);
      }
    } else if (!excludeTerms.includes(target.key)) {
      excludeTerms.push(target.key);
    }
  }

  return { excludeTerms, excludeCategories };
}

function detectStyles(text: string): string[] {
  const found: Array<{ style: string; index: number }> = [];
  for (const rule of STYLE_RULES) {
    let firstIndex: number | null = null;
    forEachMatch(rule.pattern, text, (match) => {
      if (firstIndex !== null || isNegated(text, match.index)) return;
      firstIndex = match.index;
    });
    if (firstIndex !== null) {
      found.push({ style: rule.style, index: firstIndex });
    }
  }
  found.sort((a, b) => a.index - b.index);
  return found.map((entry) => entry.style);
}

function isInsideRanges(
  index: number,
  ranges: ReadonlyArray<{ start: number; end: number }>
): boolean {
  return ranges.some((range) => index >= range.start && index < range.end);
}

function detectColors(
  text: string,
  featureRanges: ReadonlyArray<{ start: number; end: number }>,
  featureItems: readonly WardrobeItem[]
): string[] {
  const found: Array<{ color: string; index: number }> = [];
  const featureColorText = featureItems
    .map((item) => `${item.name} ${item.color}`.toLowerCase())
    .join(" ");

  const addPalette = (
    pattern: RegExp,
    colors: readonly string[]
  ): void => {
    forEachMatch(pattern, text, (match) => {
      if (isNegated(text, match.index)) return;
      for (const color of colors) {
        found.push({ color, index: match.index });
      }
    });
  };

  addPalette(DARK_PALETTE_PATTERN, ["Charcoal", "Navy", "Black"]);
  addPalette(LIGHT_PALETTE_PATTERN, ["Oatmeal", "Tan", "Olive"]);
  addPalette(EARTHY_PALETTE_PATTERN, ["Terracotta", "Oatmeal", "Olive"]);

  for (const rule of COLOR_RULES) {
    forEachMatch(rule.pattern, text, (match) => {
      if (isNegated(text, match.index)) return;
      if (isInsideRanges(match.index, featureRanges)) return;
      if (
        featureItems.length > 0 &&
        rule.featuredAliases.some((alias) =>
          featureColorText.includes(alias)
        )
      ) {
        return;
      }
      found.push({ color: rule.color, index: match.index });
    });
  }

  found.sort((a, b) => a.index - b.index);
  const colors: string[] = [];
  for (const entry of found) {
    if (!colors.includes(entry.color)) colors.push(entry.color);
  }
  return colors;
}

/**
 * Deterministic UI-first prompt interpretation. Extracts editable dropdown
 * values plus preference/exclusion chips from natural language.
 */
export function parseOutfitRequest(
  prompt: string,
  items: readonly WardrobeItem[]
): ExtractedRequest {
  const text = prompt.trim();
  const occasion = detectOccasion(text);
  const dressCode = detectDressCode(text, occasion);
  const weatherContext = detectWeather(text);
  const { excludeTerms, excludeCategories } = detectExclusions(text);
  const styles = detectStyles(text);
  const { featureItemIds, ranges } = detectFeatures(text, items);
  const featureItems = featureItemIds
    .map((id) => items.find((item) => item.id === id))
    .filter((item): item is WardrobeItem => Boolean(item));
  const colors = detectColors(text, ranges, featureItems);

  return {
    occasion,
    dressCode,
    weatherContext,
    excludeTerms,
    excludeCategories,
    styles,
    colors,
    featureItemIds,
  };
}

/** Rounds-trips extracted UI state into the stored `OutfitConstraints` shape. */
export function extractedToConstraints(
  extracted: ExtractedRequest
): OutfitConstraints {
  return {
    occasion: extracted.occasion,
    dressCode: extracted.dressCode,
    weatherContext: extracted.weatherContext,
    ...(extracted.excludeTerms.length > 0
      ? { excludeTerms: [...extracted.excludeTerms] }
      : {}),
    ...(extracted.excludeCategories.length > 0
      ? { excludeCategories: [...extracted.excludeCategories] }
      : {}),
    ...(extracted.styles.length > 0 ? { styles: [...extracted.styles] } : {}),
    ...(extracted.colors.length > 0 ? { colors: [...extracted.colors] } : {}),
    ...(extracted.featureItemIds.length > 0
      ? { featureItemIds: [...extracted.featureItemIds] }
      : {}),
  };
}

/** Restores editable request state from a stored occasion request or batch. */
export function constraintsToExtracted(
  constraints: OutfitConstraints | null | undefined
): ExtractedRequest {
  return {
    occasion: constraints?.occasion ?? OCCASION_OPTIONS[0],
    dressCode: constraints?.dressCode ?? "Smart Casual",
    weatherContext: constraints?.weatherContext ?? WEATHER_CONTEXT_OPTIONS[0],
    excludeTerms: [...(constraints?.excludeTerms ?? [])],
    excludeCategories: [...(constraints?.excludeCategories ?? [])],
    styles: [...(constraints?.styles ?? [])],
    colors: [...(constraints?.colors ?? [])],
    featureItemIds: [...(constraints?.featureItemIds ?? [])],
  };
}

/** Builds the removable preference chips shown under Refined constraints. */
export function getPreferenceChips(
  extracted: ExtractedRequest,
  items: readonly WardrobeItem[]
): PreferenceChip[] {
  const chips: PreferenceChip[] = [];

  for (const term of extracted.excludeTerms) {
    const label = TERM_LABELS[term] ?? term.charAt(0).toUpperCase() + term.slice(1);
    chips.push({
      id: `exclude:${term}`,
      label: `Exclude: ${label}`,
      kind: "excludeTerm",
      value: term,
    });
  }

  for (const category of extracted.excludeCategories) {
    chips.push({
      id: `exclude-category:${category}`,
      label: `Exclude: ${CATEGORY_LABELS[category]}`,
      kind: "excludeCategory",
      value: category,
    });
  }

  for (const itemId of extracted.featureItemIds) {
    const item = items.find((candidate) => candidate.id === itemId);
    chips.push({
      id: `feature:${itemId}`,
      label: `Feature: ${item?.name ?? "Featured piece"}`,
      kind: "feature",
      value: itemId,
    });
  }

  for (const style of extracted.styles) {
    chips.push({
      id: `style:${style}`,
      label: `Style: ${style}`,
      kind: "style",
      value: style,
    });
  }

  if (extracted.colors.length > 0) {
    chips.push({
      id: "colors",
      label: `Colors: ${extracted.colors.join(", ")}`,
      kind: "colors",
      value: "",
    });
  }

  return chips;
}

export function removePreferenceChip(
  extracted: ExtractedRequest,
  chip: PreferenceChip
): ExtractedRequest {
  switch (chip.kind) {
    case "excludeTerm":
      return {
        ...extracted,
        excludeTerms: extracted.excludeTerms.filter(
          (term) => term !== chip.value
        ),
      };
    case "excludeCategory":
      return {
        ...extracted,
        excludeCategories: extracted.excludeCategories.filter(
          (category) => category !== chip.value
        ),
      };
    case "style":
      return {
        ...extracted,
        styles: extracted.styles.filter((style) => style !== chip.value),
      };
    case "colors":
      return { ...extracted, colors: [] };
    case "feature":
      return {
        ...extracted,
        featureItemIds: extracted.featureItemIds.filter(
          (itemId) => itemId !== chip.value
        ),
      };
    default:
      return extracted;
  }
}

/** True when a piece violates a hard exclusion from the request. */
export function isItemExcludedByConstraints(
  item: WardrobeItem,
  constraints: OutfitConstraints | null | undefined
): boolean {
  if (!constraints) return false;
  if (constraints.excludeCategories?.includes(item.category)) return true;
  const terms = constraints.excludeTerms ?? [];
  if (terms.length === 0) return false;
  const haystack = `${item.name} ${item.subcategory} ${item.fabric} ${item.color}`.toLowerCase();
  return terms.some((term) => haystack.includes(term.toLowerCase()));
}

/** True when the item can appear in an outfit that satisfies the request. */
export function matchesConstraints(
  item: WardrobeItem,
  constraints: OutfitConstraints | null | undefined
): boolean {
  return !isItemExcludedByConstraints(item, constraints);
}
