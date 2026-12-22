/**
 * Interest categories shown in onboarding and Settings > Interests.
 * Each tile uses a bundled local photo so it works offline.
 */
import type { ImageSourcePropType } from 'react-native';

export type InterestCategory = {
  key: string;
  label: string;
  image: ImageSourcePropType;
};

const PHOTOS: ImageSourcePropType[] = [
  require('@/assets/images/profile1.jpg'),
  require('@/assets/images/profile2.jpg'),
  require('@/assets/images/profile3.jpg'),
  require('@/assets/images/profile4.jpg'),
  require('@/assets/images/profile5.jpg'),
  require('@/assets/images/profile6.jpg'),
];

const LABELS: [string, string][] = [
  ['fashion', 'Fashion'],
  ['dance', 'Dance'],
  ['comedy', 'Comedy'],
  ['music', 'Music'],
  ['food', 'Food'],
  ['travel', 'Travel'],
  ['sports', 'Sports'],
  ['football', 'Football'],
  ['beauty', 'Beauty'],
  ['art', 'Art'],
  ['tech', 'Tech'],
  ['gaming', 'Gaming'],
  ['fitness', 'Fitness'],
  ['movies', 'Movies'],
  ['cars', 'Cars'],
  ['pets', 'Pets'],
  ['news', 'News'],
  ['education', 'Education'],
  ['business', 'Business'],
  ['photography', 'Photography'],
];

export const INTEREST_CATEGORIES: InterestCategory[] = LABELS.map(([key, label], index) => ({
  key,
  label,
  image: PHOTOS[index % PHOTOS.length]!,
}));

export function interestLabel(key: string): string {
  return LABELS.find(([value]) => value === key)?.[1] ?? key;
}
