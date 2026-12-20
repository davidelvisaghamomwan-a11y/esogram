/**
 * Esogram AI chat — esogram://direct/ai
 *
 * A chat thread with the app's own assistant. The order of the screen follows
 * the Direct AI thread:
 *   1. The AI-agent interstitial on first use, so nobody mistakes the agent
 *      for a person.
 *   2. A welcome card with prompt chips, while the thread is empty.
 *   3. The conversation: your messages on the right, the AI on the left with
 *      its sparkle avatar. A picture fills the bubble when the prompt asked
 *      for one.
 *   4. Three dots while the reply is on its way, then Try again / Share under
 *      the newest reply.
 *
 * `?side=<threadId>` opens the same assistant as a side chat about that
 * conversation. A reply then has "Send to chat", which writes it into the DM.
 *
 * The text replies are written in advance in `lib/aiChat.ts`. Pictures need the
 * key from `lib/aiImage.ts`; without it the chat says the generator is off.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GradientFill } from '@/components/GradientFill';
import { Sheet, ListRow } from '@/components/profile/ui';
import { TypingDots } from '@/components/dm/TypingDots';
import {
  AI_NAME,
  AI_SUBTITLE,
  FOLLOW_UP_PROMPTS,
  IMAGINE_PROMPTS,
  WELCOME_PROMPTS,
  type AiChatMessage,
} from '@/lib/aiChat';
import { useLayout } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { useAiChatStore } from '@/store/aiChatStore';
import { useDmStore } from '@/store/dmStore';
import { go, goBack } from '@/utils/navigation';
import { confirm } from '@/utils/confirm';

export default function MetaAiChatScreen() {
  const theme = useTheme();
  const { safeBottom, gutter, contentMax } = useLayout();
  const insets = useSafeAreaInsets();
  const { side } = useLocalSearchParams<{ side?: string }>();
  const sideThreadId = typeof side === 'string' ? side : '';

  const messages = useAiChatStore((state) => state.messages);
  const replying = useAiChatStore((state) => state.replying);
  const agentSeen = useAiChatStore((state) => state.agentSeen);
  const hydrated = useAiChatStore((state) => state.hydrated);
  const send = useAiChatStore((state) => state.send);
  const regenerate = useAiChatStore((state) => state.regenerate);
  const markAgentSeen = useAiChatStore((state) => state.markAgentSeen);
  const clear = useAiChatStore((state) => state.clear);
  const hydrate = useAiChatStore((state) => state.hydrate);

  const threads = useDmStore((state) => state.threads);
  const dmSend = useDmStore((state) => state.send);
  const sideThread = sideThreadId ? threads.find((item) => item.id === sideThreadId) : undefined;

  const [text, setText] = useState('');
  const [options, setOptions] = useState(false);
  const [imagine, setImagine] = useState(false);
  const [viewer, setViewer] = useState<AiChatMessage | null>(null);
  const scroll = useRef<ScrollView>(null);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // The newest bubble must be in view, including the dots and the picture.
  useEffect(() => {
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [messages, replying]);

  const submit = (value: string) => {
    const body = value.trim();
    if (!body || replying) return;
    send(body);
    setText('');
  };

  const clearChat = async () => {
    setOptions(false);
    const yes = await confirm({
      title: 'Clear conversation?',
      message: 'Your messages with Esogram AI are removed from this device.',
      confirmLabel: 'Clear',
    });
    if (yes) clear();
  };

  const shareReply = async (message: AiChatMessage) => {
    try {
      await Share.share({
        message: message.imageUrl
          ? `${message.prompt ?? 'Made with Esogram AI'}\n${message.imageUrl}`
          : message.text,
      });
    } catch {
      // A closed share sheet is not an error.
    }
  };

  /** Side chat: put the answer into the open conversation. */
  const sendToChat = (message: AiChatMessage) => {
    if (!sideThreadId) return;
    dmSend(sideThreadId, {
      kind: 'text',
      text: message.imageUrl ? `${message.prompt ?? 'Made with Esogram AI'}\n${message.imageUrl}` : message.text,
    });
    go(`/direct/t/${sideThreadId}`);
  };

  const longPress = (message: AiChatMessage) => {
    const buttons = [
      {
        text: 'Copy',
        onPress: () => {
          void Clipboard.setStringAsync(message.imageUrl ?? message.text);
        },
      },
      ...(sideThreadId && message.role === 'ai' ? [{ text: 'Send to chat', onPress: () => sendToChat(message) }] : []),
      { text: 'Report', style: 'destructive' as const, onPress: () => Alert.alert('Report sent', 'Thank you. We will review this reply.') },
      { text: 'Cancel', style: 'cancel' as const },
    ];
    Alert.alert('Message', undefined, buttons);
  };

  const newestAi = [...messages].reverse().find((row) => row.role === 'ai');

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { paddingHorizontal: 4, borderBottomColor: theme.border }]}>
        <Pressable
          onPress={() => goBack('/direct/inbox')}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <View style={styles.identity}>
          <View style={styles.sparkle}>
            <GradientFill from={theme.ai} to={theme.aiGradientEnd} steps={10} />
            <Ionicons name="sparkles" size={16} color={theme.onAccent} />
          </View>
          <View style={{ flexShrink: 1 }}>
            <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
              {AI_NAME}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]} numberOfLines={1}>
              {sideThread ? `Side chat · ${sideThread.title ?? 'this conversation'}` : AI_SUBTITLE}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => setOptions(true)}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Thread options">
          <Ionicons name="information-circle-outline" size={26} color={theme.text} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top + 52}>
        {sideThreadId ? (
          <View style={[styles.sideBanner, { backgroundColor: theme.aiSurface, borderBottomColor: theme.border }]}>
            <Ionicons name="chatbubble-ellipses-outline" size={15} color={theme.ai} />
            <Text style={[styles.sideText, { color: theme.textMuted }]} numberOfLines={2}>
              Side chat. Your messages here stay out of the conversation until you send one in.
            </Text>
          </View>
        ) : null}

        <ScrollView
          ref={scroll}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.body,
            { paddingHorizontal: gutter, maxWidth: contentMax, width: '100%', alignSelf: 'center' },
          ]}>
          {messages.length === 0 ? (
            <View style={[styles.welcome, { backgroundColor: theme.aiSurface, borderColor: theme.border }]}>
              <View style={styles.bigSparkle}>
                <GradientFill from={theme.ai} to={theme.aiGradientEnd} steps={12} direction="column" />
                <Ionicons name="sparkles" size={34} color={theme.onAccent} />
              </View>
              <Text style={[styles.welcomeTitle, { color: theme.text }]}>Hi! I&apos;m {AI_NAME}</Text>
              <Text style={[styles.welcomeText, { color: theme.textMuted }]}>
                I can help with captions, recipes and ideas for a post. The text replies in this build are written in
                advance, and pictures need a connected generator.
              </Text>
              <View style={styles.chips}>
                {WELCOME_PROMPTS.map((prompt) => (
                  <PromptChip key={prompt} label={prompt} onPress={() => submit(prompt)} />
                ))}
              </View>
              <Pressable
                onPress={() => setImagine(true)}
                style={[styles.imagineChip, { borderColor: theme.ai, backgroundColor: theme.background }]}
                accessibilityRole="button"
                accessibilityLabel="Open the Imagine prompts">
                <Ionicons name="image-outline" size={15} color={theme.ai} />
                <Text style={[styles.chipText, { color: theme.ai }]}>Imagine</Text>
              </Pressable>
            </View>
          ) : (
            messages.map((message) => (
              <Bubble
                key={message.id}
                message={message}
                onOpenImage={() => setViewer(message)}
                onLongPress={() => longPress(message)}
                actions={
                  message.role === 'ai' && message.id === newestAi?.id && !replying ? (
                    <View style={styles.replyActions}>
                      <Pressable
                        onPress={regenerate}
                        style={styles.replyAction}
                        accessibilityRole="button"
                        accessibilityLabel="Try again">
                        <Ionicons name="refresh" size={14} color={theme.textMuted} />
                        <Text style={[styles.replyActionText, { color: theme.textMuted }]}>Try again</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => void shareReply(message)}
                        style={styles.replyAction}
                        accessibilityRole="button"
                        accessibilityLabel="Share this reply">
                        <Ionicons name="share-outline" size={14} color={theme.textMuted} />
                        <Text style={[styles.replyActionText, { color: theme.textMuted }]}>Share</Text>
                      </Pressable>
                      {sideThreadId ? (
                        <Pressable
                          onPress={() => sendToChat(message)}
                          style={styles.replyAction}
                          accessibilityRole="button"
                          accessibilityLabel="Send this reply to the chat">
                          <Ionicons name="arrow-redo-outline" size={14} color={theme.accent} />
                          <Text style={[styles.replyActionText, { color: theme.accent }]}>Send to chat</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null
                }
              />
            ))
          )}

          {replying ? (
            <View style={styles.aiRow}>
              <View style={styles.smallSparkle}>
                <GradientFill from={theme.ai} to={theme.aiGradientEnd} steps={10} />
                <Ionicons name="sparkles" size={12} color={theme.onAccent} />
              </View>
              <View style={[styles.aiBubble, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <TypingDots color={theme.textMuted} />
              </View>
            </View>
          ) : null}

          {messages.length > 0 && !replying ? (
            <View style={styles.chips}>
              {FOLLOW_UP_PROMPTS.map((prompt) => (
                <PromptChip key={prompt} label={prompt} onPress={() => submit(prompt)} />
              ))}
            </View>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.composer,
            {
              borderTopColor: theme.border,
              backgroundColor: theme.background,
              paddingBottom: Math.max(safeBottom, 10),
            },
          ]}>
          <View style={[styles.inputPill, { backgroundColor: theme.dmInput }]}>
            <Pressable
              onPress={() => setImagine(true)}
              style={styles.imagineButton}
              accessibilityRole="button"
              accessibilityLabel="Imagine a picture">
              <Ionicons name="sparkles" size={19} color={theme.ai} />
            </Pressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={`Message ${AI_NAME}…`}
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text }]}
              multiline
              maxLength={1000}
              accessibilityLabel="Message Esogram AI"
              onSubmitEditing={() => submit(text)}
            />
            <Pressable
              onPress={() => submit(text)}
              disabled={!text.trim() || replying}
              style={[
                styles.send,
                { backgroundColor: text.trim() && !replying ? theme.accent : theme.skeleton },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !text.trim() || replying }}>
              <Ionicons name="arrow-up" size={18} color={theme.onAccent} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* The AI-agent interstitial: shown once on this device. */}
      <Modal visible={hydrated && !agentSeen} transparent animationType="fade">
        <View style={styles.introBackdrop}>
          <View style={[styles.introCard, { backgroundColor: theme.background, borderColor: theme.border }]}>
            <View style={styles.bigSparkle}>
              <GradientFill from={theme.ai} to={theme.aiGradientEnd} steps={12} direction="column" />
              <Ionicons name="sparkles" size={30} color={theme.onAccent} />
            </View>
            <Text style={[styles.introTitle, { color: theme.text }]}>{AI_NAME} is an AI</Text>
            <Text style={[styles.introText, { color: theme.textMuted }]}>
              It can write captions and ideas, and make pictures when the generator is connected. Replies are not from
              a person, and they can be wrong. Check anything important.
            </Text>
            <Pressable
              onPress={markAgentSeen}
              style={[styles.introButton, { backgroundColor: theme.accent }]}
              accessibilityRole="button"
              accessibilityLabel="Continue">
              <Text style={[styles.introButtonText, { color: theme.onAccent }]}>Continue</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Imagine canvas: three prompts that start a picture. */}
      <Sheet visible={imagine} onClose={() => setImagine(false)} title="Imagine">
        {IMAGINE_PROMPTS.map((prompt) => (
          <ListRow
            key={prompt}
            title={prompt}
            icon="image-outline"
            onPress={() => {
              setImagine(false);
              submit(prompt);
            }}
          />
        ))}
        <ListRow
          title="How pictures work"
          subtitle="The picture generator needs a connected key. Until then, the chat says it is off."
          icon="information-circle-outline"
          onPress={() => setImagine(false)}
        />
      </Sheet>

      <Sheet visible={options} onClose={() => setOptions(false)} title={AI_NAME}>
        {/* AI activity card: the numbers this device really has. */}
        <ListRow
          title="Your AI activity"
          subtitle={`${messages.length} ${messages.length === 1 ? 'message' : 'messages'} · ${
            messages.filter((row) => row.imageUrl).length
          } ${messages.filter((row) => row.imageUrl).length === 1 ? 'picture' : 'pictures'}`}
          icon="stats-chart-outline"
          onPress={() => setOptions(false)}
        />
        <ListRow
          title="Clear conversation"
          subtitle="Remove every message from this device"
          icon="trash-outline"
          destructive
          onPress={() => void clearChat()}
        />
        <ListRow
          title="About this agent"
          subtitle={agentSeen ? 'The AI notice was read on this device' : 'Read the AI notice'}
          icon="information-circle-outline"
          onPress={() => setOptions(false)}
        />
      </Sheet>

      {/* A generated picture, full screen. */}
      <Modal visible={Boolean(viewer)} transparent animationType="fade" onRequestClose={() => setViewer(null)}>
        <Pressable style={styles.viewer} onPress={() => setViewer(null)} accessibilityRole="button" accessibilityLabel="Close picture">
          {viewer?.imageUrl ? (
            <Image source={{ uri: viewer.imageUrl }} style={styles.viewerImage} contentFit="contain" />
          ) : null}
          <Text style={styles.viewerText} numberOfLines={2}>
            {viewer?.prompt ?? ''}
          </Text>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Bubble({
  message,
  actions,
  onOpenImage,
  onLongPress,
}: {
  message: AiChatMessage;
  actions?: ReactNode;
  onOpenImage: () => void;
  onLongPress: () => void;
}) {
  const theme = useTheme();
  const mine = message.role === 'user';
  return (
    <View style={[styles.row, mine ? styles.mineRow : styles.aiRow]}>
      {mine ? null : (
        <View style={styles.smallSparkle}>
          <GradientFill from={theme.ai} to={theme.aiGradientEnd} steps={10} />
          <Ionicons name="sparkles" size={12} color={theme.onAccent} />
        </View>
      )}
      <View style={{ maxWidth: '82%', gap: 6 }}>
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={350}
          accessibilityRole={message.imageUrl ? 'imagebutton' : 'text'}
          accessibilityLabel={message.imageUrl ? 'Generated picture' : message.text}
          style={[
            styles.bubble,
            message.imageUrl ? styles.imageBubble : null,
            mine
              ? { backgroundColor: theme.dmOwnBubble, borderBottomRightRadius: 4 }
              : { backgroundColor: theme.surface, borderColor: theme.border, borderBottomLeftRadius: 4 },
          ]}>
          {message.imageUrl ? (
            <Pressable onPress={onOpenImage} accessibilityRole="imagebutton" accessibilityLabel="Open the picture">
              <Image source={{ uri: message.imageUrl }} style={styles.image} contentFit="cover" />
            </Pressable>
          ) : (
            message.text.split('\n').map((line, index) => {
              const bullet = line.startsWith('- ');
              return (
                <View key={`${message.id}-${index}`} style={bullet ? styles.bulletRow : undefined}>
                  {bullet ? (
                    <Text style={[styles.bullet, { color: mine ? theme.dmOwnText : theme.text }]}>•</Text>
                  ) : null}
                  <Text
                    style={[
                      styles.bubbleText,
                      bullet ? styles.bulletText : null,
                      { color: mine ? theme.dmOwnText : theme.text },
                    ]}>
                    {bullet ? line.slice(2) : line}
                  </Text>
                </View>
              );
            })
          )}
          {mine ? null : (
            <Text style={[styles.stamp, { color: theme.textMuted }]}>
              {new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </Text>
          )}
        </Pressable>
        {actions}
      </View>
    </View>
  );
}

function PromptChip({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { borderColor: theme.ai }]}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Text style={[styles.chipText, { color: theme.ai }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  identity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  sparkle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallSparkle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  bigSparkle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '700' },
  subtitle: { fontSize: 12 },
  sideBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sideText: { flex: 1, fontSize: 11, lineHeight: 15 },
  body: { paddingTop: 16, paddingBottom: 16, gap: 10 },
  welcome: { borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, padding: 20, alignItems: 'center', gap: 10 },
  welcomeTitle: { fontSize: 20, fontWeight: '700' },
  welcomeText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, minHeight: 36 },
  imagineChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    marginTop: 2,
  },
  chipText: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  mineRow: { justifyContent: 'flex-end' },
  aiRow: { justifyContent: 'flex-start', alignItems: 'flex-end', gap: 8, flexDirection: 'row' },
  bubble: {
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 2,
  },
  imageBubble: { padding: 4, backgroundColor: 'transparent' },
  image: { width: 240, aspectRatio: 1, borderRadius: 16 },
  aiBubble: { borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, borderWidth: StyleSheet.hairlineWidth },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  bulletRow: { flexDirection: 'row', gap: 6, paddingRight: 4 },
  bullet: { fontSize: 15, lineHeight: 21 },
  bulletText: { flexShrink: 1 },
  stamp: { fontSize: 10, marginTop: 4 },
  replyActions: { flexDirection: 'row', gap: 14, paddingHorizontal: 4 },
  replyAction: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 30 },
  replyActionText: { fontSize: 12, fontWeight: '600' },
  composer: { paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  inputPill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    borderRadius: 22,
    paddingLeft: 8,
    paddingRight: 6,
    paddingVertical: 6,
  },
  imagineButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, fontSize: 15, maxHeight: 110, paddingTop: 8, paddingBottom: 8 },
  send: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  introBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  introCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    alignItems: 'center',
    gap: 12,
  },
  introTitle: { fontSize: 19, fontWeight: '700' },
  introText: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  introButton: {
    minHeight: 46,
    alignSelf: 'stretch',
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  introButtonText: { fontSize: 15, fontWeight: '700' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', alignItems: 'center', justifyContent: 'center', padding: 20, gap: 12 },
  viewerImage: { width: '100%', aspectRatio: 1, maxHeight: 520 },
  viewerText: { color: '#FFFFFF', fontSize: 13, textAlign: 'center' },
});
