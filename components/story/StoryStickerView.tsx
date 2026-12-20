/**
 * One interactive sticker on a story.
 *
 * Every type from the brief works on tap:
 *   poll       vote, then show the percentages
 *   quiz       answer, then green (correct) or red (wrong) + the right answer
 *   question   opens a small answer box, the answer goes to the owner
 *   slider     drag the emoji along the track
 *   mention    /profile/:username
 *   location   /explore/location/:locationId
 *   hashtag    /explore/tags/:tag
 *   link       Linking.openURL, also on swipe-up in the viewer
 *   music      /reels/audio/:audioId
 *   countdown  sets a reminder
 *   gif        decorative
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  Linking,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { PollSticker } from '@/components/PollSticker';
import { QuestionSticker } from '@/components/QuestionSticker';
import { QuizSticker } from '@/components/QuizSticker';
import { EmojiSliderSticker } from '@/components/EmojiSliderSticker';
import { MusicSticker } from '@/components/MusicSticker';
import { CountdownSticker } from '@/components/CountdownSticker';
import { LinkSticker } from '@/components/LinkSticker';
import {
  answerQuestion as answerQuestionRemote,
  getLinkClicks,
  getQuizResults,
  getSliderResults,
  setCountdownReminder,
  trackLinkClick,
  voteQuiz,
  voteSlider,
  type QuizResults,
  type SliderResults,
} from '@/utils/cloudflareApi';
import { pollEndsLabel } from '@/lib/pollDraft';
import { STORY } from '@/lib/storyTheme';
import { MentionPill } from '@/components/MentionSticker';
import { LocationSticker } from '@/components/story/LocationSticker';
import { storyLocationPath } from '@/lib/storyLocation';
import type { StorySticker } from '@/lib/storyData';
import { useStoryStore } from '@/store/storyStore';
import { useNotificationStore } from '@/store/notificationStore';
import { go } from '@/utils/navigation';

type Props = {
  storyId: string;
  sticker: StorySticker;
  /** True when the signed-in account posted this story. */
  isOwner?: boolean;
  /** When the story leaves the ring: the poll ends at the same moment. */
  endsAt?: string;
  /** The viewer started or stopped typing an answer: pause the story bar. */
  onAnswerFocus?: (focused: boolean) => void;
};

const EMPTY_ANSWERS: string[] = [];

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

export function StoryStickerView({ storyId, sticker, isOwner = false, endsAt, onAnswerFocus }: Props) {
  const pollVote = useStoryStore((state) => state.pollVotes[storyId]);
  const quizChoice = useStoryStore((state) => state.quizChoices[storyId]);
  const sliderValue = useStoryStore((state) => state.sliders[storyId]);
  const vote = useStoryStore((state) => state.vote);
  const answerQuiz = useStoryStore((state) => state.answerQuiz);
  const answerQuestion = useStoryStore((state) => state.answerQuestion);
  const setSlider = useStoryStore((state) => state.setSlider);
  const setReminder = useStoryStore((state) => state.setReminder);
  const reminded = useStoryStore((state) => state.reminders.includes(storyId));
  const storedAnswers = useStoryStore((state) => state.answers[storyId]);
  const answers = storedAnswers ?? EMPTY_ANSWERS;
  const [draft, setDraft] = useState('');
  const [quizResults, setQuizResults] = useState<QuizResults | null>(null);
  const [sliderResults, setSliderResults] = useState<SliderResults | null>(null);
  const [linkClicks, setLinkClicks] = useState<number | null>(null);

  // The Worker holds the counts: read them once for this sticker.
  useEffect(() => {
    let alive = true;
    if (sticker.type === 'quiz') {
      void getQuizResults(storyId).then((result) => {
        if (alive && result) setQuizResults(result);
      });
    }
    if (sticker.type === 'slider') {
      void getSliderResults(storyId).then((result) => {
        if (alive && result) setSliderResults(result);
      });
    }
    if (sticker.type === 'link' && isOwner) {
      void getLinkClicks(storyId).then((rows) => {
        if (alive && rows) setLinkClicks(rows.length);
      });
    }
    return () => {
      alive = false;
    };
  }, [isOwner, storyId, sticker.type]);

  // Music: the clip plays here while the card is on screen.
  const audioSource = sticker.type === 'music' && sticker.audioUrl ? sticker.audioUrl : null;
  const player = useAudioPlayer(audioSource);
  const audioStatus = useAudioPlayerStatus(player);
  const musicDuration = sticker.type === 'music' ? Math.max(1, sticker.duration ?? 15) : 1;
  const musicProgress = Math.min(1, Math.max(0, (audioStatus.currentTime ?? 0) / musicDuration));
  const toggleMusic = () => {
    try {
      if (audioStatus.playing) player.pause();
      else player.play();
    } catch {
      flash('The song is unavailable right now');
    }
  };

  const base = {
    left: `${sticker.x * 100}%` as `${number}%`,
    top: `${sticker.y * 100}%` as `${number}%`,
  };

  if (sticker.type === 'poll') {
    const votes: [number, number] = [sticker.options[0]?.votes ?? 0, sticker.options[1]?.votes ?? 0];
    const answer = pollVote === 'no' ? 'No' : pollVote === 'yes' ? 'Yes' : null;
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <PollSticker
          question={sticker.question}
          option1={sticker.options[0]?.label ?? 'Yes'}
          option2={sticker.options[1]?.label ?? 'No'}
          votes={votes}
          myVote={answer}
          endsLabel={pollEndsLabel(endsAt)}
          onVote={(next) => {
            // One vote per account. A second tap explains why nothing moved.
            if (answer) {
              flash('You already voted');
              return;
            }
            const option = sticker.options.find((item) => item.label === next) ?? sticker.options[next === 'Yes' ? 0 : 1];
            vote(storyId, sticker.id, option?.id ?? (next === 'Yes' ? 'yes' : 'no'));
            flash('Vote sent');
          }}
          onSeeVoters={isOwner ? () => go(`/story/poll/${encodeURIComponent(storyId)}/voters`) : undefined}
        />
      </View>
    );
  }

  if (sticker.type === 'quiz') {
    const correctFromSticker =
      sticker.correctIndex ?? Math.max(0, sticker.options.findIndex((option) => option.id === sticker.answerId));
    const correctIndex = quizResults?.correctIndex ?? correctFromSticker;
    const myVote = quizChoice ? sticker.options.findIndex((option) => option.id === quizChoice) : null;
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <QuizSticker
          question={sticker.question}
          options={sticker.options.map((option) => option.label)}
          correctIndex={correctIndex}
          votes={quizResults?.votes ?? sticker.options.map(() => 0)}
          myVote={myVote}
          onVote={(index) => {
            if (myVote !== null) {
              flash('You already voted');
              return;
            }
            const option = sticker.options[index];
            if (!option) return;
            // The device shows the answer at once; the Worker counts it.
            answerQuiz(storyId, sticker.id, option.id);
            void voteQuiz(storyId, index).then((result) => {
              if (result) setQuizResults(result);
            });
            flash(index === correctIndex ? 'Correct!' : 'Not this time');
          }}
          onSeeResults={isOwner ? () => go(`/story/quiz/${encodeURIComponent(storyId)}/results`) : undefined}
        />
      </View>
    );
  }

  if (sticker.type === 'question') {
    const send = () => {
      const text = draft.trim();
      if (!text) return;
      // The device keeps the answer at once; the Worker stores it too.
      answerQuestion(storyId, sticker.id, text);
      void answerQuestionRemote(storyId, text);
      setDraft('');
      flash('Answer sent');
    };
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <QuestionSticker
          title="Ask me anything"
          question={sticker.question}
          color={sticker.color}
          onPress={
            isOwner
              ? () => go(`/story/question/${encodeURIComponent(storyId)}/responses`)
              : undefined
          }
        />
        {isOwner ? (
          <Text style={styles.small}>
            {answers.length > 0 ? `${answers.length} answer(s)` : 'Tap to see the answers'}
          </Text>
        ) : (
          <View style={styles.answerRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Type your answer…"
              placeholderTextColor="rgba(255,255,255,0.8)"
              style={styles.answerInput}
              accessibilityLabel="Your answer"
              returnKeyType="send"
              onSubmitEditing={send}
              onFocus={() => onAnswerFocus?.(true)}
              onBlur={() => onAnswerFocus?.(false)}
            />
            <Pressable
              onPress={send}
              style={styles.sendButton}
              accessibilityRole="button"
              accessibilityLabel="Send answer"
            >
              <Ionicons name="paper-plane" size={16} color="#FFFFFF" />
            </Pressable>
          </View>
        )}
      </View>
    );
  }

  if (sticker.type === 'slider') {
    const myValue = sliderValue ?? sliderResults?.myValue ?? null;
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <EmojiSliderSticker
          question={sticker.question ?? 'How do you like this'}
          emoji={sticker.emoji}
          myValue={myValue}
          average={sliderResults?.average ?? myValue ?? 0}
          votes={sliderResults?.votes ?? (myValue !== null ? 1 : 0)}
          onVote={(value) => {
            setSlider(storyId, sticker.id, value);
            flash('Slider sent');
            void voteSlider(storyId, value).then((result) => {
              if (result) setSliderResults(result);
            });
          }}
          onSeeVoters={isOwner ? () => go(`/story/slider/${encodeURIComponent(storyId)}/voters`) : undefined}
        />
      </View>
    );
  }

  if (sticker.type === 'mention') {
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <MentionPill mention={sticker} onPress={() => go(`/profile/${sticker.username}`)} />
      </View>
    );
  }

  if (sticker.type === 'location') {
    return <View style={[styles.anchor, base, { transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale: sticker.scale ?? 1 }] }]}>
      <Pressable accessibilityRole="link" accessibilityLabel={`Open location ${sticker.name}`} onPress={() => go(storyLocationPath(sticker))}>
        <LocationSticker name={sticker.name} variant={sticker.style} />
      </Pressable>
    </View>;
  }

  if (sticker.type === 'hashtag') {
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open hashtag ${sticker.tag}`}
          onPress={() => go(`/explore/tags/${sticker.tag}`)}
          style={styles.pill}
        >
          <Text style={styles.pillText}>#{sticker.tag}</Text>
        </Pressable>
      </View>
    );
  }

  if (sticker.type === 'link') {
    const open = () => {
      // Record the tap in D1 first, then open the page.
      void trackLinkClick(storyId);
      Linking.openURL(sticker.url).catch(() => flash('Could not open the link'));
      flash('Opening link');
    };
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <LinkSticker
          text={sticker.label}
          url={sticker.url}
          clicks={linkClicks ?? 0}
          onPress={open}
          onSeeClicks={isOwner ? () => go(`/story/link/${encodeURIComponent(storyId)}/clicks`) : undefined}
        />
        <Text style={styles.small}>Links open in browser</Text>
      </View>
    );
  }

  if (sticker.type === 'music') {
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <MusicSticker
          title={sticker.title}
          artist={sticker.artist}
          cover={sticker.cover}
          lyrics={sticker.lyrics}
          startTime={sticker.startTime}
          duration={sticker.duration}
          progress={musicProgress}
          playing={audioStatus.playing ?? false}
          onTogglePlay={toggleMusic}
          onOpenSong={() => go(`/reels/audio/${encodeURIComponent(sticker.audioId)}`)}
        />
      </View>
    );
  }

  if (sticker.type === 'countdown') {
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <CountdownSticker
          title={sticker.title}
          targetDate={sticker.endsAt}
          color={sticker.color}
          reminded={reminded}
          onSetReminder={() => {
            if (reminded) {
              flash('Reminder is on');
              return;
            }
            setReminder(storyId);
            void setCountdownReminder(storyId, true);
            flash("We'll notify you when the countdown ends");
          }}
        />
        <Text style={styles.small}>{"We'll notify you when the countdown ends"}</Text>
      </View>
    );
  }

  if (sticker.type === 'weather') {
    const wStyle = sticker.style ?? sticker.condition ?? 'sunny';
    const sunny = wStyle === 'sunny';
    const fg = sunny ? '#FFFFFF' : '#111111';
    const label = wStyle === 'rainy' ? 'Rainy' : wStyle === 'cloudy' ? 'Cloudy' : 'Sunny';
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <View
          style={[
            styles.timeCard,
            { backgroundColor: sunny ? '#38BDF8' : '#FFFFFF' },
            sunny ? null : styles.timeMinimal,
          ]}>
          <Ionicons
            name={wStyle === 'rainy' ? 'rainy' : wStyle === 'cloudy' ? 'cloud' : 'sunny'}
            size={30}
            color={sunny ? '#FFFFFF' : wStyle === 'cloudy' ? '#9CA3AF' : '#2196F3'}
          />
          <View>
            <Text style={[styles.timeMain, { color: fg }]}>{sticker.temp}°C</Text>
            <Text style={[styles.timeDate, { color: sunny ? '#FFFFFF' : '#6B7280' }]}>
              {label} {sticker.city}
            </Text>
          </View>
        </View>
      </View>
    );
  }

  if (sticker.type === 'time') {
    const navy = sticker.style !== 'analog_white' && sticker.style !== 'minimal_black';
    return (
      <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
        <View
          style={[
            styles.timeCard,
            { backgroundColor: navy ? '#0F172A' : '#FFFFFF' },
            sticker.style === 'minimal_black' ? styles.timeMinimal : null,
          ]}>
          <Ionicons name="time-outline" size={30} color={navy ? '#FFFFFF' : '#111111'} />
          <View>
            <Text style={[styles.timeMain, { color: navy ? '#FFFFFF' : '#111111' }]}>{sticker.display}</Text>
            <Text style={[styles.timeDate, { color: navy ? '#E5E7EB' : '#6B7280' }]}>{sticker.date}</Text>
          </View>
        </View>
      </View>
    );
  }

  // gif: a real GIPHY loop, or the old emoji tile.
  if (sticker.url) {
    const scale = sticker.scale ?? 1;
    return (
      <View
        style={[
          styles.anchor,
          base,
          { transform: [{ translateX: '-50%' }, { translateY: '-50%' }, { scale }, { rotate: `${sticker.rotation ?? 0}deg` }] },
        ]}>
        <View style={styles.gifImage}>
          <Image
            source={{ uri: sticker.url }}
            style={{ width: 150, height: 150 / (sticker.aspect && sticker.aspect > 0 ? sticker.aspect : 1.2) }}
            contentFit="contain"
            autoplay
            accessibilityLabel={sticker.label || 'GIF sticker'}
          />
          <View style={styles.gifCredit}>
            <Text style={styles.gifCreditText}>GIPHY</Text>
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.anchor, base, { transform: [{ scale: sticker.scale ?? 1 }] }]}>
      <View style={styles.gif}>
        <Text style={styles.gifEmoji}>{sticker.emoji}</Text>
        <Text style={styles.gifLabel}>{sticker.label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: 'absolute',
    alignItems: 'center',
    transform: [{ translateX: '-50%' }, { translateY: '-50%' }],
  },
  gifImage: { borderRadius: 12, overflow: 'hidden' },
  gifCredit: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    backgroundColor: '#000000',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  gifCreditText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800', letterSpacing: 0.3 },
  timeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  timeMinimal: { borderWidth: 1, borderColor: '#9CA3AF' },
  timeMain: { fontSize: 17, fontWeight: '800' },
  timeDate: { fontSize: 10 },
  card: {
    minWidth: 190,
    maxWidth: 270,
    backgroundColor: 'rgba(0,0,0,0.62)',
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  question: {
    color: STORY.text,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  pollOption: {
    minHeight: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    overflow: 'hidden',
    paddingHorizontal: 10,
  },
  picked: {
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  pollFill: {
    ...StyleSheet.absoluteFillObject,
    right: undefined,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  optionText: {
    color: STORY.text,
    fontSize: 14,
  },
  bold: {
    fontWeight: '700',
  },
  small: {
    color: '#D4D4D4',
    fontSize: 12,
    textAlign: 'center',
  },
  tiny: {
    color: '#E5E5E5',
    fontSize: 11,
  },
  quizTag: {
    alignSelf: 'center',
    backgroundColor: STORY.blue,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  quizTagText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  correct: {
    backgroundColor: STORY.green,
    borderColor: STORY.green,
  },
  wrong: {
    backgroundColor: STORY.heart,
    borderColor: STORY.heart,
  },
  questionCard: {
    minWidth: 210,
  },
  answerBox: {
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 14,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  answerHint: {
    color: '#FFFFFF',
    fontSize: 13,
  },
  answerRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 300,
  },
  answerInput: {
    flex: 1,
    minWidth: 180,
    minHeight: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    color: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 15,
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: STORY.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderCard: {
    minWidth: 240,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 20,
    padding: 12,
    alignItems: 'center',
  },
  sliderEmoji: {
    fontSize: 24,
    marginBottom: -6,
  },
  sliderTrack: {
    height: 10,
    alignSelf: 'stretch',
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.35)',
    justifyContent: 'center',
  },
  sliderFill: {
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255,255,255,0.8)',
  },
  sliderThumb: {
    position: 'absolute',
    marginLeft: -14,
    width: 30,
    height: 30,
    marginTop: -10,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderThumbText: {
    fontSize: 16,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 260,
  },
  pillText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  mention: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  swipeHint: {
    color: '#FFFFFF',
    fontSize: 10,
    marginTop: 3,
    opacity: 0.8,
  },
  countdown: {
    alignItems: 'center',
    minWidth: 170,
  },
  countdownTime: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '800',
  },
  reminderPill: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingVertical: 5,
  },
  gif: {
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  gifEmoji: {
    fontSize: 52,
    lineHeight: 60,
  },
  gifLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#1C1C1E',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  modalTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  input: {
    minHeight: 80,
    borderRadius: 10,
    backgroundColor: STORY.input,
    color: '#FFFFFF',
    padding: 12,
    textAlignVertical: 'top',
  },
  modalRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  modalButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  modalPrimary: {
    backgroundColor: STORY.blue,
  },
  modalButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
});
