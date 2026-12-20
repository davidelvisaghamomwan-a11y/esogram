/**
 * Create a poll, a question or a quiz in one chat.
 *
 * Routes:
 *   /direct/t/:threadId/poll/create      app/direct/t/[threadId]/poll/create.tsx
 *   /direct/t/:threadId/question/create  app/direct/t/[threadId]/question/create.tsx
 *   /direct/t/:threadId/quiz/create      app/direct/t/[threadId]/quiz/create.tsx
 * Deep links:
 *   esogram://direct/t/123/poll/create
 *   esogram://direct/t/123/question/create
 *   esogram://direct/t/123/quiz/create
 *
 * The form creates the card in `store/pollStore.ts`, then sends a DM message
 * with `interactionId`, so the bubble and the detail screen read one record.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useDmStore } from '@/store/dmStore';
import { usePollStore } from '@/store/pollStore';
import { useProfileStore } from '@/store/profileStore';
import { DURATIONS, type PollDuration } from '@/data/mockPolls';
import { Notice, useNotice } from '@/components/profile/ui';
import { goBack } from '@/utils/navigation';

function ScreenShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={onClose} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={24} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      </View>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: safeBottom + 30 }}>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function PollCreateScreen({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const createPoll = usePollStore((state) => state.createPoll);
  const { notice, show } = useNotice();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [duration, setDuration] = useState<PollDuration>('24h');
  const [allowMultiple, setAllowMultiple] = useState(false);

  const ready = question.trim().length > 0 && options.filter((item) => item.trim()).length >= 2;

  const create = () => {
    const poll = createPoll({
      threadId,
      senderId: me,
      question,
      options,
      duration,
      allowMultiple,
    });
    if (!poll) return;
    useDmStore.getState().send(threadId, { kind: 'poll', interactionId: poll.id });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    show('Poll created');
    goBack(`/direct/t/${threadId}`);
  };

  return (
    <ScreenShell title="Create poll" onClose={() => goBack(`/direct/t/${threadId}`)}>
      <Text style={[styles.label, { color: theme.textMuted }]}>Question</Text>
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder="Ask a question…"
        placeholderTextColor={theme.textMuted}
        maxLength={100}
        style={[styles.input, { backgroundColor: theme.dmInput, color: theme.text }]}
      />
      <Text style={[styles.counter, { color: theme.textMuted }]}>{question.length}/100</Text>

      <Text style={[styles.label, { color: theme.textMuted }]}>Options</Text>
      {options.map((option, index) => (
        <View key={index} style={styles.optionRow}>
          <TextInput
            value={option}
            onChangeText={(value) =>
              setOptions((current) => current.map((item, i) => (i === index ? value : item)))
            }
            placeholder={`Option ${index + 1}`}
            placeholderTextColor={theme.textMuted}
            maxLength={40}
            style={[styles.input, styles.optionInput, { backgroundColor: theme.dmInput, color: theme.text }]}
          />
          {options.length > 2 ? (
            <Pressable
              onPress={() => setOptions((current) => current.filter((_, i) => i !== index))}
              style={styles.removeButton}
              accessibilityRole="button"
              accessibilityLabel={`Remove option ${index + 1}`}>
              <Ionicons name="remove-circle-outline" size={22} color={theme.danger} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {options.length < 4 ? (
        <Pressable
          onPress={() => setOptions((current) => [...current, ''])}
          style={styles.addOption}
          accessibilityRole="button">
          <Ionicons name="add" size={18} color={theme.accent} />
          <Text style={{ color: theme.accent, fontWeight: '600' }}>Add option</Text>
        </Pressable>
      ) : null}

      <Text style={[styles.label, { color: theme.textMuted }]}>Duration</Text>
      <View style={styles.durations}>
        {DURATIONS.map((item) => {
          const on = duration === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setDuration(item.key)}
              style={[
                styles.duration,
                { borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.accent : 'transparent' },
              ]}
              accessibilityRole="button">
              <Text style={{ color: on ? theme.onAccent : theme.text, fontWeight: '600', fontSize: 12 }}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.switchTitle, { color: theme.text }]}>Allow multiple votes</Text>
          <Text style={[styles.switchHint, { color: theme.textMuted }]}>Each person can pick more than one option.</Text>
        </View>
        <Switch
          value={allowMultiple}
          onValueChange={setAllowMultiple}
          trackColor={{ true: theme.accent, false: theme.border }}
        />
      </View>

      <Pressable
        onPress={create}
        disabled={!ready}
        style={[styles.primary, { backgroundColor: ready ? theme.accent : theme.border }]}
        accessibilityRole="button"
        accessibilityLabel="Create poll">
        <Text style={{ color: ready ? theme.onAccent : theme.textMuted, fontWeight: '700' }}>Create poll</Text>
      </Pressable>
      <Notice message={notice} />
    </ScreenShell>
  );
}

export function QuestionCreateScreen({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const createQuestion = usePollStore((state) => state.createQuestion);
  const { notice, show } = useNotice();
  const [question, setQuestion] = useState('');

  const create = () => {
    const item = createQuestion({ threadId, senderId: me, question });
    if (!item) return;
    useDmStore.getState().send(threadId, { kind: 'question', interactionId: item.id });
    show('Question sent');
    goBack(`/direct/t/${threadId}`);
  };

  return (
    <ScreenShell title="Ask a question" onClose={() => goBack(`/direct/t/${threadId}`)}>
      <Text style={[styles.label, { color: theme.textMuted }]}>Question</Text>
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder="Ask me anything…"
        placeholderTextColor={theme.textMuted}
        maxLength={120}
        multiline
        style={[styles.input, styles.multiline, { backgroundColor: theme.dmInput, color: theme.text }]}
      />
      <Text style={[styles.hint, { color: theme.textMuted }]}>
        Everyone in this chat can answer once. You see every answer here.
      </Text>
      <Pressable
        onPress={create}
        disabled={!question.trim()}
        style={[styles.primary, { backgroundColor: question.trim() ? theme.accent : theme.border }]}
        accessibilityRole="button"
        accessibilityLabel="Create question">
        <Text style={{ color: question.trim() ? theme.onAccent : theme.textMuted, fontWeight: '700' }}>
          Create question
        </Text>
      </Pressable>
      <Notice message={notice} />
    </ScreenShell>
  );
}

export function QuizCreateScreen({ threadId }: { threadId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const createQuiz = usePollStore((state) => state.createQuiz);
  const { notice, show } = useNotice();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [correct, setCorrect] = useState(0);
  const [limit, setLimit] = useState(15);

  const ready = question.trim().length > 0 && options.filter((item) => item.trim()).length >= 2;

  const create = () => {
    const quiz = createQuiz({
      threadId,
      senderId: me,
      question,
      options,
      correctIndex: correct,
      timeLimit: limit,
    });
    if (!quiz) return;
    useDmStore.getState().send(threadId, { kind: 'quiz', interactionId: quiz.id });
    show('Quiz sent');
    goBack(`/direct/t/${threadId}`);
  };

  return (
    <ScreenShell title="Create quiz" onClose={() => goBack(`/direct/t/${threadId}`)}>
      <Text style={[styles.label, { color: theme.textMuted }]}>Question</Text>
      <TextInput
        value={question}
        onChangeText={setQuestion}
        placeholder="What is my favourite…"
        placeholderTextColor={theme.textMuted}
        maxLength={100}
        style={[styles.input, { backgroundColor: theme.dmInput, color: theme.text }]}
      />

      <Text style={[styles.label, { color: theme.textMuted }]}>Options — tap the circle on the correct one</Text>
      {options.map((option, index) => (
        <View key={index} style={styles.optionRow}>
          <Pressable
            onPress={() => setCorrect(index)}
            style={[styles.radio, { borderColor: correct === index ? '#00D400' : theme.border }]}
            accessibilityRole="radio"
            accessibilityLabel={`Mark option ${index + 1} correct`}>
            {correct === index ? <View style={styles.radioDot} /> : null}
          </Pressable>
          <TextInput
            value={option}
            onChangeText={(value) =>
              setOptions((current) => current.map((item, i) => (i === index ? value : item)))
            }
            placeholder={`Option ${index + 1}`}
            placeholderTextColor={theme.textMuted}
            maxLength={40}
            style={[styles.input, styles.optionInput, { backgroundColor: theme.dmInput, color: theme.text }]}
          />
          {options.length > 2 ? (
            <Pressable
              onPress={() => setOptions((current) => current.filter((_, i) => i !== index))}
              style={styles.removeButton}
              accessibilityRole="button"
              accessibilityLabel={`Remove option ${index + 1}`}>
              <Ionicons name="remove-circle-outline" size={22} color={theme.danger} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {options.length < 4 ? (
        <Pressable onPress={() => setOptions((current) => [...current, ''])} style={styles.addOption} accessibilityRole="button">
          <Ionicons name="add" size={18} color={theme.accent} />
          <Text style={{ color: theme.accent, fontWeight: '600' }}>Add option</Text>
        </Pressable>
      ) : null}

      <Text style={[styles.label, { color: theme.textMuted }]}>Time limit</Text>
      <View style={styles.durations}>
        {[10, 15, 30, 60].map((seconds) => {
          const on = limit === seconds;
          return (
            <Pressable
              key={seconds}
              onPress={() => setLimit(seconds)}
              style={[
                styles.duration,
                { borderColor: on ? theme.accent : theme.border, backgroundColor: on ? theme.accent : 'transparent' },
              ]}
              accessibilityRole="button">
              <Text style={{ color: on ? theme.onAccent : theme.text, fontWeight: '600', fontSize: 12 }}>
                {seconds}s
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        onPress={create}
        disabled={!ready}
        style={[styles.primary, { backgroundColor: ready ? '#7C3AED' : theme.border }]}
        accessibilityRole="button"
        accessibilityLabel="Create quiz">
        <Text style={{ color: ready ? '#FFFFFF' : theme.textMuted, fontWeight: '700' }}>Create quiz</Text>
      </Pressable>
      <Notice message={notice} />
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 14, marginBottom: 8 },
  input: { minHeight: 46, borderRadius: 10, paddingHorizontal: 12, fontSize: 15 },
  optionInput: { flex: 1 },
  multiline: { minHeight: 90, paddingTop: 12, textAlignVertical: 'top' },
  counter: { fontSize: 11, alignSelf: 'flex-end', marginTop: 4 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  removeButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  addOption: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  durations: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  duration: { height: 36, paddingHorizontal: 14, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20 },
  switchTitle: { fontSize: 15, fontWeight: '600' },
  switchHint: { fontSize: 12, marginTop: 2 },
  primary: { height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 24 },
  hint: { fontSize: 12, lineHeight: 18, marginTop: 8 },
  radio: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#00D400' },
});
