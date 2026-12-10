/**
 * Polls, questions and quizzes (Zustand + AsyncStorage).
 *
 * The card messages are DM messages that carry `interactionId`; this store
 * keeps the votes, answers and scores. A vote here changes the bubble, the
 * detail screen and the results at once, the way a socket event would.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  DEMO_POLLS,
  DEMO_QUESTIONS,
  DEMO_QUIZZES,
  durationEnd,
  DURATIONS,
  type Poll,
  type PollDuration,
  type Question,
  type Quiz,
} from '@/data/mockPolls';

const STORAGE_KEY = 'instaclone.polls.v1';

const uid = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

type PollState = {
  polls: Poll[];
  questions: Question[];
  quizzes: Quiz[];

  /** POST /threads/:id/poll */
  createPoll: (input: {
    threadId: string;
    senderId: string;
    question: string;
    options: string[];
    duration: PollDuration;
    allowMultiple: boolean;
  }) => Poll | null;
  /** POST /poll/:id/vote */
  votePoll: (pollId: string, username: string, optionId: string) => void;
  /** POST /poll/:id/close */
  closePoll: (pollId: string, by: string) => void;

  /** POST /threads/:id/question */
  createQuestion: (input: { threadId: string; senderId: string; question: string }) => Question | null;
  /** POST /question/:id/answer */
  answerQuestion: (questionId: string, userId: string, text: string) => void;
  likeAnswer: (questionId: string, answerId: string, userId: string) => void;

  /** POST /threads/:id/quiz */
  createQuiz: (input: {
    threadId: string;
    senderId: string;
    question: string;
    options: string[];
    correctIndex: number;
    timeLimit: number;
  }) => Quiz | null;
  /** POST /quiz/:id/answer */
  answerQuiz: (
    quizId: string,
    userId: string,
    optionId: string,
    msLeft: number
  ) => { correct: boolean } | null;
  reset: () => void;
};

export const usePollStore = create<PollState>((set, get) => ({
  polls: DEMO_POLLS,
  questions: DEMO_QUESTIONS,
  quizzes: DEMO_QUIZZES,

  createPoll: ({ threadId, senderId, question, options, duration, allowMultiple }) => {
    const text = question.trim();
    const items = options.map((item) => item.trim()).filter(Boolean);
    if (!text || items.length < 2) return null;
    const poll: Poll = {
      id: uid('poll'),
      threadId,
      senderId,
      question: text,
      options: items.map((item, index) => ({ id: `po-${index}-${Date.now()}`, text: item, voters: [] })),
      createdAt: new Date().toISOString(),
      expiresAt: durationEnd(DURATIONS.find((item) => item.key === duration)?.ms ?? null),
      isClosed: false,
      allowMultiple,
      votedBy: [],
    };
    set((state) => ({ polls: [poll, ...state.polls] }));
    return poll;
  },

  votePoll: (pollId, username, optionId) =>
    set((state) => ({
      polls: state.polls.map((poll) => {
        if (poll.id !== pollId) return poll;
        // One vote per person: a second tap on another option replaces it,
        // unless the poll allows more than one.
        const options = poll.options.map((option) => {
          const voted = option.voters.includes(username);
          if (option.id === optionId) {
            return voted && poll.allowMultiple
              ? { ...option, voters: option.voters.filter((item) => item !== username) }
              : voted
                ? option
                : { ...option, voters: [...option.voters, username] };
          }
          if (!poll.allowMultiple) {
            return { ...option, voters: option.voters.filter((item) => item !== username) };
          }
          return option;
        });
        return {
          ...poll,
          options,
          votedBy: poll.votedBy.includes(username) ? poll.votedBy : [...poll.votedBy, username],
        };
      }),
    })),

  closePoll: (pollId, by) =>
    set((state) => ({
      polls: state.polls.map((poll) =>
        poll.id === pollId ? { ...poll, isClosed: true, closedBy: by } : poll
      ),
    })),

  createQuestion: ({ threadId, senderId, question }) => {
    const text = question.trim();
    if (!text) return null;
    const item: Question = {
      id: uid('question'),
      threadId,
      senderId,
      question: text,
      createdAt: new Date().toISOString(),
      answers: [],
    };
    set((state) => ({ questions: [item, ...state.questions] }));
    return item;
  },

  answerQuestion: (questionId, userId, text) =>
    set((state) => ({
      questions: state.questions.map((question) =>
        question.id === questionId && text.trim()
          ? {
              ...question,
              answers: [
                ...question.answers,
                {
                  id: uid('qa'),
                  userId,
                  text: text.trim(),
                  createdAt: new Date().toISOString(),
                  likes: [],
                },
              ],
            }
          : question
      ),
    })),

  likeAnswer: (questionId, answerId, userId) =>
    set((state) => ({
      questions: state.questions.map((question) =>
        question.id === questionId
          ? {
              ...question,
              answers: question.answers.map((answer) =>
                answer.id === answerId
                  ? {
                      ...answer,
                      likes: answer.likes.includes(userId)
                        ? answer.likes.filter((item) => item !== userId)
                        : [...answer.likes, userId],
                    }
                  : answer
              ),
            }
          : question
      ),
    })),

  createQuiz: ({ threadId, senderId, question, options, correctIndex, timeLimit }) => {
    const text = question.trim();
    const items = options.map((item) => item.trim()).filter(Boolean);
    if (!text || items.length < 2) return null;
    const quiz: Quiz = {
      id: uid('quiz'),
      threadId,
      senderId,
      question: text,
      options: items.map((item, index) => ({
        id: `qo-${index}-${Date.now()}`,
        text: item,
        isCorrect: index === correctIndex,
      })),
      timeLimit,
      createdAt: new Date().toISOString(),
      answers: [],
    };
    set((state) => ({ quizzes: [quiz, ...state.quizzes] }));
    return quiz;
  },

  answerQuiz: (quizId, userId, optionId, msLeft) => {
    const quiz = get().quizzes.find((item) => item.id === quizId);
    const option = quiz?.options.find((item) => item.id === optionId);
    if (!quiz || !option) return null;
    if (quiz.answers.some((answer) => answer.userId === userId)) {
      return { correct: false };
    }
    set((state) => ({
      quizzes: state.quizzes.map((item) =>
        item.id === quizId
          ? {
              ...item,
              answers: [
                ...item.answers,
                {
                  userId,
                  optionId,
                  correct: option.isCorrect,
                  msLeft: Math.max(0, msLeft),
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : item
      ),
    }));
    return { correct: option.isCorrect };
  },

  reset: () => set({ polls: DEMO_POLLS, questions: DEMO_QUESTIONS, quizzes: DEMO_QUIZZES }),
}));

/* AsyncStorage persistence                                                   */

type Persisted = Pick<PollState, 'polls' | 'questions' | 'quizzes'>;

function persistedFields(state: PollState): Persisted {
  return { polls: state.polls, questions: state.questions, quizzes: state.quizzes };
}

export async function hydratePollStore(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as Partial<Persisted>;
    usePollStore.setState({
      polls: saved.polls ?? DEMO_POLLS,
      questions: saved.questions ?? DEMO_QUESTIONS,
      quizzes: saved.quizzes ?? DEMO_QUIZZES,
    });
  } catch {
    // A bad record starts fresh.
  }
}

usePollStore.subscribe((state) => {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(persistedFields(state))).catch(() => {});
});

void hydratePollStore();
