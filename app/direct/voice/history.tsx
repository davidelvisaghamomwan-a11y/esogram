/**
 * Voice history — every voice message you sent or received.
 *
 * Route: /direct/voice/history
 * Deep links: esogram://direct/voice/history, https://esogram.app/direct/voice/history
 *
 * Rows are grouped by day. The search box looks in the transcription, so a
 * transcribed voice can be found by its words. Play is inline: one player for
 * the whole list, so two voices never overlap.
 */
import { Ionicons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVoiceAudioSource } from '@/lib/useVoiceAudioSource';
import { useBackgroundAudio } from '@/lib/useBackgroundAudio';
import { useEffect, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { useVoiceStore } from '@/store/voiceStore';
import { useProfileStore } from '@/store/profileStore';
import { PersonAvatar } from '@/components/dm/ui';
import { clockTime, dayLabel } from '@/lib/dm/format';
import { voiceClock, voiceSizeKb, storageLabel } from '@/data/mockVoice';
import type { DmMessage } from '@/lib/dmData';
import { confirm } from '@/utils/confirm';
import { go, goBack } from '@/utils/navigation';
import { Notice, useNotice } from '@/components/profile/ui';

export default function VoiceHistoryRoute() {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const me = useProfileStore((state) => state.me);
  const threads = useDmStore((state) => state.threads);
  const messagesByThread = useDmStore((state) => state.messages);
  const transcriptions = useVoiceStore((state) => state.transcriptions);
  const clearHistory = useVoiceStore((state) => state.clearHistory);
  const { notice, show } = useNotice();
  const [query, setQuery] = useState('');
  const [current, setCurrent] = useState<DmMessage | null>(null);
  const player = useAudioPlayer(useVoiceAudioSource(current?.media));
  const status = useAudioPlayerStatus(player);
  useBackgroundAudio(player, status.playing, { title: 'Voice message', artist: current?.senderId });

  const nameOf = (threadId: string) => {
    const thread = threads.find((item) => item.id === threadId);
    const other = thread?.members.find((member) => member !== me);
    return thread?.nickname || thread?.title || other || 'Conversation';
  };

  const rows = useMemo(() => {
    const all: DmMessage[] = [];
    threads.forEach((thread) => {
      (messagesByThread[thread.id] ?? []).forEach((message) => {
        if (message.kind === 'voice' && !message.deleted) all.push(message);
      });
    });
    const text = query.trim().toLowerCase();
    const filtered = text
      ? all.filter((message) => {
          const known = transcriptions[message.id] ?? message.text ?? '';
          return (
            known.toLowerCase().includes(text) ||
            nameOf(message.threadId).toLowerCase().includes(text)
          );
        })
      : all;
    return filtered.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threads, messagesByThread, transcriptions, query, me]);

  const totalKb = rows.reduce(
    (total, message) => total + voiceSizeKb(message.durationMs ?? 0, 'high'),
    0
  );

  const groups = useMemo(() => {
    const map = new Map<string, DmMessage[]>();
    rows.forEach((message) => {
      const key = dayLabel(message.createdAt);
      map.set(key, [...(map.get(key) ?? []), message]);
    });
    return [...map.entries()];
  }, [rows]);

  const open = (message: DmMessage) => {
    if (current?.id === message.id) {
      if (status.playing) player.pause();
      else if (status.isLoaded) player.play();
      return;
    }
    setCurrent(message);
    useVoiceStore.getState().setPlaying(message.id);
  };

  useEffect(() => {
    if (current && status.isLoaded) player.play();
  }, [current, player, status.isLoaded]);

  const deleteOne = (message: DmMessage) => {
    useDmStore.getState().deleteMessage(message.threadId, message.id);
    show('Voice message deleted');
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack('/direct/inbox')} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Voice messages</Text>
      </View>

      <View style={[styles.search, { backgroundColor: theme.dmInput }]}>
        <Ionicons name="search" size={16} color={theme.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search voice messages"
          placeholderTextColor={theme.textMuted}
          style={[styles.searchInput, { color: theme.text }]}
        />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: safeBottom + 30 }}>
        <Text style={[styles.summary, { color: theme.textMuted }]}>
          {rows.length} {rows.length === 1 ? 'voice message' : 'voice messages'} · {storageLabel(totalKb)}
        </Text>

        {groups.map(([label, items]) => (
          <View key={label}>
            <Text style={[styles.day, { color: theme.textMuted }]}>{label}</Text>
            {items.map((message) => {
              const playing = current?.id === message.id && status.playing;
              return (
                <View key={message.id} style={[styles.row, { borderBottomColor: theme.border }]}>
                  <Pressable
                    onPress={() => open(message)}
                    style={[styles.play, { backgroundColor: theme.dmOwnBubble }]}
                    accessibilityRole="button"
                    accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}>
                    <Ionicons name={playing ? 'pause' : 'play'} size={16} color="#FFFFFF" />
                  </Pressable>
                  <PersonAvatar username={message.senderId} size={34} />
                  <Pressable
                    style={{ flex: 1 }}
                    onPress={() => go(`/direct/t/${message.threadId}/voice/${message.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel="Open voice message">
                    <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                      {message.senderId === me ? 'You' : message.senderId}
                    </Text>
                    <Text style={[styles.meta, { color: theme.textMuted }]} numberOfLines={1}>
                      {voiceClock(message.durationMs)} · {nameOf(message.threadId)} ·{' '}
                      {clockTime(message.createdAt)}
                      {transcriptions[message.id] ? ` · “${transcriptions[message.id]}”` : ''}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => go(`/direct/forward/${message.id}`)}
                    style={styles.smallIcon}
                    accessibilityRole="button"
                    accessibilityLabel="Forward voice message">
                    <Ionicons name="arrow-redo-outline" size={19} color={theme.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => deleteOne(message)}
                    style={styles.smallIcon}
                    accessibilityRole="button"
                    accessibilityLabel="Delete voice message">
                    <Ionicons name="trash-outline" size={19} color={theme.danger} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}

        {!rows.length ? (
          <Text style={[styles.empty, { color: theme.textMuted }]}>
            No voice messages yet. Hold the mic in a chat to send one.
          </Text>
        ) : null}

        {rows.length ? (
          <Pressable
            onPress={() => {
              void confirm({
                title: 'Delete all voice messages?',
                message: 'Every voice message leaves your chats. This cannot be undone.',
                confirmLabel: 'Delete all',
                destructive: true,
              }).then((ok) => {
                if (!ok) return;
                rows.forEach((message) =>
                  useDmStore.getState().deleteMessage(message.threadId, message.id)
                );
                clearHistory();
                setCurrent(null);
                show('Voice history cleared');
              });
            }}
            style={[styles.clearAll, { borderColor: theme.border }]}
            accessibilityRole="button">
            <Text style={[styles.clearText, { color: theme.danger }]}>Delete all voice messages</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <Notice message={notice} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, margin: 12, borderRadius: 10, paddingHorizontal: 10, height: 40 },
  searchInput: { flex: 1, fontSize: 14 },
  summary: { fontSize: 12, paddingHorizontal: 16, paddingBottom: 8 },
  day: { fontSize: 12, fontWeight: '700', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, textTransform: 'uppercase', letterSpacing: 0.4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, minHeight: 60, borderBottomWidth: StyleSheet.hairlineWidth },
  play: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 14, fontWeight: '600' },
  meta: { fontSize: 12, marginTop: 2 },
  smallIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 24, fontSize: 13, lineHeight: 19 },
  clearAll: { marginTop: 18, borderTopWidth: StyleSheet.hairlineWidth, minHeight: 52, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontSize: 14, fontWeight: '600' },
});
