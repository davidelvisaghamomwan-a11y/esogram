/**
 * One switch for every stubbed integration.
 *
 * The spec asks for real authentication, payments, calls, OAuth and VR. None of
 * those exist here. Each screen calls `lib/spec/repository.ts`, and that file
 * reads this switch: on, it answers from the fixtures in `lib/mocks.ts`; off,
 * it would call a real backend. Nothing else in the app reads the switch.
 */
export const SPEC_STUBS = {
  /** Payments (cards, CVV, checkout, shipping). */
  payments: true,
  /** Broadcast channels and fan clubs. */
  broadcast: true,
  /** Family Center and guardian pairing. */
  family: true,
  /** Esogram AI personas and AI settings. */
  ai: true,
  /** In-app browser pages, permission dialogs and errors. */
  browser: true,
  /** Calls: incoming, active and ended. */
  calls: true,
  /** Friend map and live location. */
  maps: true,
  /** Horizon / VR launches. */
  vr: true,
  /** Lock screen camera media. */
  lockCamera: true,
} as const;

export type StubKey = keyof typeof SPEC_STUBS;

/** True while the named integration answers from fixtures. */
export function isStubbed(key: StubKey): boolean {
  return SPEC_STUBS[key];
}
