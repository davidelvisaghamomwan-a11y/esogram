import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { RTCPeerConnection, RTCView, mediaDevices } from '@/lib/webrtc';
import type { MediaStream as NativeMediaStream } from 'react-native-webrtc';
import { acknowledgeCallSignals, fetchCallSignals, postCallSignal } from '@/lib/callApi';
import type { Call } from '@/lib/mockCalls';

type Props = {
  call: Call;
  muted: boolean;
  cameraOff: boolean;
  onConnected: () => void;
  onError: (message: string) => void;
  onRemoteHangup?: () => void;
  hidden?: boolean;
};

const turnUrl = process.env.EXPO_PUBLIC_TURN_URL;
const turnUsername = process.env.EXPO_PUBLIC_TURN_USERNAME;
const turnCredential = process.env.EXPO_PUBLIC_TURN_CREDENTIAL;
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  ...(turnUrl && turnUsername && turnCredential ? [{ urls: turnUrl, username: turnUsername, credential: turnCredential }] : []),
];

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function sendSignalWithRetry(callId: string, type: 'offer' | 'answer' | 'ice' | 'hangup', payload: Record<string, unknown>) {
  let message = 'Call signalling failed.';
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await postCallSignal(callId, type, payload);
    if (result.ok) return;
    message = result.message;
    if (attempt < 3) await wait(350 * (attempt + 1));
  }
  throw new Error(message);
}

async function acknowledgeWithRetry(callId: string, ids: string[]) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await acknowledgeCallSignals(callId, ids);
    if (result.ok) return;
    if (attempt < 3) await wait(350 * (attempt + 1));
  }
}

export function WebRTCMedia({ call, muted, cameraOff, onConnected, onError, onRemoteHangup, hidden = false }: Props) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<NativeMediaStream | null>(null);
  const remoteRef = useRef<NativeMediaStream | null>(null);
  const seenRef = useRef(new Set<string>());
  const remoteDescriptionSet = useRef(false);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const started = useRef(false);
  const [localUrl, setLocalUrl] = useState<string>();
  const [remoteUrl, setRemoteUrl] = useState<string>();
  const [state, setState] = useState('Preparing secure connection…');

  useEffect(() => {
    if (Platform.OS === 'web' || started.current) return;
    started.current = true;
    let alive = true;
    let poll: ReturnType<typeof setInterval> | undefined;

    const run = async () => {
      try {
        const stream = await mediaDevices.getUserMedia({
          audio: true,
          video: call.type === 'audio' ? false : true,
        });
        if (!alive) { stream.getTracks().forEach(track => track.stop()); return; }
        localRef.current = stream;
        setLocalUrl(stream.toURL());
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        pcRef.current = pc;
        stream.getTracks().forEach(track => pc.addTrack(track, stream));
        const peerEvents = pc as unknown as { addEventListener: (type: string, listener: (event: unknown) => void) => void };
        peerEvents.addEventListener('track', (event: unknown) => {
          const incoming = (event as { streams?: NativeMediaStream[] }).streams?.[0];
          if (incoming && alive) {
            remoteRef.current = incoming;
            setRemoteUrl(incoming.toURL());
          }
        });
        peerEvents.addEventListener('icecandidate', (event: unknown) => {
          const candidate = (event as { candidate?: { toJSON: () => RTCIceCandidateInit } | null }).candidate;
          if (candidate) {
            void sendSignalWithRetry(call.id, 'ice', candidate.toJSON() as unknown as Record<string, unknown>).catch(error => onError(error instanceof Error ? error.message : 'ICE signalling failed.'));
          }
        });
        peerEvents.addEventListener('connectionstatechange', () => {
          const connection = pc.connectionState;
          if (!alive) return;
          setState(connection === 'connected' ? 'Connected' : connection === 'connecting' ? 'Connecting…' : connection === 'failed' ? 'Connection failed' : connection === 'disconnected' ? 'Reconnecting…' : 'Calling…');
          if (connection === 'connected') onConnected();
          if (connection === 'failed') onError('Could not establish a peer-to-peer call. Check both devices’ internet connections and retry.');
        });
        peerEvents.addEventListener('iceconnectionstatechange', () => {
          if (pc.iceConnectionState === 'failed') {
            void pc.restartIce();
          }
        });

        if (call.direction === 'outgoing') {
          // The Worker first creates the call row; allow that authenticated write to finish before signalling.
          await new Promise(resolve => setTimeout(resolve, 1000));
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await sendSignalWithRetry(call.id, 'offer', { type: offer.type, sdp: offer.sdp });
          setState('Ringing…');
        }

        poll = setInterval(async () => {
          if (!alive || !pcRef.current) return;
          const result = await fetchCallSignals(call.id);
          if (!result.ok) return;
          const acknowledged: string[] = [];
          for (const signal of result.data) {
            if (seenRef.current.has(signal.id)) { acknowledged.push(signal.id); continue; }
            try {
              if (signal.type === 'offer' && call.direction === 'incoming') {
                await pc.setRemoteDescription({ type: 'offer', sdp: String(signal.payload.sdp ?? '') });
                remoteDescriptionSet.current = true;
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                await sendSignalWithRetry(call.id, 'answer', { type: answer.type, sdp: answer.sdp });
                for (const candidate of pendingIce.current.splice(0)) await pc.addIceCandidate(candidate);
              } else if (signal.type === 'answer' && call.direction === 'outgoing') {
                await pc.setRemoteDescription({ type: 'answer', sdp: String(signal.payload.sdp ?? '') });
                remoteDescriptionSet.current = true;
                for (const candidate of pendingIce.current.splice(0)) await pc.addIceCandidate(candidate);
              } else if (signal.type === 'ice') {
                const candidate = signal.payload as unknown as RTCIceCandidateInit;
                if (remoteDescriptionSet.current) await pc.addIceCandidate(candidate);
                else pendingIce.current.push(candidate);
              } else if (signal.type === 'hangup') {
                onRemoteHangup?.();
                pc.close();
              }
              seenRef.current.add(signal.id);
              acknowledged.push(signal.id);
            } catch (error) {
              onError(error instanceof Error ? error.message : 'Could not process call signalling.');
            }
          }
          if (acknowledged.length) await acknowledgeWithRetry(call.id, acknowledged);
        }, 900);
      } catch (error) {
        onError(error instanceof Error ? error.message : 'Unable to access the microphone or camera.');
        setState('Call setup failed');
      }
    };

    void run();
    return () => {
      alive = false;
      if (poll) clearInterval(poll);
      const pc = pcRef.current;
      if (pc) {
        pc.close();
      }
      localRef.current?.getTracks().forEach(track => track.stop());
      remoteRef.current?.getTracks().forEach(track => track.stop());
      pcRef.current = null;
      localRef.current = null;
      remoteRef.current = null;
      started.current = false;
    };
  }, [call.id, call.direction, call.type]);

  useEffect(() => {
    localRef.current?.getAudioTracks().forEach(track => { track.enabled = !muted; });
    localRef.current?.getVideoTracks().forEach(track => { track.enabled = !cameraOff; });
  }, [muted, cameraOff]);

  if (hidden) return <View pointerEvents="none" style={styles.hidden}>{remoteUrl && call.type === 'audio' ? <RTCView streamURL={remoteUrl} style={styles.audioSink} /> : null}</View>;

  if (Platform.OS === 'web') {
    return <View style={styles.notice}><Text style={styles.text}>Live calls require the Esogram Android or iOS app.</Text></View>;
  }

  return (
    <View style={styles.stage}>
      {call.type === 'audio' ? (
        <View style={styles.audio}><Text style={styles.text}>{state}</Text></View>
      ) : remoteUrl ? (
        <RTCView streamURL={remoteUrl} style={styles.remote} objectFit="cover" />
      ) : (
        <View style={styles.audio}><Text style={styles.text}>{state}</Text></View>
      )}
      {localUrl && call.type !== 'audio' && !cameraOff ? (
        <RTCView streamURL={localUrl} style={styles.local} objectFit="cover" mirror />
      ) : null}
      {call.type === 'audio' && remoteUrl ? (
        <RTCView streamURL={remoteUrl} style={styles.audioSink} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, zIndex: 2 },
  remote: { ...StyleSheet.absoluteFillObject },
  local: { position: 'absolute', right: 18, top: 54, width: 112, height: 164, borderRadius: 14, overflow: 'hidden' },
  audio: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  text: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
  notice: { padding: 16, alignItems: 'center' },
  audioSink: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
