/**
 * Poll, question and quiz cards inside a chat.
 *
 * A card is a white (poll, question) or purple (quiz) block, not a bubble, so
 * it reads as something you can tap. The state comes from
 * `store/pollStore.ts`, which is also what the detail screens read.
 *
 *   Poll      question, options, live bars after your vote, voters sheet,
 *             "Poll closed" when the creator closed it or the time is up
 *   Question  the question, the answer field, and the answers for the creator
 *   Quiz      purple gradient, 10–60 s timer, green for correct, red for wrong
 *
 * Every card opens its detail route:
 *   /direct/t/:threadId/poll/:pollId
 *   /direct/t/:threadId/question/:questionId
 *   /direct/t/:threadId/quiz/:quizId
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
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
import { go } from '@/utils/navigation';

/* Gradient bands, the same trick as the theme background. */
const BANDS = 24;
function mix(from: string, to: string, t: number): string {
  const parse = (value: string) => [0, 2, 4].map((index) => parseInt(value.replace('#', '').slice(index, index + 2), 16));
  const a = parse(from);
  const b = parse(to);
  return `#${[0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t).toString(16).padStart(2, '0')).join('')}`;
}

function Gradient({ from, to }: { from: string; to: string }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: BANDS }).map((_, index) => (
        <View
          key={index}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: `${(index * 100) / BANDS}%`,
            height: `${100 / BANDS + 0.8}%`,
            backgroundColor: mix(from, to, index / (BANDS - 1)),
          }}
        />
      ))}
    </View>
  );
}

/* ── Poll ─────────────────────────────────────────────────────────────── */

export function PollBubble({ pollId }: { pollId: string }) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const poll = usePollStore((state) => state.polls.find((item) => item.id === pollId));
  const votePoll = usePollStore((state) => state.votePoll);
  const closePoll = usePollStore((state) => state.closePoll);
  const [votersFor, setVotersFor] = useState<string | null>(null);

  if (!poll) return null;
  const total = pollTotal(poll);
  const voted = poll.options.some((option) => option.voters.includes(me));
  const over = pollIsOver(poll);
  const showResults = voted || over;
  const winner = pollWinner(poll);
  const myOption = poll.options.find((option) => option.voters.includes(me));
  const sender = poll.senderId === me ? 'You' : poll.senderId;

  return (
    <View style={[styles.card, { borderColor: '#DBDBDB' }]}>
      <Pressable
        onPress={() => go(`/direct/t/${poll.threadId}/poll/${poll.id}`)}
        accessibilityRole="button"
        accessibilityLabel="Open poll">
        <Text style={[styles.kicker, { color: '#737373' }]}>POLL · {sender}</Text>
        <Text style={styles.question}>{poll.question}</Text>
        <Text style={[styles.meta, { color: '#737373' }]}>
          {over ? 'Poll closed' : timeLeft(poll)} · {total} {total === 1 ? 'vote' : 'votes'}
        </Text>
      </Pressable>

      <View style={{ gap: 8, marginTop: 10 }}>
        {poll.options.map((option) => {
          const percent = optionPercent(option.voters.length, total);
          const mine = option.voters.includes(me);
          const isWinner = Boolean(winner && winner.id === option.id && total > 0);
          return (
            <Pressable
              key={option.id}
              disabled={over && !showResults}
              onPress={() => {
                if (!showResults) {
                  votePoll(poll.id, me, option.id);
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                } else {
                  setVotersFor(option.id);
                }
              }}
              style={[
                styles.option,
                { backgroundColor: showResults ? '#EFEFEF' : '#FFFFFF', borderColor: '#DBDBDB' },
                showResults && (mine || isWinner) ? styles.optionOn : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                showResults ? `${option.text}, ${percent} percent` : `Vote ${option.text}`
              }>
              {showResults ? (
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${percent}%`,
                      backgroundColor: mine || isWinner ? '#0095F6' : '#C7C7C7',
                    },
                  ]}
                />
              ) : null}
              <View style={styles.optionRow}>
                {/* White text only where the blue bar is long enough behind it. */}
                <Text
                  style={[
                    styles.optionText,
                    { color: (mine || isWinner) && percent >= 60 ? '#FFFFFF' : '#000000' },
                  ]}
                  numberOfLines={2}>
                  {option.text}
                </Text>
                {showResults ? (
                  <Text
                    style={[
                      styles.percent,
                      { color: (mine || isWinner) && percent >= 60 ? '#FFFFFF' : '#000000' },
                    ]}>
                    {percent}%
                  </Text>
                ) : null}
                {mine ? <Ionicons name="checkmark-circle" size={15} color="#FFFFFF" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      {showResults && myOption ? (
        <Text style={[styles.meta, { color: '#737373', marginTop: 8 }]}>
          You voted {myOption.text}
        </Text>
      ) : null}
      {poll.isClosed ? (
        <Text style={[styles.meta, { color: '#737373', marginTop: 4 }]}>
          Closed by {poll.closedBy === me ? 'you' : poll.closedBy ?? 'the creator'}
        </Text>
      ) : null}

      {poll.senderId === me && !poll.isClosed ? (
        <Pressable
          onPress={() => {
            closePoll(poll.id, me);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }}
          style={styles.smallAction}
          accessibilityRole="button">
          <Text style={[styles.smallActionText, { color: '#0095F6' }]}>Close poll</Text>
        </Pressable>
      ) : null}

      <Modal visible={Boolean(votersFor)} transparent animationType="fade" onRequestClose={() => setVotersFor(null)}>
        <Pressable style={styles.backdrop} onPress={() => setVotersFor(null)} />
        <View style={[styles.votersSheet, { backgroundColor: theme.background }]}>
          <Text style={[styles.votersTitle, { color: theme.text }]}>
            {poll.options.find((option) => option.id === votersFor)?.text ?? 'Voters'}
          </Text>
          {(poll.options.find((option) => option.id === votersFor)?.voters ?? []).map((username) => (
            <Pressable
              key={username}
              onPress={() => {
                setVotersFor(null);
                go(`/profile/${username}`);
              }}
              style={styles.voterRow}
              accessibilityRole="button">
              <PersonAvatar username={username} size={32} />
              <Text style={[styles.voterName, { color: theme.text }]}>{username}</Text>
              <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
            </Pressable>
          ))}
          {!poll.options.find((option) => option.id === votersFor)?.voters.length ? (
            <Text style={[styles.meta, { color: theme.textMuted, padding: 12 }]}>No votes yet</Text>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

/* ── Question ─────────────────────────────────────────────────────────── */

export function QuestionBubble({ questionId }: { questionId: string }) {
  const me = useProfileStore((state) => state.me);
  const question = usePollStore((state) => state.questions.find((item) => item.id === questionId));
  const answerQuestion = usePollStore((state) => state.answerQuestion);
  const likeAnswer = usePollStore((state) => state.likeAnswer);
  const [text, setText] = useState('');
  if (!question) return null;

  const creator = question.senderId === me;
  const mine = question.answers.find((answer) => answer.userId === me);

  return (
    <View style={[styles.card, { borderColor: '#DBDBDB' }]}>
      <Pressable
        onPress={() => go(`/direct/t/${question.threadId}/question/${question.id}`)}
        accessibilityRole="button">
        <Text style={[styles.kicker, { color: '#737373' }]}>
          QUESTION FROM {question.senderId === me ? 'YOU' : question.senderId.toUpperCase()}
        </Text>
        <Text style={styles.question}>{question.question}</Text>
      </Pressable>

      {creator ? (
        <View style={{ marginTop: 10, gap: 10 }}>
          <Text style={[styles.meta, { color: '#737373' }]}>
            {question.answers.length} {question.answers.length === 1 ? 'answer' : 'answers'}
          </Text>
          {question.answers.map((answer) => (
            <View key={answer.id} style={styles.answerRow}>
              <PersonAvatar username={answer.userId} size={26} />
              <View style={{ flex: 1 }}>
                <Text style={styles.answerName}>{answer.userId}</Text>
                <Text style={styles.answerText}>{answer.text}</Text>
              </View>
              <Pressable
                onPress={() => {
                  likeAnswer(question.id, answer.id, me);
                  Haptics.selectionAsync().catch(() => {});
                }}
                style={styles.like}
                accessibilityRole="button"
                accessibilityLabel="Like answer">
                <Ionicons
                  name={answer.likes.includes(me) ? 'heart' : 'heart-outline'}
                  size={16}
                  color={answer.likes.includes(me) ? '#ED4956' : '#737373'}
                />
                {answer.likes.length ? <Text style={styles.likes}>{answer.likes.length}</Text> : null}
              </Pressable>
            </View>
          ))}
        </View>
      ) : mine ? (
        <View style={{ marginTop: 10 }}>
          <Text style={[styles.meta, { color: '#737373' }]}>You answered</Text>
          <Text style={styles.answerText}>{mine.text}</Text>
        </View>
      ) : (
        <View style={{ marginTop: 10, gap: 8 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type your answer…"
            placeholderTextColor="#737373"
            style={styles.input}
            multiline
          />
          <Pressable
            onPress={() => {
              if (!text.trim()) return;
              answerQuestion(question.id, me, text);
              setText('');
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            }}
            style={[styles.primary, { backgroundColor: '#0095F6' }]}
            accessibilityRole="button"
            accessibilityLabel="Send answer">
            <Text style={styles.primaryText}>Send answer</Text>
          </Pressable>
          {question.answers.length ? (
            <Text style={[styles.meta, { color: '#737373' }]}>
              {question.answers.length} {question.answers.length === 1 ? 'answer' : 'answers'} so far
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

/* ── Quiz ─────────────────────────────────────────────────────────────── */

export function QuizBubble({ quizId }: { quizId: string }) {
  const me = useProfileStore((state) => state.me);
  const quiz = usePollStore((state) => state.quizzes.find((item) => item.id === quizId));
  const answerQuiz = usePollStore((state) => state.answerQuiz);
  const [now, setNow] = useState(Date.now());
  const [flash, setFlash] = useState<'correct' | 'wrong' | null>(null);
  const shake = useRef(new Animated.Value(0)).current;

  // The clock starts when the card is on screen, not when it was created: a
  // quiz you open an hour later still gives you its full time.
  const openedAt = useRef(Date.now()).current;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  if (!quiz) return null;
  const myAnswer = quiz.answers.find((answer) => answer.userId === me);
  const deadline = openedAt + quiz.timeLimit * 1000;
  const msLeft = Math.max(0, deadline - now);
  const secondsLeft = Math.ceil(msLeft / 1000);
  const over = msLeft <= 0 || Boolean(myAnswer);
  const correctOption = quiz.options.find((option) => option.isCorrect);

  const pick = (optionId: string) => {
    if (over) return;
    const result = answerQuiz(quiz.id, me, optionId, msLeft);
    if (!result) return;
    setFlash(result.correct ? 'correct' : 'wrong');
    if (result.correct) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      Animated.sequence([
        Animated.timing(shake, { toValue: 6, duration: 60, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -6, duration: 60, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
    }
  };

  return (
    <Animated.View style={[styles.quizCard, { transform: [{ translateX: shake }] }]}>
      <Gradient from="#7C3AED" to="#0095F6" />
      <Pressable
        onPress={() => go(`/direct/t/${quiz.threadId}/quiz/${quiz.id}`)}
        accessibilityRole="button"
        accessibilityLabel="Open quiz">
        <View style={styles.quizHead}>
          <Text style={styles.quizKicker}>QUIZ</Text>
          <View style={styles.timerPill}>
            <Ionicons name="time-outline" size={13} color="#FFFFFF" />
            <Text style={styles.timerText}>{over ? (myAnswer ? 'Done' : "Time's up") : `${secondsLeft}s`}</Text>
          </View>
        </View>
        <Text style={styles.quizQuestion}>{quiz.question}</Text>
      </Pressable>

      <View style={{ gap: 8, marginTop: 12 }}>
        {quiz.options.map((option) => {
          const chosen = myAnswer?.optionId === option.id;
          const revealCorrect = over && option.isCorrect;
          return (
            <Pressable
              key={option.id}
              onPress={() => pick(option.id)}
              disabled={over}
              style={[
                styles.quizOption,
                revealCorrect ? { backgroundColor: '#00D400' } : null,
                chosen && !option.isCorrect ? { backgroundColor: '#FF3040' } : null,
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Answer ${option.text}`}>
              <Text
                style={[
                  styles.quizOptionText,
                  revealCorrect || (chosen && !option.isCorrect) ? { color: '#FFFFFF' } : null,
                ]}>
                {option.text}
              </Text>
              {revealCorrect ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
              {chosen && !option.isCorrect ? <Ionicons name="close" size={16} color="#FFFFFF" /> : null}
            </Pressable>
          );
        })}
      </View>

      {myAnswer ? (
        <Text style={styles.quizResult}>
          {myAnswer.correct ? 'Correct! 🎉' : `Wrong! Correct is ${correctOption?.text ?? '—'}`}
        </Text>
      ) : msLeft <= 0 ? (
        <Text style={styles.quizResult}>Time’s up! Correct is {correctOption?.text ?? '—'}</Text>
      ) : (
        <Text style={styles.quizHint}>{flash === 'correct' ? 'Correct! 🎉' : 'Tap an answer before the timer ends'}</Text>
      )}

      <Text style={styles.quizScore}>
        {quiz.answers.length
          ? `${quiz.answers.filter((answer) => answer.correct).length}/${quiz.answers.length} correct`
          : 'No answers yet'}
      </Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 240,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: '#FFFFFF',
    padding: 12,
  },
  kicker: { fontSize: 10, fontWeight: '700', letterSpacing: 0.4 },
  question: { fontSize: 15, fontWeight: '700', color: '#000000', marginTop: 3 },
  meta: { fontSize: 12, marginTop: 3 },
  option: {
    height: 36,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  optionOn: { borderColor: '#0095F6' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  optionText: { flex: 1, fontSize: 14 },
  percent: { fontSize: 12, fontWeight: '700' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.92 },
  smallAction: { marginTop: 10, alignSelf: 'flex-start' },
  smallActionText: { fontSize: 12, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  votersSheet: { borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 12, maxHeight: '55%' },
  votersTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  voterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  voterName: { flex: 1, fontSize: 14 },
  answerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  answerName: { fontSize: 12, fontWeight: '700', color: '#000000' },
  answerText: { fontSize: 13, color: '#000000', marginTop: 1 },
  like: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingTop: 2 },
  likes: { fontSize: 11, color: '#737373' },
  input: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#EFEFEF',
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#000000',
  },
  primary: { height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  quizCard: { width: 250, borderRadius: 16, padding: 14, overflow: 'hidden' },
  quizHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  quizKicker: { color: 'rgba(255,255,255,0.85)', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  timerPill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3 },
  timerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  quizQuestion: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', marginTop: 6 },
  quizOption: {
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  quizOptionText: { flex: 1, color: '#000000', fontSize: 14 },
  quizResult: { color: '#FFFFFF', fontSize: 13, fontWeight: '700', marginTop: 10 },
  quizHint: { color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 10 },
  quizScore: { color: 'rgba(255,255,255,0.85)', fontSize: 11, marginTop: 4 },
});
