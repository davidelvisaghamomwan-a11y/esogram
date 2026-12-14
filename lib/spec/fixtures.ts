/**
 * Stub fixtures for the spec screens that have no backend yet.
 *
 * These are not demo accounts in the feed: no screen in the app renders them
 * as a real person, post or story. They are the seed content for the stubbed
 * integrations listed in `lib/spec/flags.ts`, and `lib/spec/repository.ts` is
 * the only reader. Photos come from picsum and avatars from pravatar, so the
 * screens show real images, never grey boxes.
 */

const avatar = (id: number) => `https://i.pravatar.cc/240?img=${id}`;
const photo = (id: number) => `https://picsum.photos/id/${id}/900/1200`;

/* -------------------------------------------------------------------------- */
/* Payments                                                                   */
/* -------------------------------------------------------------------------- */

export type PaymentCard = {
  id: string;
  brand: 'Visa' | 'Mastercard' | 'Amex';
  last4: string;
  expiry: string;
  holder: string;
  isDefault: boolean;
  /** Saved on this device only, per the spec's CVV note. */
  hasSavedCvv: boolean;
};

export const SPEC_CARDS: PaymentCard[] = [
  {
    id: 'card_4242',
    brand: 'Visa',
    last4: '4242',
    expiry: '08/27',
    holder: 'Sarah Johnson',
    isDefault: true,
    hasSavedCvv: true,
  },
  {
    id: 'card_1234',
    brand: 'Mastercard',
    last4: '1234',
    expiry: '03/26',
    holder: 'Sarah Johnson',
    isDefault: false,
    hasSavedCvv: false,
  },
];

export type OrderItem = { name: string; price: number; image: string };

export const SPEC_ORDER: { merchant: string; items: OrderItem[]; total: number } = {
  merchant: 'Acme Store',
  items: [
    { name: 'Everyday Canvas Tote', price: 48, image: photo(1074) },
    { name: 'Stoneware Mug, 12 oz', price: 22, image: photo(431) },
  ],
  total: 70,
};

export type ShippingOption = {
  id: string;
  label: string;
  price: number;
  detail: string;
  /** Pickup rows show the store instead of a date range. */
  pickup?: { address: string; distance: string; stock: string };
};

export const SPEC_SHIPPING: ShippingOption[] = [
  { id: 'priority', label: 'Priority USPS', price: 19.99, detail: 'Arrives Dec 30 – Dec 31' },
  { id: 'overnight', label: 'Overnight FedEx', price: 29.99, detail: 'Arrives tomorrow' },
  {
    id: 'pickup',
    label: 'In-store Pickup',
    price: 0,
    detail: 'Ready in 2 hours',
    pickup: { address: '248 Hayes St, San Francisco, CA 94102', distance: '2.3 miles', stock: 'In stock' },
  },
];

/* -------------------------------------------------------------------------- */
/* Broadcast channel                                                          */
/* -------------------------------------------------------------------------- */

export type ChannelPost = {
  id: string;
  author: string;
  avatar: string;
  time: string;
  text: string;
  reactions: number;
  image?: string;
  poll?: { question: string; options: string[]; votes: number[] };
};

export type BroadcastChannel = {
  id: string;
  name: string;
  handle: string;
  avatar: string;
  cover: string;
  members: string;
  subscribers: string;
  description: string;
  joined: boolean;
  muted: boolean;
  posts: ChannelPost[];
};

export const SPEC_CHANNELS: BroadcastChannel[] = [
  {
    id: 'demo',
    name: 'Marcella’s Kitchen',
    handle: 'chefmarcella',
    avatar: avatar(47),
    cover: photo(292),
    members: '847K subscribers',
    subscribers: '847K',
    description: 'Recipes, market runs and the occasional disaster. Updates only, no DMs.',
    joined: true,
    muted: false,
    posts: [
      {
        id: 'p1',
        author: 'chefmarcella',
        avatar: avatar(47),
        time: '2h',
        text: 'New chapter is live: the Sunday ragù, start to finish. One pot, four hours, zero stress.',
        reactions: 12400,
        image: photo(1080),
      },
      {
        id: 'p2',
        author: 'chefmarcella',
        avatar: avatar(47),
        time: 'Yesterday',
        text: 'Quick one — what should the next live cook-along be?',
        reactions: 3100,
        poll: { question: 'Next live cook-along', options: ['Handmade pasta', 'Neapolitan pizza', 'Holiday baking'], votes: [1840, 2210, 940] },
      },
      {
        id: 'p3',
        author: 'chefmarcella',
        avatar: avatar(47),
        time: 'Mon',
        text: 'Studio photo dump from the shoot. Thanks for the 91K reactions on the last drop 🔥',
        reactions: 91000,
        image: photo(1060),
      },
    ],
  },
];

/* -------------------------------------------------------------------------- */
/* Family Center                                                              */
/* -------------------------------------------------------------------------- */

export type FamilyState = {
  linked: boolean;
  teen: { username: string; name: string; avatar: string };
  supervisor: { username: string; name: string };
  pairingCode: string;
  usageToday: string;
  dailyLimit: string;
  contentFilter: 'Standard' | 'Strict';
  status: 'Active' | 'Not set up';
  restrictions: string[];
  approvals: { id: string; title: string; detail: string }[];
  activity: { id: string; label: string; time: string }[];
};

export const SPEC_FAMILY: FamilyState = {
  linked: true,
  teen: { username: 'alex_teen22', name: 'Alex Johnson', avatar: avatar(12) },
  supervisor: { username: 'sarah_j', name: 'Sarah Johnson' },
  pairingCode: 'IG-48291-XZ',
  usageToday: '1h 42m',
  dailyLimit: '2 hours',
  contentFilter: 'Standard',
  status: 'Active',
  restrictions: [
    'Only people they follow can comment on their posts',
    'Message requests from strangers are turned off',
  ],
  approvals: [
    { id: 'a1', title: 'First post', detail: 'A photo with the caption “First post! 🎉”' },
    { id: 'a2', title: 'New follow request', detail: '@skate_crew_sf wants to follow Alex' },
  ],
  activity: [
    { id: 'e1', label: 'Alex posted a photo', time: 'Today, 4:12 PM' },
    { id: 'e2', label: 'Alex followed @skate_crew_sf', time: 'Today, 3:40 PM' },
    { id: 'e3', label: 'Daily limit reached yesterday', time: 'Yesterday, 8:05 PM' },
  ],
};

/* -------------------------------------------------------------------------- */
/* Esogram AI                                                                 */
/* -------------------------------------------------------------------------- */

export type AIPersona = {
  id: string;
  name: string;
  tagline: string;
  avatar: string;
  createdBy: string;
  bio: string;
  responseStyle: 'Friendly' | 'Concise' | 'Playful' | 'Formal';
  language: string;
  notifications: boolean;
  history: { role: 'ai' | 'me'; text: string }[];
  eligible: boolean;
};

export const SPEC_PERSONAS: AIPersona[] = [
  {
    id: 'aria',
    name: 'Aria — Your Creative Muse',
    tagline: 'AI by @creativestudio',
    avatar: avatar(45),
    createdBy: 'creativestudio',
    bio: 'I help you brainstorm ideas, write captions, and spark creativity.',
    responseStyle: 'Friendly',
    language: 'English (US)',
    notifications: true,
    eligible: true,
    history: [
      { role: 'ai', text: 'Hi! I’m Aria. Ask me anything or tap a suggestion below.' },
      { role: 'me', text: 'Write a funny birthday caption for my friend Sara.' },
      { role: 'ai', text: '🎂 Happy Birthday, Sara! May your day be as lit as my training data — which is very, very lit. 🎉 #BirthdayVibes' },
    ],
  },
];

export const AI_PROMPTS = [
  'What should I cook tonight?',
  'imagine me as an astronaut',
  'Help me write a caption',
  'Summarize this',
];

export const AI_HOME_SECTIONS = [
  { id: 's1', title: 'Try this today', body: 'Five quick dinners from what is already in your fridge.' },
  { id: 's2', title: 'Make something', body: 'Turn a selfie into a poster, a sticker or a comic panel.' },
  { id: 's3', title: 'Catch up', body: 'Ask for a summary of a long caption or a saved article.' },
];

/* -------------------------------------------------------------------------- */
/* Browser                                                                    */
/* -------------------------------------------------------------------------- */

export type BrowserPage = {
  url: string;
  host: string;
  title: string;
  blocks: { type: 'heading' | 'text' | 'image'; value: string }[];
};

export const SPEC_PAGES: Record<string, BrowserPage> = {
  'acme.example': {
    url: 'https://acme.example/checkout',
    host: 'acme.example',
    title: 'Checkout — Acme Store',
    blocks: [
      { type: 'heading', value: 'Order summary' },
      { type: 'text', value: 'Everyday Canvas Tote — $48.00' },
      { type: 'text', value: 'Stoneware Mug, 12 oz — $22.00' },
      { type: 'image', value: photo(1074) },
      { type: 'heading', value: 'Delivery' },
      { type: 'text', value: '248 Hayes St, San Francisco, CA 94102' },
    ],
  },
  'theatlantic.example': {
    url: 'https://theatlantic.example/archive/the-quiet-web',
    host: 'theatlantic.example',
    title: 'The quiet web is coming back',
    blocks: [
      { type: 'heading', value: 'The quiet web is coming back' },
      { type: 'text', value: 'For a decade the internet got louder. Feeds learned to shout. Now a small group of builders is betting on rooms, not stadiums.' },
      { type: 'image', value: photo(1062) },
      { type: 'text', value: 'The shift is less about technology than about attention. A smaller audience can be a better one.' },
    ],
  },
};

/* -------------------------------------------------------------------------- */
/* Calls                                                                      */
/* -------------------------------------------------------------------------- */

export const SPEC_CALL_HISTORY = [
  { id: 'c1', username: 'priya_mehta', name: 'Priya Mehta', avatar: avatar(20), type: 'Video', time: 'Today, 4:17 PM', duration: '04:17', outcome: 'Outgoing' },
  { id: 'c2', username: 'marco.b', name: 'Marco Bellini', avatar: avatar(33), type: 'Audio', time: 'Yesterday', duration: '12:04', outcome: 'Missed' },
];

/* -------------------------------------------------------------------------- */
/* Friend map                                                                 */
/* -------------------------------------------------------------------------- */

export type MapFriend = {
  id: string;
  username: string;
  name: string;
  avatar: string;
  place: string;
  time: string;
  /** Position on the drawn map, 0–1. */
  x: number;
  y: number;
};

export const SPEC_MAP_FRIENDS: MapFriend[] = [
  { id: 'm1', username: 'surf_jenna', name: 'Jenna Park', avatar: avatar(26), place: 'Paris', time: '1 hour ago', x: 0.62, y: 0.42 },
  { id: 'm2', username: 'jakethephoto', name: 'Jake Rivera', avatar: avatar(11), place: 'Tokyo', time: '3 hours ago', x: 0.28, y: 0.72 },
  { id: 'm3', username: 'marco.b', name: 'Marco Bellini', avatar: avatar(33), place: 'Lisbon', time: '20 minutes ago', x: 0.48, y: 0.3 },
];

export const SPEC_MY_LOCATION = { place: 'New York, NY', sharing: true };

/* -------------------------------------------------------------------------- */
/* VR                                                                         */
/* -------------------------------------------------------------------------- */

export const SPEC_WORLDS = [
  { id: 'demo', name: 'Aurora Festival Grounds', creator: 'horizon_events', image: photo(1015), players: '1.2K', referral: 'instagram_post' },
  { id: '303', name: 'Studio for Two', creator: 'quietmtn', image: photo(1025), players: '84', referral: 'instagram_story' },
];

/* -------------------------------------------------------------------------- */
/* Lock screen camera                                                         */
/* -------------------------------------------------------------------------- */

export const SPEC_LOCK_PHOTOS = [
  { id: 'l1', image: photo(1012), label: 'Today 8:42 AM' },
  { id: 'l2', image: photo(1027), label: 'Today 7:15 AM' },
  { id: 'l3', image: photo(1035), label: 'Yesterday 9:02 PM' },
  { id: 'l4', image: photo(1043), label: 'Yesterday 6:30 PM' },
];
