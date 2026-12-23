import type {
  Formality,
  ItemCategory,
  Season,
} from "@/types/domain";

export interface ItemSuggestion {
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
  /** Simulated confidence shown beside the demo prefill notice. */
  confidence: number;
  imageAlt: string;
  /** Existing local mock photo offered as a sample upload. */
  sampleImage?: string;
}

/**
 * Deterministic demo "AI scan" suggestions. The Add/Edit form cycles through
 * these per category so Re-scan with AI visibly refreshes editable values
 * without sending any photo anywhere.
 */
const SUGGESTIONS_BY_CATEGORY: Record<ItemCategory, ItemSuggestion[]> = {
  tops: [
    {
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
      confidence: 95,
      imageAlt: "Oatmeal waffle-knit henley laid flat on warm linen",
      sampleImage: "/images/mock/oatmeal-henley.webp",
    },
    {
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
      confidence: 92,
      imageAlt: "Deep navy ribbed cardigan laid flat on sunlit linen",
      sampleImage: "/images/mock/navy-ribbed-cardigan.webp",
    },
    {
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
      confidence: 90,
      imageAlt: "Rust and navy plaid flannel shirt laid flat on cream linen",
      sampleImage: "/images/mock/plaid-flannel-shirt.webp",
    },
  ],
  bottoms: [
    {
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
      confidence: 94,
      imageAlt: "Relaxed straight-leg mid-indigo jeans laid flat on warm linen",
      sampleImage: "/images/mock/straight-denim.webp",
    },
    {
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
      confidence: 92,
      imageAlt: "Army olive chinos laid flat on sunlit linen",
      sampleImage: "/images/mock/olive-chinos.webp",
    },
    {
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
      confidence: 93,
      imageAlt: "Charcoal pleated trousers laid flat on cream linen",
      sampleImage: "/images/mock/charcoal-trousers.webp",
    },
  ],
  outerwear: [
    {
      name: "Washed Indigo Trucker Jacket",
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
      confidence: 94,
      imageAlt: "Washed indigo denim trucker jacket laid flat on cream linen",
      sampleImage: "/images/mock/denim-trucker-jacket.webp",
    },
    {
      name: "Olive Cotton Overshirt",
      category: "outerwear",
      subcategory: "Shirt jacket",
      color: "Olive",
      brand: "Uniqlo",
      size: "M",
      fit: "Relaxed",
      fabric: "Cotton twill",
      seasons: ["spring", "fall"],
      styleTags: ["Heritage", "Weekend Casual"],
      formality: "casual",
      confidence: 91,
      imageAlt: "Olive cotton overshirt laid flat on warm linen",
    },
    {
      name: "Charcoal Wool Topcoat",
      category: "outerwear",
      subcategory: "Coat",
      color: "Charcoal",
      brand: "COS",
      size: "M",
      fit: "Relaxed",
      fabric: "Wool-blend melton",
      seasons: ["fall", "winter"],
      styleTags: ["Minimalist", "Evening"],
      formality: "formal",
      confidence: 90,
      imageAlt: "Charcoal wool topcoat laid flat on cream linen",
    },
  ],
  footwear: [
    {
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
      confidence: 93,
      imageAlt: "Pair of tan suede chukka boots laid flat on warm linen",
      sampleImage: "/images/mock/suede-chukka-boots.webp",
    },
    {
      name: "Cognac Leather Loafers",
      category: "footwear",
      subcategory: "Loafers",
      color: "Cognac",
      brand: "Beckett Simonon",
      size: "10.5",
      fit: "Standard",
      fabric: "Full-grain leather",
      seasons: ["spring", "summer", "fall"],
      styleTags: ["Smart Casual", "Evening"],
      formality: "smart-casual",
      confidence: 90,
      imageAlt: "Pair of cognac leather penny loafers on soft cream fabric",
    },
  ],
  "one-piece": [
    {
      name: "Oatmeal Knit Midi Dress",
      category: "one-piece",
      subcategory: "Knit dress",
      color: "Oatmeal",
      brand: "Quince",
      size: "M",
      fit: "Relaxed",
      fabric: "Merino-cotton knit",
      seasons: ["fall", "winter"],
      styleTags: ["Minimalist"],
      formality: "smart-casual",
      confidence: 90,
      imageAlt: "Oatmeal knit midi dress laid flat on cream linen",
    },
    {
      name: "Navy Linen Jumpsuit",
      category: "one-piece",
      subcategory: "Jumpsuit",
      color: "Deep Navy",
      brand: "Everlane",
      size: "M",
      fit: "Relaxed",
      fabric: "Washed linen",
      seasons: ["spring", "summer"],
      styleTags: ["Minimalist", "Weekend Casual"],
      formality: "casual",
      confidence: 88,
      imageAlt: "Navy linen jumpsuit laid flat on warm linen",
    },
  ],
  accessories: [
    {
      name: "Cognac Leather Belt",
      category: "accessories",
      subcategory: "Belt",
      color: "Cognac",
      brand: "Tanner Goods",
      size: "34",
      fit: "Standard",
      fabric: "Vegetable-tanned leather",
      seasons: ["spring", "summer", "fall", "winter"],
      styleTags: ["Smart Casual", "Heritage"],
      formality: "smart-casual",
      confidence: 90,
      imageAlt: "Cognac leather belt coiled on warm linen",
    },
    {
      name: "Oatmeal Wool Scarf",
      category: "accessories",
      subcategory: "Scarf",
      color: "Oatmeal",
      brand: "Acne Studios",
      size: "One size",
      fit: "Oversized",
      fabric: "Brushed lambswool",
      seasons: ["fall", "winter"],
      styleTags: ["Minimalist"],
      formality: "casual",
      confidence: 88,
      imageAlt: "Oatmeal wool scarf draped on cream linen",
    },
  ],
  "base-layers": [
    {
      name: "Charcoal Merino Base Layer",
      category: "base-layers",
      subcategory: "Long-sleeve crew",
      color: "Charcoal",
      brand: "Icebreaker",
      size: "M",
      fit: "Slim",
      fabric: "Merino wool",
      seasons: ["fall", "winter"],
      styleTags: ["Everyday", "Minimalist"],
      formality: "casual",
      confidence: 90,
      imageAlt: "Charcoal merino long-sleeve base layer folded on cream linen",
    },
    {
      name: "Oatmeal Ribbed Tank",
      category: "base-layers",
      subcategory: "Tank",
      color: "Oatmeal",
      brand: "Uniqlo",
      size: "M",
      fit: "Slim",
      fabric: "Ribbed cotton",
      seasons: ["spring", "summer"],
      styleTags: ["Minimalist"],
      formality: "casual",
      confidence: 87,
      imageAlt: "Oatmeal ribbed cotton tank folded on warm linen",
    },
  ],
};

export function getSuggestionForCategory(
  category: ItemCategory,
  index: number
): ItemSuggestion {
  const suggestions = SUGGESTIONS_BY_CATEGORY[category];
  const safeIndex = ((index % suggestions.length) + suggestions.length) % suggestions.length;
  return suggestions[safeIndex] ?? suggestions[0]!;
}

/** Sample photo used by "Use a sample photo" in the Add Item form. */
export const SAMPLE_PHOTO_SUGGESTION: ItemSuggestion =
  SUGGESTIONS_BY_CATEGORY.outerwear[0]!;
