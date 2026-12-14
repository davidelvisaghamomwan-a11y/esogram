/**
 * The data layer for the stubbed spec screens.
 *
 * One place decides where a screen gets its data. While `lib/spec/flags.ts`
 * says a service is stubbed, this module answers from the fixtures after a
 * short delay, so every screen also draws its loading state. With the flag
 * off, swap the body for the real HTTP call: the screens do not change.
 */
import { isStubbed } from './flags';
import {
  AI_HOME_SECTIONS,
  AI_PROMPTS,
  SPEC_CALL_HISTORY,
  SPEC_CARDS,
  SPEC_CHANNELS,
  SPEC_FAMILY,
  SPEC_LOCK_PHOTOS,
  SPEC_MAP_FRIENDS,
  SPEC_MY_LOCATION,
  SPEC_ORDER,
  SPEC_PAGES,
  SPEC_PERSONAS,
  SPEC_SHIPPING,
  SPEC_WORLDS,
  type AIPersona,
  type BroadcastChannel,
  type BrowserPage,
  type FamilyState,
  type PaymentCard,
  type ShippingOption,
} from './fixtures';
import { last4, passesLuhn, type CardForm } from './payValidation';

/** A tiny delay so the loading state is real, not a flash. */
function wait<T>(value: T, ms = 320): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

export type Result<T> = { status: 'ok'; data: T } | { status: 'error'; message: string };

function ok<T>(data: T): Result<T> {
  return { status: 'ok', data };
}

/** A saved card that the app owns: no CVV, no full number. */
export type SavedCard = { id: string; brand: string; last4: string; expiry: string; isDefault: boolean };

const fromCard = (card: PaymentCard): SavedCard => ({
  id: card.id,
  brand: card.brand,
  last4: card.last4,
  expiry: card.expiry,
  isDefault: card.isDefault,
});

/* -------------------------------------------------------------------------- */
/* Payments                                                                   */
/* -------------------------------------------------------------------------- */

export const payRepo = {
  async listCards(): Promise<Result<SavedCard[]>> {
    if (!isStubbed('payments')) return { status: 'error', message: 'No connection to the payment service.' };
    const cards = SPEC_CARDS.map(fromCard).sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
    return ok(cards);
  },

  /** Saves a card. The number is kept only as its last four digits. */
  async saveCard(form: CardForm, billingOpen: boolean): Promise<Result<SavedCard>> {
    if (!isStubbed('payments')) return { status: 'error', message: 'No connection to the payment service.' };
    if (!passesLuhn(form.number)) {
      return { status: 'error', message: 'Enter valid credit card number' };
    }
    const saved: SavedCard = {
      id: `card_${last4(form.number)}`,
      brand: form.number.trim().startsWith('4') ? 'Visa' : 'Card',
      last4: last4(form.number),
      expiry: form.expiry,
      isDefault: SPEC_CARDS.length === 0,
    };
    if (billingOpen && !form.street) {
      return { status: 'error', message: 'Enter a street address' };
    }
    return ok(saved);
  },

  /** The CVV check behind "Incorrect CVV". */
  async confirmCvv(card: SavedCard, cvv: string): Promise<Result<true>> {
    if (!isStubbed('payments')) return { status: 'error', message: 'No connection to the payment service.' };
    if (!/^\d{3,4}$/.test(cvv)) return { status: 'error', message: 'Enter valid CVV' };
    if (cvv !== '123') return { status: 'error', message: 'Incorrect CVV' };
    return ok(true);
  },

  async order() {
    return wait(SPEC_ORDER);
  },

  async shippingOptions(): Promise<ShippingOption[]> {
    return wait(SPEC_SHIPPING);
  },
};

/* -------------------------------------------------------------------------- */
/* Broadcast                                                                  */
/* -------------------------------------------------------------------------- */

export const broadcastRepo = {
  async channel(id: string): Promise<Result<BroadcastChannel>> {
    if (!isStubbed('broadcast')) return { status: 'error', message: 'No connection.' };
    const found = SPEC_CHANNELS.find((channel) => channel.id === id) ?? SPEC_CHANNELS[0];
    return found ? ok(found) : { status: 'error', message: 'This channel is not available.' };
  },

  async setJoined(id: string, joined: boolean): Promise<Result<{ id: string; joined: boolean }>> {
    if (!isStubbed('broadcast')) return { status: 'error', message: 'No connection.' };
    return ok({ id, joined });
  },

  async setMuted(id: string, muted: boolean): Promise<Result<{ id: string; muted: boolean }>> {
    if (!isStubbed('broadcast')) return { status: 'error', message: 'No connection.' };
    return ok({ id, muted });
  },
};

/* -------------------------------------------------------------------------- */
/* Family Center                                                              */
/* -------------------------------------------------------------------------- */

export const familyRepo = {
  async state(): Promise<Result<FamilyState>> {
    if (!isStubbed('family')) return { status: 'error', message: 'No connection.' };
    return ok(SPEC_FAMILY);
  },

  /** Any six-character code in the shape IG-xxxxx-XX links the account. */
  async pair(code: string): Promise<Result<{ code: string }>> {
    if (!isStubbed('family')) return { status: 'error', message: 'No connection.' };
    if (!/^IG-[A-Z0-9]{5}-[A-Z0-9]{2}$/i.test(code.trim())) {
      return { status: 'error', message: 'That code is not valid. Check the code and try again.' };
    }
    return ok({ code: code.trim().toUpperCase() });
  },

  async limits(dailyLimit: string, filter: 'Standard' | 'Strict'): Promise<Result<{ dailyLimit: string; filter: string }>> {
    if (!isStubbed('family')) return { status: 'error', message: 'No connection.' };
    return ok({ dailyLimit, filter });
  },
};

/* -------------------------------------------------------------------------- */
/* Esogram AI                                                                 */
/* -------------------------------------------------------------------------- */

export const aiRepo = {
  prompts: AI_PROMPTS,
  sections: AI_HOME_SECTIONS,

  async personas(): Promise<Result<AIPersona[]>> {
    if (!isStubbed('ai')) return { status: 'error', message: 'Something went wrong and we are working to get it fixed.' };
    return ok(SPEC_PERSONAS);
  },

  async persona(id: string): Promise<Result<AIPersona>> {
    if (!isStubbed('ai')) return { status: 'error', message: 'Something went wrong and we are working to get it fixed.' };
    const found = SPEC_PERSONAS.find((persona) => persona.id === id);
    return found ? ok(found) : { status: 'error', message: 'This AI is not available.' };
  },

  async save(id: string, patch: Partial<AIPersona>): Promise<Result<Partial<AIPersona>>> {
    if (!isStubbed('ai')) return { status: 'error', message: 'No connection.' };
    return ok(patch);
  },

  async clearHistory(id: string): Promise<Result<{ id: string }>> {
    if (!isStubbed('ai')) return { status: 'error', message: 'No connection.' };
    return ok({ id });
  },
};

/* -------------------------------------------------------------------------- */
/* Browser                                                                    */
/* -------------------------------------------------------------------------- */

export const browserRepo = {
  async page(url: string): Promise<Result<BrowserPage>> {
    if (!isStubbed('browser')) return { status: 'error', message: 'No network connection' };
    const host = url.replace(/^https?:\/\//, '').split('/')[0];
    const found = SPEC_PAGES[host];
    if (!found) {
      return {
        status: 'ok',
        data: {
          url,
          host,
          title: host,
          blocks: [{ type: 'text', value: `The page at ${host} is open. Reader mode shows the text only.` }],
        },
      };
    }
    return ok(found);
  },
};

/* -------------------------------------------------------------------------- */
/* Calls, map, VR, lock screen                                                */
/* -------------------------------------------------------------------------- */

export const callRepo = {
  async history() {
    return wait(SPEC_CALL_HISTORY);
  },
};

export const mapRepo = {
  async friends() {
    return wait({ friends: SPEC_MAP_FRIENDS, me: SPEC_MY_LOCATION });
  },
};

export const vrRepo = {
  async world(id: string) {
    const found = SPEC_WORLDS.find((world) => world.id === id) ?? SPEC_WORLDS[0];
    return wait(found);
  },
};

export const lockCameraRepo = {
  async photos() {
    return wait(SPEC_LOCK_PHOTOS);
  },
};
