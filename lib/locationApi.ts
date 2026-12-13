/**
 * Place API. Routes match the planned Worker contract:
 *
 *   GET  /locations/search?q=
 *   GET  /locations/nearby?lat=&lng=
 *   GET  /locations/:id
 *   GET  /locations/:id/posts
 *   POST /locations                 (a custom place)
 *   POST /posts/:id/location
 *
 * When a route is missing or the network is down, the caller keeps its local
 * results. This is why a demo and Expo Go work with no server.
 */
import { ApiError, apiRequest } from '@/lib/api';
import type { Location } from '@/lib/mockLocations';
import type { PostRow } from '@/lib/feed';

export type LocationResult<T> =
  | { ok: true; data: T }
  | { ok: false; offline: boolean; message: string };

async function send<T>(path: string, init?: RequestInit): Promise<LocationResult<T>> {
  try {
    return { ok: true, data: await apiRequest<T>(path, init) };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        offline: error.status === 404 || error.status === 405,
        message: error.message,
      };
    }
    return { ok: false, offline: true, message: 'No connection' };
  }
}

export function searchLocations(query: string): Promise<LocationResult<Location[]>> {
  return send<Location[]>(`/api/locations/search?q=${encodeURIComponent(query.trim())}`);
}

export function nearbyLocations(lat: number, lng: number): Promise<LocationResult<Location[]>> {
  return send<Location[]>(`/api/locations/nearby?lat=${lat}&lng=${lng}`);
}

export function fetchLocation(id: string): Promise<LocationResult<Location>> {
  return send<Location>(`/api/locations/${encodeURIComponent(id)}`);
}

export function fetchLocationPosts(id: string, sort: 'top' | 'recent' = 'recent'): Promise<LocationResult<PostRow[]>> {
  return send(`/api/locations/${encodeURIComponent(id)}/posts?sort=${sort}`);
}

export function fetchSavedPlace(id: string): Promise<LocationResult<{ saved: boolean }>> {
  return send(`/api/locations/${encodeURIComponent(id)}/saved`);
}

export function savePlace(id: string, saved: boolean): Promise<LocationResult<{ saved: boolean }>> {
  return send(`/api/locations/${encodeURIComponent(id)}/saved`, { method: saved ? 'POST' : 'DELETE' });
}

export function fetchFollowedPlace(id: string): Promise<LocationResult<{ following: boolean }>> {
  return send(`/api/locations/${encodeURIComponent(id)}/follow`);
}

export function followPlace(id: string, following: boolean): Promise<LocationResult<{ following: boolean }>> {
  return send(`/api/locations/${encodeURIComponent(id)}/follow`, { method: following ? 'POST' : 'DELETE' });
}

export function createLocation(input: {
  name: string;
  address: string;
  city?: string;
  country?: string;
  lat?: number;
  lng?: number;
}): Promise<LocationResult<Location>> {
  return send<Location>('/api/locations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function attachPostLocation(postId: string, locationId: string): Promise<LocationResult<undefined>> {
  return send(`/api/posts/${encodeURIComponent(postId)}/location`, {
    method: 'POST',
    body: JSON.stringify({ location_id: locationId }),
  });
}
