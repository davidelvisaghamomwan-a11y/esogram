/**
 * Explore category catalogue and tile classification.
 *
 * Kept free of network and store imports so the rules can be tested on Node
 * without React Native. A post is classified by the category whose keywords
 * match its caption or hashtags the most; unmatched posts stay in `all`.
 */

export type ExploreCategory = {
  id: string;
  label: string;
  icon: string;
  /** Words in a caption or hashtag that put a tile in this category. */
  keywords: string[];
  subcategories: { id: string; label: string }[];
};

export const EXPLORE_CATEGORIES: ExploreCategory[] = [
  {
    id: 'all',
    label: 'All',
    icon: 'grid',
    keywords: [],
    subcategories: [],
  },
  {
    id: 'travel',
    label: 'Travel',
    icon: 'airplane',
    keywords: [
      'travel', 'traveling', 'travelling', 'traveler', 'traveller', 'trip', 'trips',
      'vacation', 'vacationing', 'holiday', 'holidays', 'beach', 'beaches', 'coast',
      'island', 'islands', 'resort', 'hotel', 'hostel', 'flight', 'airport',
      'destination', 'destinations', 'wanderlust', 'adventure', 'adventures',
      'roadtrip', 'road trip', 'city break', 'getaway', 'tourism', 'tourist',
      'kyoto', 'japan', 'japanese', 'lisbon', 'portugal', 'madeira', 'algarve',
      'evora', 'osaka', 'sunset', 'sunrise', 'slowliving',
    ],
    subcategories: [
      { id: 'city', label: 'City breaks' },
      { id: 'coast', label: 'Coast' },
      { id: 'mountains', label: 'Mountains' },
    ],
  },
  {
    id: 'food',
    label: 'Food',
    icon: 'restaurant',
    keywords: [
      'food', 'foods', 'foodie', 'foodies', 'foodporn', 'eat', 'eats', 'eating',
      'brunch', 'breakfast', 'lunch', 'dinner', 'meal', 'meals', 'recipe', 'recipes',
      'baking', 'bake', 'baked', 'cake', 'cakes', 'dessert', 'desserts', 'snack',
      'snacks', 'coffee', 'cafe', 'restaurant', 'streetfood', 'street food',
      'cooking', 'cook', 'chef', 'kitchen', 'pizza', 'burger', 'burgers', 'sushi',
      'noodles', 'chocolate', 'cocktail', 'cocktails', 'smoothie', 'smoothies',
      'market', 'markets',
    ],
    subcategories: [
      { id: 'street', label: 'Street food' },
      { id: 'fine', label: 'Fine dining' },
      { id: 'baking', label: 'Baking' },
    ],
  },
  {
    id: 'fashion',
    label: 'Fashion',
    icon: 'shirt',
    keywords: [
      'fashion', 'fashions', 'fashionable', 'style', 'styles', 'stylish', 'styling',
      'outfit', 'outfits', 'ootd', 'dress', 'dresses', 'clothing', 'clothes', 'wear',
      'wearing', 'wardrobe', 'collection', 'collections', 'designer', 'couture',
      'streetwear', 'vintage', 'bridal', 'shopping', 'shop', 'shoe', 'shoes', 'bag',
      'bags', 'handbag', 'jewelry', 'jewellery', 'earring', 'earrings', 'necklace',
      'lipstick', 'lip gloss', 'lipgloss', 'makeup', 'beauty', 'skincare', 'skin care',
      'serum', 'glow', 'facecard', 'selfie', 'selfies', 'model', 'models', 'look',
      'looks', 'zara', 'shein', 'gucci', 'prada', 'chanel', 'dior', 'ysl',
    ],
    subcategories: [
      { id: 'streetwear', label: 'Streetwear' },
      { id: 'vintage', label: 'Vintage' },
    ],
  },
  {
    id: 'fitness',
    label: 'Fitness',
    icon: 'barbell',
    keywords: [
      'fitness', 'fit', 'fits', 'gym', 'gymrat', 'workout', 'workouts', 'work out',
      'working out', 'training', 'train', 'trainer', 'exercise', 'exercises',
      'exercising', 'run', 'runs', 'running', 'runner', 'runners', 'jog', 'jogging',
      'yoga', 'pilates', 'cardio', 'strength', 'bodybuilding', 'healthy', 'health',
      'steps', 'marathon', 'cycling', 'swim', 'swimming', 'sports', 'football',
      'basketball', 'wellness',
    ],
    subcategories: [
      { id: 'gym', label: 'Gym' },
      { id: 'outdoor', label: 'Outdoor' },
    ],
  },
  {
    id: 'music',
    label: 'Music',
    icon: 'musical-notes',
    keywords: [
      'music', 'musical', 'musician', 'audio', 'song', 'songs', 'track', 'tracks',
      'album', 'albums', 'playlist', 'playlists', 'dj', 'concert', 'concerts',
      'live music', 'band', 'bands', 'singer', 'singers', 'singing', 'guitar',
      'guitars', 'piano', 'drum', 'drums', 'dance', 'dancing', 'dancer',
      'remix', 'remixes', 'melody', 'soundtrack', 'soundtracks', 'karaoke',
      'rap', 'hiphop', 'hip hop', 'rnb',
    ],
    subcategories: [
      { id: 'live', label: 'Live' },
      { id: 'studio', label: 'Studio' },
    ],
  },
  {
    id: 'art',
    label: 'Art',
    icon: 'color-palette',
    keywords: [
      'art', 'arts', 'artist', 'artists', 'artwork', 'artworks', 'painting',
      'paintings', 'paint', 'drawing', 'drawings', 'draw', 'sketch', 'sketches',
      'design', 'designs', 'creative', 'photography', 'photographer', 'photographers',
      'photo', 'photos', 'photoshoot', 'photoshoots', 'film', 'films', 'movie',
      'movies', 'cinema', 'portrait', 'portraits', '35mm', 'aesthetic', 'aesthetics',
      'edit', 'edits', 'editing', 'behindthescenes', 'behind the scenes', 'exhibition',
      'gallery', 'museum', 'illustration', 'illustrations', 'illustrator', 'sculpture',
      'graphic', 'graphicdesign',
    ],
    subcategories: [
      { id: 'photo', label: 'Photography' },
      { id: 'film', label: 'Film' },
    ],
  },
  {
    id: 'nature',
    label: 'Nature',
    icon: 'leaf',
    keywords: [
      'nature', 'natural', 'outdoors', 'outdoor', 'hiking', 'hike', 'hikes', 'trail',
      'trails', 'mountain', 'mountains', 'summit', 'forest', 'forests', 'tree',
      'trees', 'plant', 'plants', 'garden', 'gardens', 'flower', 'flowers', 'ocean',
      'sea', 'lake', 'lakes', 'river', 'rivers', 'sky', 'skies', 'sunrise', 'sunset',
      'weather', 'wildlife', 'animal', 'animals', 'bird', 'birds', 'landscape', 'park',
      'parks', 'eco', 'sustainable',
    ],
    subcategories: [
      { id: 'hiking', label: 'Hiking' },
      { id: 'beaches', label: 'Beaches' },
    ],
  },
  {
    id: 'tech',
    label: 'Tech',
    icon: 'hardware-chip',
    keywords: [
      'tech', 'technology', 'technologies', 'gadget', 'gadgets', 'phone', 'phones',
      'smartphone', 'smartphones', 'laptop', 'laptops', 'computer', 'computers',
      'code', 'coding', 'coder', 'developer', 'developers', 'app', 'apps', 'software',
      'hardware', 'ai', 'robot', 'robots', 'robotics', 'gaming', 'gamer', 'gamers',
      'setup', 'setups', 'camera', 'cameras', 'gear', 'build', 'builds', 'device',
      'devices', 'iphone', 'android', 'samsung', 'pixel', 'unboxing', 'gadgetry',
    ],
    subcategories: [
      { id: 'gear', label: 'Gear' },
      { id: 'code', label: 'Code' },
    ],
  },
];

export function categoryById(id: string | undefined): ExploreCategory {
  return EXPLORE_CATEGORIES.find((item) => item.id === id) ?? EXPLORE_CATEGORIES[0];
}

/** Hashtags written in a caption: "#Travel #kyoto" -> ["travel", "kyoto"]. */
export function hashtagsFromCaption(text: string): string[] {
  const tags: string[] = [];
  const pattern = /#([\p{L}\p{N}_]+)/gu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const tag = match[1].toLowerCase();
    if (tag && !tags.includes(tag)) tags.push(tag);
  }
  return tags;
}

function wordTokens(text: string): string[] {
  const tokens: string[] = [];
  const pattern = /[\p{L}\p{N}]+/gu;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text.toLowerCase())) !== null) tokens.push(match[0]);
  return tokens;
}

function matchesKeyword(
  keyword: string,
  words: Set<string>,
  hashtags: Set<string>,
  phrase: string
): boolean {
  if (keyword.includes(' ')) return phrase.includes(` ${keyword} `);
  if (
    words.has(keyword) ||
    words.has(`${keyword}s`) ||
    words.has(`${keyword}es`) ||
    words.has(`${keyword}ing`)
  ) {
    return true;
  }
  // Hashtags are written without spaces (#travelgram, #fitnessmotivation), so
  // allow a keyword inside them once it is specific enough to avoid noise.
  // Short keywords only match at the start: "style" should not match
  // "#lifestyle" and "live" should not match "#olive".
  for (const tag of hashtags) {
    if (tag === keyword || tag.startsWith(keyword)) return true;
    if (keyword.length >= 6 && tag.includes(keyword)) return true;
  }
  return false;
}

/**
 * The category for one tile. All keywords are word-aware: "brunch" no longer
 * matches Fitness through "run", and "party" no longer matches Art through
 * "art". Hashtags embedded in the caption count even when the database `tags`
 * column is empty.
 */
export function categoryForTile(text: string, tags: string[]): string {
  const captionHashtags = hashtagsFromCaption(text);
  const normalizedTags = [...tags, ...captionHashtags]
    .map((tag) => String(tag ?? '').trim().toLowerCase().replace(/^#/, ''))
    .filter(Boolean);
  const hashtagSet = new Set([...captionHashtags, ...normalizedTags]);
  const words = new Set(wordTokens(text));
  for (const tag of normalizedTags) {
    for (const token of wordTokens(tag)) words.add(token);
  }
  const phrase = ` ${wordTokens(`${text} ${normalizedTags.join(' ')}`).join(' ')} `;

  let bestId = 'all';
  let bestScore = 0;
  for (const category of EXPLORE_CATEGORIES) {
    if (category.id === 'all') continue;
    let score = 0;
    for (const keyword of category.keywords) {
      if (matchesKeyword(keyword.toLowerCase(), words, hashtagSet, phrase)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = category.id;
    }
  }
  return bestId;
}

/**
 * Tiles shown for a category chip: exact matches first, then unclassified
 * posts, then everything else as a last resort. That keeps a sparse category
 * populated while still leading with its real matches.
 */
export function categoryPriority(tileCategory: string, requestedCategory: string): number {
  if (requestedCategory === 'all') return 0;
  if (tileCategory === requestedCategory) return 2;
  if (tileCategory === 'all') return 1;
  return 0;
}

export function orderTilesByCategory<T extends { category: string }>(
  tiles: T[],
  requestedCategory: string
): T[] {
  return tiles
    .map((tile, index) => ({
      tile,
      index,
      priority: categoryPriority(tile.category, requestedCategory),
    }))
    .sort((left, right) => right.priority - left.priority || left.index - right.index)
    .map((entry) => entry.tile);
}
