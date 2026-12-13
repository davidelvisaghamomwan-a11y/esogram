/**
 * Locations: model, demo rows and pure helpers.
 *
 * A post stores a location id. The location row keeps the coordinates, so the
 * page can draw a map, open Google Maps and show an address without another
 * request. `x`/`y` are not used here: a place is one real-world point.
 *
 * Coordinates are decimal degrees: lat + is north, lng + is east.
 */
export type Location = {
  id: string;
  name: string;
  address: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  coordinatesAvailable?: boolean;
  postsCount: number;
  /** Distance returned by the nearby endpoint, when applicable. */
  distanceKm?: number;
  thumbnailUrl?: string;
  /** Other place ids shown in the Nearby row. */
  nearby?: string[];
  /** True for a place the user typed in Add custom location. */
  custom?: boolean;
};

/**
 * The seven demo cities also used by Explore. The numbers are public city
 * coordinates, accurate to about 100 m, which is enough for a pin and a map link.
 */
export const MOCK_LOCATIONS: Location[] = [
  {
    id: 'lagos',
    name: 'Lagos',
    address: 'Lekki Phase 1, Lagos, Nigeria',
    city: 'Lagos',
    country: 'Nigeria',
    lat: 6.455,
    lng: 3.3841,
    postsCount: 86400,
    nearby: ['kyoto', 'lisbon', 'algarve'],
  },
  {
    id: 'kyoto',
    name: 'Kyoto',
    address: 'Gion, Kyoto, Japan',
    city: 'Kyoto',
    country: 'Japan',
    lat: 35.0037,
    lng: 135.7788,
    postsCount: 128400,
    nearby: ['osaka', 'lagos', 'lisbon'],
  },
  {
    id: 'lisbon',
    name: 'Lisbon',
    address: 'Alfama, Lisbon, Portugal',
    city: 'Lisbon',
    country: 'Portugal',
    lat: 38.7223,
    lng: -9.1393,
    postsCount: 96300,
    nearby: ['algarve', 'evora', 'kyoto'],
  },
  {
    id: 'madeira',
    name: 'Madeira',
    address: 'Pico do Arieiro, Madeira, Portugal',
    city: 'Madeira',
    country: 'Portugal',
    lat: 32.7586,
    lng: -16.9592,
    postsCount: 41200,
    nearby: ['lisbon', 'algarve', 'lagos'],
  },
  {
    id: 'algarve',
    name: 'Algarve',
    address: 'Costa Vicentina, Algarve, Portugal',
    city: 'Algarve',
    country: 'Portugal',
    lat: 37.0179,
    lng: -7.9304,
    postsCount: 58700,
    nearby: ['lisbon', 'evora', 'madeira'],
  },
  {
    id: 'evora',
    name: 'Évora',
    address: 'Centro Histórico, Évora, Portugal',
    city: 'Évora',
    country: 'Portugal',
    lat: 38.5714,
    lng: -7.9135,
    postsCount: 15900,
    nearby: ['lisbon', 'algarve', 'madeira'],
  },
  {
    id: 'osaka',
    name: 'Osaka',
    address: 'Namba, Osaka, Japan',
    city: 'Osaka',
    country: 'Japan',
    lat: 34.6937,
    lng: 135.5023,
    postsCount: 73400,
    nearby: ['kyoto', 'lagos', 'lisbon'],
  },
];

/** Places shown first when the search field is empty. */
export const TRENDING_LOCATION_IDS = ['lagos', 'kyoto', 'lisbon', 'osaka', 'algarve'];

/** The places Expo's own demo feed uses, so a post can find its location row. */
export function demoLocationById(id: string): Location | undefined {
  return MOCK_LOCATIONS.find((item) => item.id === id.toLowerCase());
}

export function locationDisplayCount(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M posts`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K posts`;
  return `${count} ${count === 1 ? 'post' : 'posts'}`;
}

/** Metres between two points on Earth (haversine). */
export function distanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const radius = 6_371_000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.asin(Math.sqrt(h));
}

export function distanceLabel(metres: number): string {
  if (metres < 1000) return `${Math.max(10, Math.round(metres / 10) * 10)} m away`;
  return `${(metres / 1000).toFixed(1)} km away`;
}

/** A stable slug for a custom place, with no spaces or punctuation. */
export function customLocationId(name: string): string {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `custom-${base || 'place'}`;
}

/** Find a known place from a free-text name such as "Kyoto, Japan". */
export function findLocationByName(name: string | undefined): Location | undefined {
  const needle = (name ?? '').toLowerCase();
  if (!needle) return undefined;
  return MOCK_LOCATIONS.find(
    (item) =>
      needle.includes(item.name.toLowerCase()) ||
      needle.includes(item.city.toLowerCase()) ||
      item.address.toLowerCase().includes(needle)
  );
}

/** A readable address from a reverse-geocode row. */
export function formatPlaceName(place: {
  name?: string | null;
  city?: string | null;
  country?: string | null;
}): string {
  return (
    [place.name, place.city].filter(Boolean).join(', ') ||
    place.city ||
    place.country ||
    'Current location'
  );
}
