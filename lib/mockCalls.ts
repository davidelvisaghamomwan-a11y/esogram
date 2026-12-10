/**
 * Call fixtures and shared call types.
 *
 * Everything in the call UI reads these types. The history is local demo data
 * until the Worker has `/calls`; the screens never invent a person: handles
 * match `lib/profileData.ts` and thread ids match `lib/dmData.ts`.
 */

export type CallType = 'audio' | 'video' | 'group';
export type CallStatus = 'calling' | 'ringing' | 'connected' | 'ended' | 'missed' | 'declined';
export type CallDirection = 'outgoing' | 'incoming';

export type Call = {
  id: string;
  threadId: string;
  /** The other person on a direct call. The group title on a group call. */
  username: string;
  avatarUrl: string;
  type: CallType;
  status: CallStatus;
  startedAt: string | null;
  endedAt: string | null;
  /** Seconds connected. A missed or declined call is 0. */
  duration: number;
  direction: CallDirection;
  /** Usernames in the call, including you. */
  participants: string[];
  /** True when this account started the call. */
  createdByMe: boolean;
  /** Video-call thumbnail shown in chat and history. */
  thumbnail?: string;
};

export type CallSettings = {
  allowCalls: 'everyone' | 'followers' | 'nobody';
  videoCalls: boolean;
  audioCalls: boolean;
  showHistory: boolean;
  ringtone: string;
  vibration: boolean;
  dataSaver: boolean;
};

export type CallHistoryFilter = 'all' | 'missed' | 'audio' | 'video';

export const DEFAULT_CALL_SETTINGS: CallSettings = {
  allowCalls: 'everyone',
  videoCalls: true,
  audioCalls: true,
  showHistory: true,
  ringtone: 'default',
  vibration: true,
  dataSaver: false,
};

export const CALL_RINGTONES = [
  { id: 'default', label: 'Default' },
  { id: 'chime', label: 'Chime' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'night', label: 'Night' },
  { id: 'soft', label: 'Soft bells' },
];

/** A short public-domain demo loop; a real call uses the native ringtone. */
export const CALL_RINGTONE_URL =
  'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3';

const avatar = (handle: string) =>
  `https://i.pravatar.cc/240?u=${encodeURIComponent(handle)}`;

const at = (minutesAgo: number) =>
  new Date(Date.now() - minutesAgo * 60_000).toISOString();

export function seedCallHistory(): Call[] {
  return [
    {
      id: 'call-seed-1',
      threadId: 'dm-jordan',
      username: 'jordan_hikes',
      avatarUrl: avatar('jordan_hikes'),
      type: 'video',
      status: 'ended',
      startedAt: at(95),
      endedAt: at(90),
      duration: 312,
      direction: 'incoming',
      participants: ['alex_travels', 'jordan_hikes'],
      createdByMe: false,
      thumbnail: avatar('jordan_hikes'),
    },
    {
      id: 'call-seed-2',
      threadId: 'dm-lina',
      username: 'lina_bakes',
      avatarUrl: avatar('lina_bakes'),
      type: 'audio',
      status: 'ended',
      startedAt: at(240),
      endedAt: at(238),
      duration: 154,
      direction: 'outgoing',
      participants: ['alex_travels', 'lina_bakes'],
      createdByMe: true,
    },
    {
      id: 'call-seed-3',
      threadId: 'dm-theo',
      username: 'theo_wanders',
      avatarUrl: avatar('theo_wanders'),
      type: 'video',
      status: 'missed',
      startedAt: at(1_440),
      endedAt: at(1_438),
      duration: 0,
      direction: 'incoming',
      participants: ['alex_travels', 'theo_wanders'],
      createdByMe: false,
    },
    {
      id: 'call-seed-4',
      threadId: 'dm-kyoto',
      username: 'Kyoto crew',
      avatarUrl: avatar('maya.films'),
      type: 'group',
      status: 'ended',
      startedAt: at(2_880),
      endedAt: at(2_870),
      duration: 634,
      direction: 'outgoing',
      participants: ['alex_travels', 'maya.films', 'theo_wanders'],
      createdByMe: true,
      thumbnail: avatar('maya.films'),
    },
    {
      id: 'call-seed-5',
      threadId: 'dm-maya',
      username: 'maya.films',
      avatarUrl: avatar('maya.films'),
      type: 'audio',
      status: 'declined',
      startedAt: at(4_320),
      endedAt: at(4_320),
      duration: 0,
      direction: 'outgoing',
      participants: ['alex_travels', 'maya.films'],
      createdByMe: true,
    },
  ];
}

/** Deep link incoming calls. `callId` in the URL picks one. */
export const DEMO_INCOMING_CALLS: Record<string, Call> = {
  '456': {
    id: '456',
    threadId: 'dm-jordan',
    username: 'jordan_hikes',
    avatarUrl: avatar('jordan_hikes'),
    type: 'video',
    status: 'ringing',
    startedAt: null,
    endedAt: null,
    duration: 0,
    direction: 'incoming',
    participants: ['alex_travels', 'jordan_hikes'],
    createdByMe: false,
    thumbnail: avatar('jordan_hikes'),
  },
  incoming_lina: {
    id: 'incoming_lina',
    threadId: 'dm-lina',
    username: 'lina_bakes',
    avatarUrl: avatar('lina_bakes'),
    type: 'audio',
    status: 'ringing',
    startedAt: null,
    endedAt: null,
    duration: 0,
    direction: 'incoming',
    participants: ['alex_travels', 'lina_bakes'],
    createdByMe: false,
  },
  incoming_group: {
    id: 'incoming_group',
    threadId: 'dm-kyoto',
    username: 'Kyoto crew',
    avatarUrl: avatar('maya.films'),
    type: 'group',
    status: 'ringing',
    startedAt: null,
    endedAt: null,
    duration: 0,
    direction: 'incoming',
    participants: ['alex_travels', 'maya.films', 'theo_wanders'],
    createdByMe: false,
    thumbnail: avatar('maya.films'),
  },
};

export function demoIncomingCall(callId: string): Call {
  return DEMO_INCOMING_CALLS[callId] ?? DEMO_INCOMING_CALLS['456'];
}

/** "2:34", "0:09". */
export function callDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "Yesterday 8:30 PM", "Today 9:14 AM", "4 Dec 6:02 PM". */
export function callTime(iso: string | null): string {
  if (!iso) return 'No answer';
  const date = new Date(iso);
  const today = new Date();
  const startOf = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(date)) / 86_400_000);
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return `${date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time}`;
}

/** "Video", "Audio", "Group video". */
export function callTypeLabel(type: CallType): string {
  if (type === 'video') return 'Video';
  if (type === 'group') return 'Group video';
  return 'Audio';
}
