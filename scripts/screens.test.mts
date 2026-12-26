/**
 * Checks for the spec screens.
 *
 * Runs on Node alone (Node 22.6+ strips the types):
 *   node scripts/screens.test.mts
 *
 * Covers the parts that can be proved without a device: the 128-screen map from
 * screens.md, the card and billing messages, the follow and reaction toggles,
 * the poll maths, and the story tap zones. The screens themselves need a phone
 * or a browser.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import {
  US_STATES,
  canSaveCard,
  cardBrand,
  checkCvv,
  checkEmail,
  checkExpiry,
  checkPhone,
  checkZip,
  formatCardNumber,
  formatExpiry,
  last4,
  passesLuhn,
  validateBilling,
  validateCard,
  type CardForm,
} from '../lib/spec/payValidation.ts';
import {
  followLabel,
  nextFollow,
  pollPercent,
  reactionCounts,
  tapSide,
  toggleReaction,
  vote,
} from '../lib/spec/interactions.ts';
import { FLOW_ORDER, SPEC_SCREENS, screensIn } from '../lib/spec/screens.ts';

let checks = 0;
function ok(condition: unknown, message: string) {
  assert.ok(condition, message);
  checks += 1;
}
function equal<T>(actual: T, expected: T, message: string) {
  assert.deepEqual(actual, expected, message);
  checks += 1;
}

/* --------------------------------- map ---------------------------------- */

equal(SPEC_SCREENS.length, 127, 'the table has one entry per heading in screens.md');
equal(FLOW_ORDER.length, 19, 'there are 19 sections');
equal(
  FLOW_ORDER.map((section) => screensIn(section).length),
  [5, 5, 6, 6, 7, 3, 10, 10, 11, 7, 6, 5, 4, 4, 4, 15, 5, 6, 8],
  'each section has the count from screens.md'
);
ok(
  SPEC_SCREENS.every((screen) => screen.path.startsWith('/')),
  'every screen has a path'
);
ok(
  SPEC_SCREENS.every((screen) => existsSync(new URL(`../${screen.file}`, import.meta.url))),
  'every screen route file exists'
);
ok(
  SPEC_SCREENS.every(
    (screen, index) => index === 0 || FLOW_ORDER.indexOf(screen.section) >= FLOW_ORDER.indexOf(SPEC_SCREENS[index - 1].section)
  ),
  'screens stay in document order'
);
ok(
  SPEC_SCREENS.every((screen) => screen.status === 'existing' || screen.status === 'new'),
  'every screen says if it is new'
);
equal(
  SPEC_SCREENS.filter((screen) => screen.status === 'new').length,
  14,
  '14 routes are new; the rest are reused'
);

/* ------------------------------ validation ------------------------------ */

ok(passesLuhn('4111 1111 1111 1111'), 'the spec sample card passes Luhn');
ok(!passesLuhn('4111 1111 1111 1112'), 'a mistyped card fails Luhn');
ok(!passesLuhn('4242'), 'a short number fails Luhn');
equal(cardBrand('4111 1111 1111 1111'), 'Visa', 'a 4 starts a Visa');
equal(cardBrand('5555 5555 5555 4444'), 'Mastercard', 'a 55 starts a Mastercard');
equal(cardBrand('3782 822463 10005'), 'Amex', 'a 37 starts an Amex');
equal(last4('4111 1111 1111 1111'), '1111', 'the last four are kept');
equal(formatCardNumber('4111111111111111'), '4111 1111 1111 1111', 'the number is grouped in fours');
equal(formatExpiry('1227'), '12/27', 'the expiry gets a slash');
equal(formatExpiry('1'), '1', 'a single month digit is not changed');

equal(checkExpiry('12/27', new Date('2026-12-14')), { valid: true, expired: false }, 'a future expiry is valid');
equal(checkExpiry('11/26', new Date('2026-12-14')), { valid: true, expired: true }, 'a past expiry is marked');
equal(checkExpiry('13/27').valid, false, 'month 13 is invalid');
equal(checkExpiry('1/27').valid, false, 'a slash without two digits is invalid');

ok(checkCvv('123'), 'three digits is a CVV');
ok(checkCvv('1234', '378282246310005'), 'an Amex takes four digits');
ok(!checkCvv('12'), 'two digits is not a CVV');
ok(checkEmail('sarah@example.com'), 'a simple email passes');
ok(!checkEmail('sarah@example'), 'an email without a dot fails');
ok(checkPhone('+1 (415) 555-0182'), 'a US phone with a country code passes');
ok(!checkPhone('555-0182'), 'a short phone fails');
ok(checkZip('94105'), 'a five-digit ZIP passes');
ok(checkZip('94105-1234'), 'ZIP+4 passes');
ok(!checkZip('9410'), 'a four-digit ZIP fails');
equal(US_STATES.length, 50, 'the state picker lists 50 states');
ok(US_STATES.includes('California'), 'California is in the list');

const good: CardForm = {
  number: '4111 1111 1111 1111',
  expiry: '12/27',
  cvv: '123',
  holder: 'Sarah Johnson',
  email: 'sarah@example.com',
  phone: '+1 415 555 0182',
  street: '123 Main Street',
  unit: 'Apt 4B',
  city: 'San Francisco',
  state: 'California',
  zip: '94105',
  country: 'United States',
};

equal(validateCard(good, new Date('2026-12-14')), {}, 'the spec sample card has no error');
ok(canSaveCard(good, true, new Date('2026-12-14')), 'the Save button turns on for a good form');

const badCard = validateCard({ ...good, number: '4111 1111 1111 1112', cvv: '1' }, new Date('2026-12-14'));
equal(badCard.number, 'Enter valid credit card number', 'the card message matches the spec');
equal(badCard.cvv, 'Enter valid CVV', 'the CVV message matches the spec');

const badExpiry = validateCard({ ...good, expiry: '99/99' }, new Date('2026-12-14'));
equal(badExpiry.expiry, 'Enter valid expiration', 'the expiry message matches the spec');

const badContact = validateCard(
  { ...good, email: 'nope', phone: '1' },
  new Date('2026-12-14')
);
equal(badContact.email, 'Please enter a valid email', 'the email message matches the spec');
equal(badContact.phone, 'Please enter a valid phone number', 'the phone message matches the spec');

const badBilling = validateBilling({ ...good, street: '', state: '', zip: '9' });
equal(badBilling.street, 'Enter a street address', 'a missing street is reported');
equal(badBilling.state, 'Select a state', 'a missing state is reported');
equal(badBilling.zip, 'Enter a valid ZIP code', 'a bad ZIP is reported');
ok(!canSaveCard({ ...good, zip: '9' }, true, new Date('2026-12-14')), 'Save is off while the billing block is wrong');
ok(canSaveCard({ ...good, zip: '9' }, false, new Date('2026-12-14')), 'Save ignores billing when it is closed');

/* ------------------------------- toggles -------------------------------- */

equal(nextFollow('follow', false), 'following', 'a public account follows at once');
equal(nextFollow('follow', true), 'requested', 'a private account gets a request');
equal(nextFollow('requested', true), 'follow', 'a second tap cancels the request');
equal(nextFollow('following', false), 'follow', 'Following turns back to Follow');
equal(followLabel('requested'), 'Requested', 'the button says Requested');
equal(followLabel('following'), 'Following', 'the button says Following');

let reactions: Record<string, string[]> = {};
reactions = toggleReaction(reactions, '❤️', 'me');
equal(reactions, { '❤️': ['me'] }, 'a reaction is added');
reactions = toggleReaction(reactions, '❤️', 'me');
equal(reactions, {}, 'the same reaction is removed on the second tap');
reactions = toggleReaction(reactions, '❤️', 'sam');
reactions = toggleReaction(reactions, '😂', 'me');
equal(reactionCounts(reactions), [{ emoji: '❤️', count: 1 }, { emoji: '😂', count: 1 }], 'counts are grouped by emoji');

/* --------------------------------- polls -------------------------------- */

const poll = { options: ['Handmade pasta', 'Neapolitan pizza', 'Holiday baking'], votes: [18, 22, 10] };
equal(pollPercent(poll), [36, 44, 20], 'the shares add up to 100');
const voted = vote(poll, 0, null);
equal(voted.votes, [19, 22, 10], 'a vote is added');
const changed = vote(voted, 2, 0);
equal(changed.votes, [18, 22, 11], 'a changed vote moves, it does not add a second');
equal(vote(poll, 9, null).votes, poll.votes, 'an unknown option does nothing');

/* -------------------------------- stories ------------------------------- */

equal(tapSide(80, 390), 'previous', 'the left side goes back');
equal(tapSide(300, 390), 'next', 'the right side goes on');

console.log(`screens: ${checks} checks passed`);
