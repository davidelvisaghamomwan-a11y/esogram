/**
 * Shared empty array for Zustand selectors.
 *
 * A selector that returns a fresh `[]` on every call (e.g. `state.x ?? []`)
 * makes useSyncExternalStore see a new snapshot each render, which loops until
 * React throws "Maximum update depth exceeded" (minified error #185). Selectors
 * must return the same reference when nothing changed, so use this constant.
 */
export const EMPTY_ARRAY: never[] = [];
