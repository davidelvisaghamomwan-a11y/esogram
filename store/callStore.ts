/**
 * Calls (Zustand + AsyncStorage).
 *
 * A call moves one way:
 *   calling/ringing -> connected -> ended
 *   calling/ringing -> missed/declined
 * The store owns the current call and the history, so audio, video, group and
 * incoming screens all read the same state. Ending a call also writes a call
 * bubble into the DM thread and stores the history row.
 *
 * Native peer media is owned by `components/dm/WebRTCMedia.tsx`; the Worker
 * carries authenticated SDP/ICE signals while media flows peer-to-peer.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { loadRemoteSettings, saveSetting } from '@/lib/settingsApi';
import { useDmStore } from '@/store/dmStore';
import { useProfileStore } from '@/store/profileStore';
import { useBlockedStore } from '@/store/blockedStore';
import { notifyMissedCall } from '@/lib/calls/notifications';
import {
  DEFAULT_CALL_SETTINGS,
  seedCallHistory,
  type Call,
  type CallSettings,
  type CallType,
} from '@/lib/mockCalls';
import {
  acceptCallRemote,
  declineCallRemote,
  endCallRemote,
  missedCallRemote,
  startCallRemote,
  fetchCallHistory,
} from '@/lib/callApi';

const storageKey = () => `esogram.calls.v2:${auth?.currentUser?.uid ?? 'anonymous'}`;
const NO_ANSWER_MS = 30_000;

type StartInput = {
  threadId: string;
  type: CallType;
  /** Incoming calls start already ringing; normal calls start "calling". */
  incoming?: Call;
};

type CallState = {
  currentCall: Call | null;
  history: Call[];
  settings: CallSettings;
  isMuted: boolean;
  isCameraOff: boolean;
  isSpeakerOn: boolean;
  isFrontCamera: boolean;
  effectId: string | null;
  beauty: boolean;
  screenSharing: boolean;
  status: 'idle' | 'ready';

  hydrate: () => Promise<void>;
  startCall: (input: StartInput) => Call | null;
  acceptCall: (id?: string) => void;
  markMediaConnected: (id: string) => void;
  declineCall: (id?: string) => void;
  endCall: (reason?: 'ended' | 'missed' | 'declined') => Call | null;
  markMissed: (id?: string) => void;
  /** Returns false when another call is active (busy). */
  receiveIncoming: (call: Call) => 'ringing' | 'busy' | 'blocked';
  snoozeIncoming: (call: Call) => void;
  switchToVideo: () => void;
  addParticipant: (username: string) => void;
  switchToGroup: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
  toggleSpeaker: () => void;
  flipCamera: () => void;
  setEffect: (id: string | null) => void;
  toggleBeauty: () => void;
  toggleScreenShare: () => void;
  updateSettings: (patch: Partial<CallSettings>) => void;
  deleteHistory: (id: string) => void;
  clearHistory: () => void;
  blockCaller: (username: string) => void;
  reset: () => void;
};

let noAnswerTimer: ReturnType<typeof setTimeout> | null = null;

function clearNoAnswer() {
  if (noAnswerTimer) clearTimeout(noAnswerTimer);
  noAnswerTimer = null;
}

function persist(state: Pick<CallState, 'history' | 'settings'>) {
  if (!auth?.currentUser?.uid) return;
  AsyncStorage.setItem(
    storageKey(),
    JSON.stringify({ history: state.history, settings: state.settings })
  ).catch(() => {});
  void saveSetting('callSettings', state.settings).catch(() => {});
}

function me() {
  return useProfileStore.getState().me;
}

function profileUser(username: string) {
  return useProfileStore.getState().users[username];
}

/** Writes one call bubble into the matching chat. */
function appendCallMessage(call: Call, status: 'ended' | 'missed' | 'declined') {
  const thread = useDmStore.getState().threads.find((item) => item.id === call.threadId);
  if (!thread) return;
  useDmStore.getState().send(call.threadId, {
    kind: 'call',
    call: {
      type: call.type,
      status,
      durationMs: call.duration ? call.duration * 1000 : undefined,
      thumbnail: call.thumbnail,
    },
  });
}

function threadOf(threadId: string) {
  return useDmStore.getState().threads.find((item) => item.id === threadId);
}

export const useCallStore = create<CallState>((set, get) => ({
  currentCall: null,
  history: seedCallHistory(),
  settings: DEFAULT_CALL_SETTINGS,
  isMuted: false,
  isCameraOff: false,
  isSpeakerOn: false,
  isFrontCamera: true,
  effectId: null,
  beauty: false,
  screenSharing: false,
  status: 'idle',

  hydrate: async () => {
    if (get().status === 'ready') return;
    await auth?.authStateReady().catch(() => {});
    const uid = auth?.currentUser?.uid ?? null;
    if (!uid) {
      set({ currentCall: null, history: [], settings: DEFAULT_CALL_SETTINGS, status: 'ready' });
      return;
    }
    let local: Partial<{ history: Call[]; settings: CallSettings }> = {};
    try {
      const raw = await AsyncStorage.getItem(storageKey());
      if (raw) local = JSON.parse(raw) as Partial<{ history: Call[]; settings: CallSettings }>;
    } catch {
      // A broken offline cache is ignored; D1 is still queried below.
    }
    const [remoteHistory, remoteSettings] = await Promise.all([
      fetchCallHistory('all'),
      loadRemoteSettings(),
    ]);
    if (auth?.currentUser?.uid !== uid) return;
    const savedSettings = remoteSettings?.callSettings as Partial<CallSettings> | undefined;
    const history = remoteHistory.ok && Array.isArray(remoteHistory.data)
      ? remoteHistory.data
      : Array.isArray(local.history) ? local.history : [];
    const settings = { ...DEFAULT_CALL_SETTINGS, ...(savedSettings ?? local.settings ?? {}) };
    set({ currentCall: null, history, settings, status: 'ready' });
    if (!savedSettings) void saveSetting('callSettings', settings).catch(() => {});
  },

  startCall: ({ threadId, type, incoming }) => {
    const thread = threadOf(threadId);
    if (!thread) return null;
    const current = get().currentCall;
    if (current && ['calling', 'ringing', 'connected'].includes(current.status)) {
      // Tapping call twice in the same chat should not start a second call.
      if (current.threadId === threadId) return current;
      get().endCall('ended');
    }

    const handle = me();
    const other =
      thread.kind === 'direct' ? thread.members.find((member) => member !== handle) ?? handle : '';
    const username = incoming?.username ?? thread.title ?? thread.nickname ?? other;
    const blocked = other ? useProfileStore.getState().blocked.includes(other) : false;
    if (blocked) return null;
    if ((type === 'video' || type === 'group') && !get().settings.videoCalls) return null;
    if (type === 'audio' && !get().settings.audioCalls) return null;

    const call: Call = incoming ?? {
      id: `call-${Date.now()}`,
      threadId,
      username,
      avatarUrl: profileUser(other)?.avatar ?? `https://i.pravatar.cc/240?u=${other}`,
      type,
      status: 'calling',
      startedAt: null,
      endedAt: null,
      duration: 0,
      direction: 'outgoing',
      participants: thread.members.slice(0, 4),
      createdByMe: true,
      thumbnail: thread.avatar ?? profileUser(other)?.avatar,
    };

    clearNoAnswer();
    set({
      currentCall: { ...call, status: incoming ? 'ringing' : 'calling' },
      isMuted: false,
      isCameraOff: false,
      isSpeakerOn: type !== 'audio',
      isFrontCamera: true,
      effectId: null,
      beauty: false,
      screenSharing: false,
    });
    if (!incoming) void startCallRemote(call).catch(() => {});

    if (!incoming) {
      // Outgoing calls that nobody answers become a missed call after 30s.
      noAnswerTimer = setTimeout(() => {
        const active = get().currentCall;
        if (active && active.id === call.id && active.status === 'calling') {
          get().endCall('missed');
        }
      }, NO_ANSWER_MS);
    }
    return get().currentCall;
  },

  acceptCall: (id) => {
    const call = get().currentCall;
    if (!call || (id && call.id !== id)) return;
    clearNoAnswer();
    const next: Call = {
      ...call,
      status: 'ringing',
      startedAt: null,
      endedAt: null,
      duration: 0,
    };
    set({ currentCall: next });
    void acceptCallRemote(next.id).catch(() => {});
  },

  markMediaConnected: (id) => {
    const call = get().currentCall;
    if (!call || call.id !== id || !['calling', 'ringing'].includes(call.status)) return;
    set({ currentCall: { ...call, status: 'connected', startedAt: new Date().toISOString() } });
  },

  declineCall: (id) => {
    const call = get().currentCall;
    if (!call || (id && call.id !== id)) return;
    clearNoAnswer();
    const next: Call = {
      ...call,
      status: 'declined',
      endedAt: new Date().toISOString(),
      duration: 0,
    };
    set({
      currentCall: next,
      history: [next, ...get().history.filter((item) => item.id !== next.id)],
    });
    appendCallMessage(next, 'declined');
    persist(get());
    void declineCallRemote(next.id).catch(() => {});
  },

  endCall: (reason = 'ended') => {
    const call = get().currentCall;
    if (!call) return null;
    clearNoAnswer();
    const connected = call.status === 'connected';
    const finalStatus =
      reason === 'declined'
        ? 'declined'
        : reason === 'ended' && connected
          ? 'ended'
          : 'missed';
    const duration = connected && call.startedAt
      ? Math.max(0, Math.round((Date.now() - new Date(call.startedAt).getTime()) / 1000))
      : 0;
    const next: Call = {
      ...call,
      status: finalStatus,
      endedAt: new Date().toISOString(),
      duration,
    };
    set({
      currentCall: next,
      history: [next, ...get().history.filter((item) => item.id !== next.id)],
      screenSharing: false,
    });
    if (finalStatus === 'missed') appendCallMessage(next, 'missed');
    else if (finalStatus === 'declined') appendCallMessage(next, 'declined');
    else appendCallMessage(next, 'ended');
    persist(get());
    if (finalStatus === 'missed') {
      void missedCallRemote(next.id).catch(() => {});
      if (next.direction === 'incoming') void notifyMissedCall(next);
    }
    else void endCallRemote(next.id, duration).catch(() => {});
    return next;
  },

  markMissed: (id) => {
    const call = get().currentCall;
    if (!call || (id && call.id !== id)) return;
    get().endCall('missed');
  },

  receiveIncoming: (incoming) => {
    const profile = useProfileStore.getState();
    const settings = get().settings;
    const followsMe = (profile.following[incoming.username] ?? []).includes(profile.me);
    const videoBlocked = (incoming.type === 'video' || incoming.type === 'group') && !settings.videoCalls;
    const audioBlocked = incoming.type === 'audio' && !settings.audioCalls;
    const audienceBlocked =
      settings.allowCalls === 'nobody' ||
      (settings.allowCalls === 'followers' && !followsMe);
    if (profile.blocked.includes(incoming.username) || videoBlocked || audioBlocked || audienceBlocked) {
      return 'blocked';
    }
    const current = get().currentCall;
    if (current && ['calling', 'ringing', 'connected'].includes(current.status)) {
      const missed: Call = {
        ...incoming,
        status: 'missed',
        endedAt: new Date().toISOString(),
        duration: 0,
      };
      set({
        history: [missed, ...get().history.filter((item) => item.id !== missed.id)],
      });
      appendCallMessage(missed, 'missed');
      persist(get());
      return 'busy';
    }
    get().startCall({ threadId: incoming.threadId, type: incoming.type, incoming });
    return 'ringing';
  },

  snoozeIncoming: (call) => {
    const next: Call = {
      ...call,
      status: 'missed',
      endedAt: new Date().toISOString(),
      duration: 0,
    };
    set({
      currentCall: null,
      history: [next, ...get().history.filter((item) => item.id !== next.id)],
    });
    persist(get());
  },

  switchToVideo: () => {
    const call = get().currentCall;
    if (!call) return;
    set({
      currentCall: { ...call, type: call.type === 'group' ? 'group' : 'video' },
      isCameraOff: false,
    });
  },

  switchToGroup: () => {
    const call = get().currentCall;
    if (!call) return;
    set({ currentCall: { ...call, type: 'group' }, isCameraOff: false });
  },

  addParticipant: (username) => {
    const call = get().currentCall;
    if (!call) return;
    if (call.participants.includes(username)) return;
    const participants = [...call.participants, username].slice(0, 4);
    set({ currentCall: { ...call, type: 'group', participants } });
  },

  toggleMute: () => set((state) => ({ isMuted: !state.isMuted })),
  toggleCamera: () => set((state) => ({ isCameraOff: !state.isCameraOff })),
  toggleSpeaker: () => set((state) => ({ isSpeakerOn: !state.isSpeakerOn })),
  flipCamera: () => set((state) => ({ isFrontCamera: !state.isFrontCamera })),
  setEffect: (id) => set({ effectId: id }),
  toggleBeauty: () => set((state) => ({ beauty: !state.beauty })),
  toggleScreenShare: () => set((state) => ({ screenSharing: !state.screenSharing })),

  updateSettings: (patch) => {
    set({ settings: { ...get().settings, ...patch } });
    persist(get());
  },

  deleteHistory: (id) => {
    set({ history: get().history.filter((item) => item.id !== id) });
    persist(get());
  },

  clearHistory: () => {
    set({ history: [] });
    persist(get());
  },

  blockCaller: (username) => {
    useBlockedStore.getState().blockUser(username, { reason: 'Other', alsoUnfollow: true });
    set({ history: get().history.filter((item) => item.username !== username) });
    persist(get());
  },

  reset: () => {
    clearNoAnswer();
    set({
      currentCall: null,
      history: seedCallHistory(),
      settings: DEFAULT_CALL_SETTINGS,
      isMuted: false,
      isCameraOff: false,
      isSpeakerOn: false,
      isFrontCamera: true,
      effectId: null,
      beauty: false,
      screenSharing: false,
      status: 'idle',
    });
    AsyncStorage.removeItem(storageKey()).catch(() => {});
  },
}));

 
if (auth) {
  onAuthStateChanged(auth, (user) => {
    clearNoAnswer();
    useCallStore.setState({
      currentCall: null,
      history: [],
      settings: DEFAULT_CALL_SETTINGS,
      isMuted: false,
      isCameraOff: false,
      isSpeakerOn: false,
      isFrontCamera: true,
      effectId: null,
      beauty: false,
      screenSharing: false,
      status: 'idle',
    });
    if (user) void useCallStore.getState().hydrate();
  });
}

/** Seconds connected, derived from the start time so every screen agrees. */
export function callSeconds(call: Call | null, now = Date.now()): number {
  if (!call?.startedAt) return 0;
  if (call.status !== 'connected') return call.duration;
  return Math.max(0, Math.floor((now - new Date(call.startedAt).getTime()) / 1000));
}

export function hasActiveCall(state: Pick<CallState, 'currentCall'>) {
  return Boolean(
    state.currentCall && ['calling', 'ringing', 'connected'].includes(state.currentCall.status)
  );
}
