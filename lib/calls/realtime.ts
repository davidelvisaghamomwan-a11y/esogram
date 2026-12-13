/**
 * Calls over the existing Socket.io connection.
 *
 * Events:
 *   call_incoming  { callId, threadId, username, type, avatarUrl? }
 *   call_accepted  { callId }
 *   call_declined  { callId }
 *   call_ended     { callId, duration? }
 *   call_missed    { callId }
 *
 * Without EXPO_PUBLIC_DM_SOCKET_URL the function is a no-op. The incoming test
 * route (`/direct/call/incoming/456`) still exercises the full incoming UI.
 */
import { router } from 'expo-router';
import { AppState } from 'react-native';
import { getRealtimeSocket } from '@/lib/dm/realtime';
import { useCallStore } from '@/store/callStore';
import { useProfileStore } from '@/store/profileStore';
import type { Call, CallType } from '@/lib/mockCalls';
import { notifyIncomingCall, notifyMissedCall } from '@/lib/calls/notifications';
import { declineCallRemote, fetchIncomingCalls } from '@/lib/callApi';

type IncomingPayload = {
  callId?: string;
  id?: string;
  threadId?: string;
  username?: string;
  type?: CallType;
  avatarUrl?: string;
  participants?: string[];
};

function incomingCall(payload: IncomingPayload): Call | null {
  const id = payload.callId ?? payload.id;
  const threadId = payload.threadId;
  if (!id || !threadId) return null;
  const username = payload.username ?? 'Instagram user';
  return {
    id,
    threadId,
    username,
    avatarUrl:
      payload.avatarUrl ??
      useProfileStore.getState().users[username]?.avatar ??
      `https://i.pravatar.cc/240?u=${encodeURIComponent(username)}`,
    type: payload.type ?? 'video',
    status: 'ringing',
    startedAt: null,
    endedAt: null,
    duration: 0,
    direction: 'incoming',
    participants: payload.participants ?? [useProfileStore.getState().me, username],
    createdByMe: false,
  };
}

export function startCallRealtime(): () => void {
  const socket = getRealtimeSocket();
  const seenInvitations = new Set<string>();
  let stopped = false;
  const pollIncoming = async () => {
    const result = await fetchIncomingCalls();
    if (!result.ok || stopped) return;
    for (const call of result.data) {
      if (seenInvitations.has(call.id)) continue;
      seenInvitations.add(call.id);
      const incoming = { ...call, direction: 'incoming' as const, status: 'ringing' as const, createdByMe: false };
      const received = useCallStore.getState().receiveIncoming(incoming);
      if (received === 'ringing') {
        if (AppState.currentState === 'active') router.push(`/direct/call/incoming/${encodeURIComponent(call.id)}` as never);
        else void notifyIncomingCall(incoming);
      } else {
        void declineCallRemote(call.id);
        if (received === 'busy') void notifyMissedCall(incoming);
      }
    }
  };
  void pollIncoming();
  const pollTimer = setInterval(() => { void pollIncoming(); }, 2500);

  const onIncoming = (payload: IncomingPayload) => {
    const call = incomingCall(payload);
    if (!call || seenInvitations.has(call.id)) return;
    seenInvitations.add(call.id);
    const result = useCallStore.getState().receiveIncoming(call);
    if (result === 'ringing') {
      if (AppState.currentState === 'active') {
        router.push(`/direct/call/incoming/${encodeURIComponent(call.id)}` as never);
      } else {
        void notifyIncomingCall(call);
      }
    } else {
      void declineCallRemote(call.id);
      if (result === 'busy') void notifyMissedCall(call);
    }
  };

  const onAccepted = (payload: { callId?: string; id?: string }) => {
    const call = useCallStore.getState().currentCall;
    const id = payload.callId ?? payload.id;
    if (call && (!id || call.id === id)) useCallStore.getState().acceptCall(call.id);
  };

  const onDeclined = (payload: { callId?: string; id?: string }) => {
    const call = useCallStore.getState().currentCall;
    const id = payload.callId ?? payload.id;
    if (call && (!id || call.id === id)) useCallStore.getState().declineCall(id);
  };

  const onEnded = (payload: { callId?: string; id?: string }) => {
    const call = useCallStore.getState().currentCall;
    const id = payload.callId ?? payload.id;
    if (call && (!id || call.id === id)) useCallStore.getState().endCall('ended');
  };

  const onMissed = (payload: { callId?: string; id?: string }) => {
    const call = useCallStore.getState().currentCall;
    const id = payload.callId ?? payload.id;
    if (call && (!id || call.id === id)) useCallStore.getState().markMissed(id);
  };

  socket?.on('call_incoming', onIncoming);
  socket?.on('call_accepted', onAccepted);
  socket?.on('call_declined', onDeclined);
  socket?.on('call_ended', onEnded);
  socket?.on('call_missed', onMissed);

  return () => {
    stopped = true;
    clearInterval(pollTimer);
    socket?.off('call_incoming', onIncoming);
    socket?.off('call_accepted', onAccepted);
    socket?.off('call_declined', onDeclined);
    socket?.off('call_ended', onEnded);
    socket?.off('call_missed', onMissed);
  };
}
