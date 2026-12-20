/**
 * Full-screen views for a poll, a question and a quiz.
 *
 * Routes:
 *   /direct/t/:threadId/poll/:pollId
 *   /direct/t/:threadId/question/:questionId
 *   /direct/t/:threadId/quiz/:quizId
 * Deep links:
 *   esogram://direct/t/123/poll/456
 *   esogram://direct/t/123/question/456
 *   esogram://direct/t/123/quiz/456
 *
 * The bubble is the quick view; here you get every voter, every answer and the
 * quiz leaderboard, plus Share and Close.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useProfileStore } from '@/store/profileStore';
import { usePollStore } from '@/store/pollStore';
import {
  optionPercent,
  pollIsOver,
  pollTotal,
  pollWinner,
  timeLeft,
} from '@/data/mockPolls';
import { PersonAvatar } from '@/components/dm/ui';
import { Notice, useNotice } from '@/components/profile/ui';
import { go, goBack } from '@/utils/navigation';

function Shell({
  title,
  threadId,
  children,
}: {
  title: string;
  threadId: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const { safeBottom } = useLayout();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => goBack(`/direct/t/${threadId}`)} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={theme.text} />
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: safeBottom + 30 }}>{children}</ScrollView>
    </SafeAreaView>
  );
}

export function PollDetailScreen({ pollId }: { pollId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const poll = usePollStore((state) => state.polls.find((item) => item.id === pollId));
  const votePoll = usePollStore((state) => state.votePoll);
  const closePoll = usePollStore((state) => state.closePoll);
  const { notice, show } = useNotice();

  if (!poll) {
    return (
      <Shell title="Poll" threadId="dm-jordan">
        <Text style={{ color: theme.textMuted }}>This poll is gone.</Text>
      </Shell>
    );
  }

  const total = pollTotal(poll);
  const voted = poll.options.some((option) => option.voters.includes(me));
  const over = pollIsOver(poll);
  const winner = pollWinner(poll);

  return (
    <Shell title="Poll" threadId={poll.threadId}>
      <Text style={[styles.kicker, { color: theme.textMuted }]}>
        {poll.senderId === me ? 'You' : poll.senderId} · {timeLeft(poll)}
      </Text>
      <Text style={[styles.question, { color: theme.text }]}>{poll.question}</Text>
      <Text style={[styles.meta, { color: theme.textMuted }]}>
        {total} {total === 1 ? 'vote' : 'votes'}
        {poll.allowMultiple ? ' · more than one allowed' : ''}
      </Text>

      <View style={{ gap: 10, marginTop: 16 }}>
        {poll.options.map((option) => {
          const percent = optionPercent(option.voters.length, total);
          const mine = option.voters.includes(me);
          const isWinner = winner?.id === option.id && total > 0;
          return (
            <Pressable
              key={option.id}
              onPress={() => {
                if (!over && !voted) {
                  votePoll(poll.id, me, option.id);
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                }
              }}
              style={[styles.option, { borderColor: mine || isWinner ? '#0095F6' : '#DBDBDB' }]}
              accessibilityRole="button"
              accessibilityLabel={`${option.text}, ${percent} percent`}>
              <View
                style={[
                  styles.fill,
                  { width: `${voted || over ? percent : 0}%`, backgroundColor: mine || isWinner ? '#0095F6' : '#C7C7C7' },
                ]}
              />
              <View style={styles.optionRow}>
                {/* White text only where the blue bar is long enough behind it. */}
                <Text
                  style={[
                    styles.optionText,
                    { color: (mine || isWinner) && percent >= 60 ? '#FFFFFF' : '#000000' },
                  ]}>
                  {option.text}
                </Text>
                {voted || over ? (
                  <Text
                    style={[
                      styles.optionPercent,
                      { color: (mine || isWinner) && percent >= 60 ? '#FFFFFF' : '#000000' },
                    ]}>
                    {percent}%
                  </Text>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {voted || over ? (
        <View style={{ marginTop: 18, gap: 14 }}>
          {poll.options.map((option) => (
            <View key={option.id}>
              <Text style={[styles.votersTitle, { color: theme.text }]}>
                {option.text} · {option.voters.length}
              </Text>
              {option.voters.map((username) => (
                <Pressable
                  key={username}
                  onPress={() => go(`/profile/${username}`)}
                  style={styles.voter}
                  accessibilityRole="button">
                  <PersonAvatar username={username} size={30} />
                  <Text style={[styles.voterName, { color: theme.text }]}>{username}</Text>
                  <Ionicons name="chevron-forward" size={15} color={theme.textMuted} />
                </Pressable>
              ))}
              {!option.voters.length ? (
                <Text style={[styles.meta, { color: theme.textMuted }]}>No votes</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {poll.senderId === me && !poll.isClosed ? (
        <Pressable
          onPress={() => {
            closePoll(poll.id, me);
            show('Poll closed');
          }}
          style={[styles.primary, { backgroundColor: theme.dmInput }]}
          accessibilityRole="button">
          <Text style={{ color: theme.danger, fontWeight: '700' }}>Close poll</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={() =>
          void Share.share({ message: `https://esogram.com/direct/t/${poll.threadId}/poll/${poll.id}` })
        }
        style={[styles.primary, { backgroundColor: theme.accent }]}
        accessibilityRole="button">
        <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Share poll</Text>
      </Pressable>
      <Notice message={notice} />
    </Shell>
  );
}

export function QuestionDetailScreen({ questionId }: { questionId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const question = usePollStore((state) => state.questions.find((item) => item.id === questionId));
  const answerQuestion = usePollStore((state) => state.answerQuestion);
  const likeAnswer = usePollStore((state) => state.likeAnswer);
  const [text, setText] = useState('');

  if (!question) {
    return (
      <Shell title="Question" threadId="dm-jordan">
        <Text style={{ color: theme.textMuted }}>This question is gone.</Text>
      </Shell>
    );
  }

  const mine = question.answers.find((answer) => answer.userId === me);

  return (
    <Shell title="Question" threadId={question.threadId}>
      <Text style={[styles.kicker, { color: theme.textMuted }]}>
        Asked by {question.senderId === me ? 'you' : question.senderId}
      </Text>
      <Text style={[styles.question, { color: theme.text }]}>{question.question}</Text>

      {!mine || question.senderId === me ? (
        <View style={{ marginTop: 16, gap: 8 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type your answer…"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.dmInput, color: theme.text }]}
            multiline
          />
          <Pressable
            onPress={() => {
              if (!text.trim()) return;
              answerQuestion(question.id, me, text);
              setText('');
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }}
            style={[styles.primary, { backgroundColor: theme.accent }]}
            accessibilityRole="button">
            <Text style={{ color: theme.onAccent, fontWeight: '700' }}>Send answer</Text>
          </Pressable>
        </View>
      ) : null}

      <Text style={[styles.section, { color: theme.textMuted }]}>
        {question.answers.length} {question.answers.length === 1 ? 'answer' : 'answers'}
      </Text>
      {question.answers.map((answer) => (
        <View key={answer.id} style={[styles.answer, { borderBottomColor: theme.border }]}>
          <PersonAvatar username={answer.userId} size={32} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.voterName, { color: theme.text }]}>{answer.userId}</Text>
            <Text style={[styles.answerText, { color: theme.text }]}>{answer.text}</Text>
          </View>
          <Pressable
            onPress={() => likeAnswer(question.id, answer.id, me)}
            style={styles.like}
            accessibilityRole="button"
            accessibilityLabel="Like answer">
            <Ionicons
              name={answer.likes.includes(me) ? 'heart' : 'heart-outline'}
              size={18}
              color={answer.likes.includes(me) ? '#ED4956' : theme.textMuted}
            />
            {answer.likes.length ? (
              <Text style={{ color: theme.textMuted, fontSize: 11 }}>{answer.likes.length}</Text>
            ) : null}
          </Pressable>
        </View>
      ))}
    </Shell>
  );
}

export function QuizDetailScreen({ quizId }: { quizId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const quiz = usePollStore((state) => state.quizzes.find((item) => item.id === quizId));

  if (!quiz) {
    return (
      <Shell title="Quiz" threadId="dm-jordan">
        <Text style={{ color: theme.textMuted }}>This quiz is gone.</Text>
      </Shell>
    );
  }

  const myAnswer = quiz.answers.find((answer) => answer.userId === me);
  const correctOption = quiz.options.find((option) => option.isCorrect);
  const myCorrect = quiz.answers.filter((answer) => answer.correct && answer.userId === me).length;
  const ranking = [...quiz.answers].sort((a, b) => Number(b.correct) - Number(a.correct) || b.msLeft - a.msLeft);

  return (
    <Shell title="Quiz" threadId={quiz.threadId}>
      <View style={styles.quizHero}>
        <Text style={styles.quizKicker}>QUIZ FROM {quiz.senderId === me ? 'YOU' : quiz.senderId.toUpperCase()}</Text>
        <Text style={styles.quizQuestion}>{quiz.question}</Text>
        <Text style={styles.quizTimer}>{quiz.timeLimit}s limit</Text>
      </View>

      <View style={{ gap: 8, marginTop: 14 }}>
        {quiz.options.map((option) => {
          const chosen = myAnswer?.optionId === option.id;
          return (
            <View
              key={option.id}
              style={[
                styles.option,
                { borderColor: option.isCorrect ? '#00D400' : chosen ? '#FF3040' : theme.border },
              ]}>
              <Text style={[styles.optionText, { color: theme.text }]}>{option.text}</Text>
              {option.isCorrect ? <Ionicons name="checkmark-circle" size={18} color="#00D400" /> : null}
              {chosen && !option.isCorrect ? <Ionicons name="close-circle" size={18} color="#FF3040" /> : null}
            </View>
          );
        })}
      </View>

      <Text style={[styles.section, { color: theme.textMuted }]}>Your result</Text>
      <Text style={[styles.meta, { color: theme.text }]}>
        {myAnswer
          ? myAnswer.correct
            ? `Correct! You answered ${correctOption?.text}`
            : `Wrong. Correct is ${correctOption?.text}`
          : 'You have not answered yet'}
        {myCorrect ? ` · ${myCorrect}/${quiz.answers.length} correct` : ''}
      </Text>

      <Text style={[styles.section, { color: theme.textMuted }]}>Leaderboard</Text>
      {ranking.map((answer, index) => (
        <View key={answer.userId} style={[styles.answer, { borderBottomColor: theme.border }]}>
          <Text style={[styles.rank, { color: theme.textMuted }]}>{index + 1}</Text>
          <PersonAvatar username={answer.userId} size={30} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.voterName, { color: theme.text }]}>{answer.userId}</Text>
            <Text style={{ color: theme.textMuted, fontSize: 11 }}>
              {answer.correct ? 'Correct' : 'Wrong'} · {Math.round(answer.msLeft / 100) / 10}s left
            </Text>
          </View>
          <Ionicons
            name={answer.correct ? 'checkmark-circle' : 'close-circle'}
            size={18}
            color={answer.correct ? '#00D400' : '#FF3040'}
          />
        </View>
      ))}
      {!ranking.length ? (
        <Text style={[styles.meta, { color: theme.textMuted }]}>No answers yet</Text>
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  kicker: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  question: { fontSize: 20, fontWeight: '700', marginTop: 6 },
  meta: { fontSize: 12, marginTop: 6 },
  option: { height: 46, borderRadius: 12, borderWidth: 1, overflow: 'hidden', justifyContent: 'center', paddingHorizontal: 12, backgroundColor: '#FFFFFF' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionText: { flex: 1, fontSize: 15 },
  optionPercent: { fontSize: 13, fontWeight: '700' },
  votersTitle: { fontSize: 13, fontWeight: '700', marginBottom: 4 },
  voter: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  voterName: { flex: 1, fontSize: 14, fontWeight: '600' },
  primary: { height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  input: { minHeight: 76, borderRadius: 10, padding: 12, fontSize: 14, textAlignVertical: 'top' },
  section: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 22, marginBottom: 8 },
  answer: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  answerText: { fontSize: 13, marginTop: 2 },
  like: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
  quizHero: { backgroundColor: '#7C3AED', borderRadius: 16, padding: 16 },
  quizKicker: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  quizQuestion: { color: '#FFFFFF', fontSize: 18, fontWeight: '700', marginTop: 6 },
  quizTimer: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 6 },
  rank: { width: 18, fontSize: 13, fontWeight: '700' },
});
