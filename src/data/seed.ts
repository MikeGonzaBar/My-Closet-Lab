import {
  addDays,
  daysAgoIso,
  localDateKey,
} from "@/lib/dates";
import {
  MOCK_USER_ID,
  type BodyMeasurement,
  type GarmentMeasurement,
  type ItemCategory,
  type ItemEvent,
  type ItemImage,
  type Formality,
  type MockDatabase,
  type Outfit,
  type OutfitFeedback,
  type OutfitItem,
  type SavedInspiration,
  type Season,
  type StylePreferences,
  type WardrobeItem,
} from "@/types/domain";
import { createBatchRecords } from "./outfit-templates";

export const MOCK_SCHEMA_VERSION = 1;

interface ItemSeed {
  id: string;
  name: string;
  category: ItemCategory;
  subcategory: string;
  color: string;
  brand: string;
  size: string;
  fit: string;
  fabric: string;
  seasons: Season[];
  styleTags: string[];
  formality: Formality;
  image: string;
  imageAlt: string;
  favorite: boolean;
  wearCount: number;
  wornDaysAgo: number;
}

const ITEM_SEEDS: readonly ItemSeed[] = [
  {
    id: "item-oatmeal-henley",
    name: "Oatmeal Waffle Henley",
    category: "tops",
    subcategory: "Henley",
    color: "Oatmeal",
    brand: "American Eagle",
    size: "M",
    fit: "Relaxed",
    fabric: "Cotton waffle knit",
    seasons: ["fall", "winter", "spring"],
    styleTags: ["Minimalist", "Smart Casual"],
    formality: "casual",
    image: "oatmeal-henley.webp",
    imageAlt: "Oatmeal waffle-knit henley laid flat on warm linen",
    favorite: true,
    wearCount: 6,
    wornDaysAgo: 2,
  },
  {
    id: "item-rust-flannel",
    name: "Rust Plaid Flannel",
    category: "tops",
    subcategory: "Flannel shirt",
    color: "Terracotta",
    brand: "American Eagle",
    size: "M",
    fit: "Relaxed",
    fabric: "Brushed cotton flannel",
    seasons: ["fall", "winter"],
    styleTags: ["Heritage", "Weekend Casual"],
    formality: "casual",
    image: "plaid-flannel-shirt.webp",
    imageAlt: "Rust and navy plaid flannel shirt laid flat on cream linen",
    favorite: false,
    wearCount: 4,
    wornDaysAgo: 1,
  },
  {
    id: "item-navy-cardigan",
    name: "Navy Ribbed Cardigan",
    category: "tops",
    subcategory: "Cardigan",
    color: "Deep Navy",
    brand: "J.Crew",
    size: "M",
    fit: "Regular",
    fabric: "Merino wool blend",
    seasons: ["fall", "winter"],
    styleTags: ["Minimalist", "Evening"],
    formality: "smart-casual",
    image: "navy-ribbed-cardigan.webp",
    imageAlt: "Deep navy ribbed cardigan with buttons laid flat on sunlit linen",
    favorite: false,
    wearCount: 2,
    wornDaysAgo: 38,
  },
  {
    id: "item-indigo-trucker",
    name: "Indigo Trucker Jacket",
    category: "outerwear",
    subcategory: "Denim jacket",
    color: "Washed Indigo",
    brand: "Levi's",
    size: "M",
    fit: "Regular",
    fabric: "Rigid cotton denim",
    seasons: ["spring", "fall", "winter"],
    styleTags: ["Smart Casual", "Layering"],
    formality: "casual",
    image: "denim-trucker-jacket.webp",
    imageAlt: "Washed indigo denim trucker jacket laid flat on cream linen",
    favorite: false,
    wearCount: 5,
    wornDaysAgo: 6,
  },
  {
    id: "item-straight-denim",
    name: "Relaxed Straight Denim",
    category: "bottoms",
    subcategory: "Jeans",
    color: "Mid Indigo",
    brand: "AE AirFlex+",
    size: "32×30",
    fit: "Relaxed",
    fabric: "Stretch cotton denim",
    seasons: ["spring", "summer", "fall", "winter"],
    styleTags: ["Everyday", "Smart Casual"],
    formality: "casual",
    image: "straight-denim.webp",
    imageAlt: "Relaxed straight-leg mid-indigo jeans laid flat on warm linen",
    favorite: true,
    wearCount: 9,
    wornDaysAgo: 3,
  },
  {
    id: "item-olive-chinos",
    name: "Army Olive Chinos",
    category: "bottoms",
    subcategory: "Chinos",
    color: "Olive",
    brand: "American Eagle",
    size: "32×30",
    fit: "Slim-Straight",
    fabric: "Cotton twill",
    seasons: ["spring", "fall", "winter"],
    styleTags: ["Smart Casual", "Weekend Casual"],
    formality: "smart-casual",
    image: "olive-chinos.webp",
    imageAlt: "Army olive chinos laid flat on sunlit linen",
    favorite: false,
    wearCount: 3,
    wornDaysAgo: 1,
  },
  {
    id: "item-charcoal-trousers",
    name: "Charcoal Pleated Trousers",
    category: "bottoms",
    subcategory: "Trousers",
    color: "Charcoal",
    brand: "COS",
    size: "32",
    fit: "Relaxed",
    fabric: "Wool-blend suiting",
    seasons: ["fall", "winter", "spring"],
    styleTags: ["Minimalist", "Evening"],
    formality: "smart-casual",
    image: "charcoal-trousers.webp",
    imageAlt: "Charcoal pleated trousers laid flat on cream linen",
    favorite: false,
    wearCount: 2,
    wornDaysAgo: 8,
  },
  {
    id: "item-suede-chukkas",
    name: "Tan Suede Chukka Boots",
    category: "footwear",
    subcategory: "Chukka boots",
    color: "Tan",
    brand: "Clarks",
    size: "10.5",
    fit: "Standard",
    fabric: "Calf suede",
    seasons: ["fall", "winter", "spring"],
    styleTags: ["Smart Casual", "Everyday"],
    formality: "smart-casual",
    image: "suede-chukka-boots.webp",
    imageAlt: "Pair of tan suede chukka boots with lace-up detail on warm linen",
    favorite: false,
    wearCount: 7,
    wornDaysAgo: 4,
  },
];

/** Seeded wardrobe item ids (also used to prerender the edit placeholder). */
export const MOCK_ITEM_IDS: readonly string[] = ITEM_SEEDS.map(
  (seed) => seed.id
);

const GARMENT_MEASUREMENT_SEEDS: ReadonlyArray<
  Pick<
    GarmentMeasurement,
    | "itemId"
    | "chest"
    | "waist"
    | "length"
    | "inseam"
    | "sleeve"
    | "shoulder"
    | "notes"
  >
> = [
  {
    itemId: "item-oatmeal-henley",
    chest: 39.5,
    waist: null,
    length: 27.5,
    inseam: null,
    sleeve: 24.5,
    shoulder: 18,
    notes: "Measured flat; leaves about 2 in of ease through the chest.",
  },
  {
    itemId: "item-rust-flannel",
    chest: 44,
    waist: null,
    length: 29.5,
    inseam: null,
    sleeve: 25,
    shoulder: 19,
    notes: "Cut roomy enough to layer over a waffle knit.",
  },
  {
    itemId: "item-navy-cardigan",
    chest: 41,
    waist: null,
    length: 26,
    inseam: null,
    sleeve: 24,
    shoulder: 17,
    notes: null,
  },
  {
    itemId: "item-indigo-trucker",
    chest: 44,
    waist: null,
    length: 25.5,
    inseam: null,
    sleeve: 25,
    shoulder: 18.5,
    notes: "Rigid denim—wear unbuttoned over heavier knits.",
  },
  {
    itemId: "item-straight-denim",
    chest: null,
    waist: 32,
    length: 41,
    inseam: 30,
    sleeve: null,
    shoulder: null,
    notes: "Sits just below the ankle with chukkas.",
  },
  {
    itemId: "item-olive-chinos",
    chest: null,
    waist: 32,
    length: 40.5,
    inseam: 30,
    sleeve: null,
    shoulder: null,
    notes: null,
  },
  {
    itemId: "item-charcoal-trousers",
    chest: null,
    waist: 32,
    length: 41,
    inseam: 29.5,
    sleeve: null,
    shoulder: null,
    notes: "Single pleat adds a little room at the hip.",
  },
  {
    itemId: "item-suede-chukkas",
    chest: null,
    waist: null,
    length: 11.5,
    inseam: null,
    sleeve: null,
    shoulder: null,
    notes: "Fits true to size (US 10.5).",
  },
];

function buildItems(now: Date): WardrobeItem[] {
  const createdAtFor = (index: number) => daysAgoIso(48 - index * 5, now);

  return ITEM_SEEDS.map((seed, index) => ({
    id: seed.id,
    userId: MOCK_USER_ID,
    name: seed.name,
    category: seed.category,
    subcategory: seed.subcategory,
    color: seed.color,
    brand: seed.brand,
    size: seed.size,
    fit: seed.fit,
    fabric: seed.fabric,
    seasons: seed.seasons,
    styleTags: seed.styleTags,
    formality: seed.formality,
    status: "available",
    imageUrl: `/images/mock/${seed.image}`,
    imageAlt: seed.imageAlt,
    favorite: seed.favorite,
    wearCount: seed.wearCount,
    lastWornAt: daysAgoIso(seed.wornDaysAgo, now),
    archivedAt: null,
    createdAt: createdAtFor(index),
    updatedAt: daysAgoIso(seed.wornDaysAgo, now),
  }));
}

function buildItemImages(items: WardrobeItem[]): ItemImage[] {
  return items.map((item) => ({
    id: `image-${item.id}`,
    userId: MOCK_USER_ID,
    itemId: item.id,
    storagePath: item.imageUrl.replace(/^\/images\//, ""),
    url: item.imageUrl,
    thumbnailPath: null,
    thumbnailUrl: null,
    thumbnailWidth: null,
    thumbnailHeight: null,
    alt: item.imageAlt,
    isPrimary: true,
    width: 896,
    height: 1200,
    createdAt: item.createdAt,
  }));
}

function buildGarmentMeasurements(now: Date): GarmentMeasurement[] {
  return GARMENT_MEASUREMENT_SEEDS.map((seed, index) => ({
    id: `garment-measurement-${index + 1}`,
    userId: MOCK_USER_ID,
    itemId: seed.itemId,
    unit: "in",
    chest: seed.chest,
    waist: seed.waist,
    length: seed.length,
    inseam: seed.inseam,
    sleeve: seed.sleeve,
    shoulder: seed.shoulder,
    notes: seed.notes,
    createdAt: daysAgoIso(30 - index * 2, now),
  }));
}

function buildBodyMeasurements(now: Date): BodyMeasurement[] {
  return [
    {
      id: "measurement-1",
      userId: MOCK_USER_ID,
      recordedAt: daysAgoIso(90, now),
      unit: "in",
      heightCm: 178,
      weightKg: 77.6,
      chestCm: 99.1,
      waistCm: 82.6,
      hipCm: 96.5,
      inseamCm: 81.3,
      shoulderCm: 45.7,
      notes: "Baseline at the start of the season.",
      createdAt: daysAgoIso(90, now),
    },
    {
      id: "measurement-2",
      userId: MOCK_USER_ID,
      recordedAt: daysAgoIso(45, now),
      unit: "in",
      heightCm: 178,
      weightKg: 76.8,
      chestCm: 99.1,
      waistCm: 81.9,
      hipCm: 96.5,
      inseamCm: 81.3,
      shoulderCm: 45.7,
      notes: "Six weeks of regular walking.",
      createdAt: daysAgoIso(45, now),
    },
    {
      id: "measurement-3",
      userId: MOCK_USER_ID,
      recordedAt: daysAgoIso(7, now),
      unit: "in",
      heightCm: 178,
      weightKg: 76.2,
      chestCm: 99.1,
      waistCm: 81.3,
      hipCm: 96.5,
      inseamCm: 81.3,
      shoulderCm: 45.7,
      notes: "Latest check-in.",
      createdAt: daysAgoIso(7, now),
    },
  ];
}

function buildPreferences(now: Date): StylePreferences {
  return {
    id: "preferences-alex",
    userId: MOCK_USER_ID,
    preferredStyles: ["Minimalist", "Smart Casual", "Quiet Luxury", "Heritage"],
    avoidStyles: ["Athleisure", "Loud graphics"],
    preferredFit: "Relaxed",
    preferredColors: ["Indigo", "Oatmeal", "Olive", "Charcoal", "Terracotta"],
    avoidedColors: ["Neon", "Pastel pink"],
    layering: "balanced",
    updatedAt: daysAgoIso(3, now),
  };
}

interface HistoryRecords {
  batches: MockDatabase["recommendationBatches"];
  outfits: Outfit[];
  outfitItems: OutfitItem[];
  feedback: OutfitFeedback[];
  events: ItemEvent[];
}

function buildHistory(now: Date): HistoryRecords {
  const batches: MockDatabase["recommendationBatches"] = [];
  const outfits: Outfit[] = [];
  const outfitItems: OutfitItem[] = [];
  const feedback: OutfitFeedback[] = [];
  const events: ItemEvent[] = [];

  /* ---- Recently worn: Rust Flannel & Olive Chinos (yesterday) ---- */
  const coffeeAt = daysAgoIso(1, now);
  const coffee = createBatchRecords({
    batchId: "batch-history-coffee",
    localDate: localDateKey(addDays(now, -1)),
    source: "daily",
    now: coffeeAt,
    rotation: 1,
  });
  const coffeeOutfit: Outfit = {
    ...coffee.outfits[0],
    occasion: "Coffee & Errands",
    weatherSummary: "60°F Crisp",
    wornAt: coffeeAt,
  };
  batches.push(coffee.batch);
  outfits.push(coffeeOutfit);
  const coffeeItems = coffee.outfitItems.filter(
    (row) => row.outfitId === coffeeOutfit.id
  );
  outfitItems.push(...coffeeItems);

  feedback.push({
    id: "feedback-coffee-like",
    userId: MOCK_USER_ID,
    outfitId: coffeeOutfit.id,
    type: "like",
    note: null,
    createdAt: coffeeAt,
  });
  feedback.push({
    id: "feedback-coffee-worn",
    userId: MOCK_USER_ID,
    outfitId: coffeeOutfit.id,
    type: "worn",
    note: null,
    createdAt: coffeeAt,
  });
  for (const row of coffeeItems) {
    events.push({
      id: `event-worn-${row.id}`,
      userId: MOCK_USER_ID,
      itemId: row.itemId,
      outfitId: coffeeOutfit.id,
      type: "worn",
      createdAt: coffeeAt,
    });
  }

  /* ---- Saved + worn: Oatmeal & Charcoal Ease (8 days ago) ---- */
  const studioAt = daysAgoIso(8, now);
  const studioPrompt = "Easy layers for a casual studio day";
  const studioConstraints = {
    occasion: "Studio Day",
    dressCode: "Smart casual",
    weatherContext: "58°F Crisp",
  };
  const studio = createBatchRecords({
    batchId: "batch-history-studio",
    localDate: localDateKey(addDays(now, -8)),
    source: "custom",
    now: studioAt,
    rotation: 3,
    prompt: studioPrompt,
    constraints: studioConstraints,
  });
  const studioOutfit: Outfit = {
    ...studio.outfits[0],
    occasion: "Studio Day",
    weatherSummary: "58°F Crisp",
    wornAt: studioAt,
    isSaved: true,
  };
  batches.push(studio.batch);
  outfits.push(studioOutfit);
  const studioItems = studio.outfitItems.filter(
    (row) => row.outfitId === studioOutfit.id
  );
  outfitItems.push(...studioItems);

  feedback.push({
    id: "feedback-studio-save",
    userId: MOCK_USER_ID,
    outfitId: studioOutfit.id,
    type: "save",
    note: null,
    createdAt: studioAt,
  });
  feedback.push({
    id: "feedback-studio-worn",
    userId: MOCK_USER_ID,
    outfitId: studioOutfit.id,
    type: "worn",
    note: null,
    createdAt: studioAt,
  });
  for (const row of studioItems) {
    events.push({
      id: `event-worn-${row.id}`,
      userId: MOCK_USER_ID,
      itemId: row.itemId,
      outfitId: studioOutfit.id,
      type: "worn",
      createdAt: studioAt,
    });
  }

  /* ---- Saved only: Indigo Layer & Olive Chinos (5 days ago) ---- */
  const museumAt = daysAgoIso(5, now);
  const museumBatchId = "batch-saved-museum";
  const museumOutfitId = "outfit-saved-museum";
  batches.push({
    id: museumBatchId,
    userId: MOCK_USER_ID,
    localDate: localDateKey(addDays(now, -5)),
    source: "daily",
    prompt: null,
    constraints: null,
    createdAt: museumAt,
  });
  outfits.push({
    id: museumOutfitId,
    userId: MOCK_USER_ID,
    batchId: museumBatchId,
    title: "Indigo Layer & Olive Chinos",
    score: 90,
    reason:
      "Washed indigo and olive sit naturally together, while the oatmeal knit keeps the layered look light and approachable.",
    occasion: "Weekend Museum",
    weatherSummary: "59°F Breezy",
    source: "daily",
    isSaved: true,
    wornAt: null,
    createdAt: museumAt,
  });
  const museumPieces: ReadonlyArray<{ role: OutfitItem["role"]; itemId: string }> = [
    { role: "top", itemId: "item-oatmeal-henley" },
    { role: "bottom", itemId: "item-olive-chinos" },
    { role: "outerwear", itemId: "item-indigo-trucker" },
    { role: "footwear", itemId: "item-suede-chukkas" },
  ];
  museumPieces.forEach((piece, index) => {
    outfitItems.push({
      id: `${museumOutfitId}-${piece.role}`,
      userId: MOCK_USER_ID,
      outfitId: museumOutfitId,
      itemId: piece.itemId,
      role: piece.role,
      sortOrder: index,
    });
  });
  feedback.push({
    id: "feedback-museum-save",
    userId: MOCK_USER_ID,
    outfitId: museumOutfitId,
    type: "save",
    note: null,
    createdAt: museumAt,
  });

  return { batches, outfits, outfitItems, feedback, events };
}

function buildInspirationPreview(now: Date): SavedInspiration[] {
  const preview = (days: number) => daysAgoIso(days, now);

  return [
    {
      id: "insp-preview-oatmeal-denim",
      userId: MOCK_USER_ID,
      title: "Oatmeal Knit & Straight Denim",
      sourceName: "Editorial sample preview",
      sourceUrl: "https://example.com/editorial/oatmeal-denim",
      imageUrl: "/images/mock/editorial-oatmeal-denim.webp",
      imageAlt:
        "Woman wearing an oatmeal knit sweater, straight blue jeans, and tan suede boots",
      notes:
        "Relaxed oatmeal knit tucked into straight indigo denim—easy to recreate from your closet.",
      matchedItemIds: [
        "item-oatmeal-henley",
        "item-straight-denim",
        "item-suede-chukkas",
      ],
      isPreview: true,
      createdAt: preview(2),
    },
    {
      id: "insp-preview-olive-charcoal",
      userId: MOCK_USER_ID,
      title: "Olive Overshirt & Charcoal Trousers",
      sourceName: "Editorial sample preview",
      sourceUrl: "https://example.com/editorial/olive-charcoal",
      imageUrl: "/images/mock/editorial-olive-charcoal.webp",
      imageAlt:
        "Man wearing an olive overshirt over a white tee with charcoal pleated trousers",
      notes:
        "Utility layering over dark pleats—your trucker jacket and charcoal trousers carry the same silhouette.",
      matchedItemIds: [
        "item-indigo-trucker",
        "item-charcoal-trousers",
        "item-oatmeal-henley",
      ],
      isPreview: true,
      createdAt: preview(4),
    },
    {
      id: "insp-preview-cable-knit",
      userId: MOCK_USER_ID,
      title: "Cream Cable-Knit Sweater",
      sourceName: "Editorial sample preview",
      sourceUrl: "https://example.com/editorial/cable-knit",
      imageUrl: "/images/mock/editorial-cable-knit.webp",
      imageAlt: "Folded cream cable-knit sweater with sleeves crossed on linen",
      notes:
        "Texture is the hero here. Your oatmeal waffle henley is the closest owned match.",
      matchedItemIds: ["item-oatmeal-henley"],
      isPreview: true,
      createdAt: preview(6),
    },
    {
      id: "insp-preview-cognac-loafers",
      userId: MOCK_USER_ID,
      title: "Cognac Leather Loafers",
      sourceName: "Editorial sample preview",
      sourceUrl: "https://example.com/editorial/cognac-loafers",
      imageUrl: "/images/mock/editorial-cognac-loafers.webp",
      imageAlt: "Pair of cognac leather penny loafers on soft cream fabric",
      notes:
        "A warm classic loafer—visual match only. Your tan suede chukkas are the nearest owned footwear.",
      matchedItemIds: [],
      isPreview: true,
      createdAt: preview(9),
    },
  ];
}

/**
 * Builds a fresh, complete mock database relative to `now` so relative dates
 * ("Yesterday", "38 days ago") always read naturally.
 */
export function createSeedDatabase(now: Date = new Date()): MockDatabase {
  const iso = now.toISOString();
  const todayKey = localDateKey(now);
  const items = buildItems(now);
  const history = buildHistory(now);

  /* ---- Today's daily batch (5 outfits) ---- */
  const todayBatchId = `batch-daily-${todayKey}`;
  const today = createBatchRecords({
    batchId: todayBatchId,
    localDate: todayKey,
    source: "daily",
    now: iso,
  });

  const statusEvents: ItemEvent[] = [];
  const topPickOutfitId = today.outfits[0]?.id;
  for (const row of today.outfitItems) {
    statusEvents.push({
      id: `event-generated-${row.id}`,
      userId: MOCK_USER_ID,
      itemId: row.itemId,
      outfitId: row.outfitId,
      type: "generated",
      createdAt: iso,
    });
    if (row.outfitId === topPickOutfitId) {
      statusEvents.push({
        id: `event-shown-${row.id}`,
        userId: MOCK_USER_ID,
        itemId: row.itemId,
        outfitId: row.outfitId,
        type: "shown",
        createdAt: iso,
      });
    }
  }

  return {
    schemaVersion: MOCK_SCHEMA_VERSION,
    profile: {
      id: "profile-alex",
      userId: MOCK_USER_ID,
      displayName: "Alex Rivera",
      email: "alex.rivera@example.com",
      initials: "AR",
      unitPreference: "in",
      location: "Portland, OR",
      createdAt: daysAgoIso(120, now),
      updatedAt: daysAgoIso(7, now),
    },
    preferences: buildPreferences(now),
    bodyMeasurements: buildBodyMeasurements(now),
    wardrobeItems: items,
    itemImages: buildItemImages(items),
    garmentMeasurements: buildGarmentMeasurements(now),
    recommendationBatches: [today.batch, ...history.batches],
    outfits: [...today.outfits, ...history.outfits],
    outfitItems: [...today.outfitItems, ...history.outfitItems],
    outfitFeedback: history.feedback,
    itemEvents: [...statusEvents, ...history.events],
    occasionRequests: [
      {
        id: "request-history-studio",
        userId: MOCK_USER_ID,
        prompt: "Easy layers for a casual studio day",
        constraints: {
          occasion: "Studio Day",
          dressCode: "Smart casual",
          weatherContext: "58°F Crisp",
        },
        createdAt: daysAgoIso(8, now),
      },
    ],
    savedInspiration: buildInspirationPreview(now),
  };
}
