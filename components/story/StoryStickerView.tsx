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
import { useMemo, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { STORY } from '@/lib/storyTheme';
import { LocationSticker } from '@/components/story/LocationSticker';
import { storyLocationPath } from '@/lib/storyLocation';
import type { StorySticker } from '@/lib/storyData';
import { useStoryStore } from '@/store/storyStore';
import { useNotificationStore } from '@/store/notificationStore';
import { go } from '@/utils/navigation';

type Props = {
  storyId: string;
  sticker: StorySticker;
};

const EMPTY_ANSWERS: string[] = [];

function flash(text: string) {
  useNotificationStore.getState().flash(text);
}

export function StoryStickerView({ storyId, sticker }: Props) {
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
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState('');
  const [trackWidth, setTrackWidth] = useState(220);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);

  const slider = useMemo(
    () => {
      if (sticker.type !== 'slider') return null;
      const commit = (value: number) => {
        dragRef.current = null;
        setDragValue(null);
        setSlider(storyId, sticker.id, Math.round(value));
        flash('Slider sent');
      };
      const responder = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const next = Math.max(0, Math.min(100, (event.nativeEvent.locationX / trackWidth) * 100));
          dragRef.current = next;
          setDragValue(next);
        },
        onPanResponderMove: (event) => {
          const next = Math.max(
            0,
            Math.min(100, (event.nativeEvent.locationX / trackWidth) * 100)
          );
          dragRef.current = next;
          setDragValue(next);
        },
        onPanResponderRelease: () => {
          commit(dragRef.current ?? sticker.value);
        },
      });
      return { responder };
    },
    [setSlider, storyId, sticker, trackWidth]
  );

  const base = {
    left: `${sticker.x * 100}%` as `${number}%`,
    top: `${sticker.y * 100}%` as `${number}%`,
  };

  if (sticker.type === 'poll') {
    const total = sticker.options.reduce((sum, option) => sum + option.votes, 0);
    return (
      <View style={[styles.anchor, base]}>
        <View style={styles.card}>
          <Text style={styles.question}>{sticker.question}</Text>
          {sticker.options.map((option) => {
            const pct = total ? Math.round((option.votes / total) * 100) : 0;
            const picked = pollVote === option.id;
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={`Vote ${option.label}`}
                onPress={() => {
                  if (pollVote) return;
                  vote(storyId, sticker.id, option.id);
                  flash('Vote sent');
                }}
                style={[styles.pollOption, picked && styles.picked]}
              >
                {pollVote ? (
                  <View style={[styles.pollFill, { width: `${pct}%` as `${number}%` }]} />
                ) : null}
                <Text style={[styles.optionText, picked && styles.bold]}>
                  {option.label}
                  {pollVote ? `  ${pct}%` : ''}
                </Text>
                {picked ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
              </Pressable>
            );
          })}
          <Text style={styles.small}>{total} votes</Text>
        </View>
      </View>
    );
  }

  if (sticker.type === 'quiz') {
    const right = sticker.answerId;
    return (
      <View style={[styles.anchor, base]}>
        <View style={styles.card}>
          <View style={styles.quizTag}>
            <Text style={styles.quizTagText}>QUIZ</Text>
          </View>
          <Text style={styles.question}>{sticker.question}</Text>
          {sticker.options.map((option) => {
            const picked = quizChoice === option.id;
            const correct = option.id === right;
            const show = Boolean(quizChoice);
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={`Answer ${option.label}`}
                onPress={() => {
                  if (quizChoice) return;
                  answerQuiz(storyId, sticker.id, option.id);
                  flash(option.id === right ? 'Correct!' : 'Not this time');
                }}
                style={[
                  styles.pollOption,
                  show && correct && styles.correct,
                  show && picked && !correct && styles.wrong,
                ]}
              >
                <Text style={[styles.optionText, show && (correct || picked) && styles.bold]}>
                  {option.label}
                </Text>
                {show && correct ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
                {show && picked && !correct ? <Ionicons name="close" size={14} color="#FFFFFF" /> : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  }

  if (sticker.type === 'question') {
    return (
      <View style={[styles.anchor, base]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Answer the question sticker"
          onPress={() => setAsking(true)}
          style={[styles.card, styles.questionCard]}
        >
          <Text style={styles.question}>{sticker.question}</Text>
          <View style={styles.answerBox}>
            <Text style={styles.answerHint}>Type something…</Text>
            <Ionicons name="paper-plane" size={16} color="#FFFFFF" />
          </View>
          {answers.length > 0 ? <Text style={styles.small}>{answers.length} answer(s) sent</Text> : null}
        </Pressable>

        <Modal visible={asking} transparent animationType="fade" onRequestClose={() => setAsking(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{sticker.question}</Text>
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Your answer"
                placeholderTextColor="#8E8E8E"
                style={styles.input}
                autoFocus
                multiline
              />
              <View style={styles.modalRow}>
                <Pressable onPress={() => setAsking(false)} style={styles.modalButton}>
                  <Text style={styles.modalButtonText}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    answerQuestion(storyId, sticker.id, draft);
                    setDraft('');
                    setAsking(false);
                    flash('Answer sent');
                  }}
                  style={[styles.modalButton, styles.modalPrimary]}
                >
                  <Text style={[styles.modalButtonText, styles.bold]}>Send</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  if (sticker.type === 'slider') {
    const value = Math.round(dragValue ?? sliderValue ?? sticker.value);
    return (
      <View style={[styles.anchor, base]}>
        <View style={styles.sliderCard}>
          <Text style={styles.sliderEmoji}>{sticker.emoji}</Text>
          <View
            style={styles.sliderTrack}
            onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
            {...(slider?.responder.panHandlers ?? {})}
          >
            <View style={[styles.sliderFill, { width: `${value}%` as `${number}%` }]} />
            <View style={[styles.sliderThumb, { left: `${value}%` as `${number}%` }]}>
              <Text style={styles.sliderThumbText}>{sticker.emoji}</Text>
            </View>
          </View>
        </View>
      </View>
    );
  }

  if (sticker.type === 'mention') {
    return (
      <View style={[styles.anchor, base]}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open @${sticker.username}`}
          onPress={() => go(`/profile/${sticker.username}`)}
          style={styles.pill}
        >
          <Text style={styles.mention}>@{sticker.username}</Text>
        </Pressable>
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
      <View style={[styles.anchor, base]}>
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
    return (
      <View style={[styles.anchor, base]}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open link ${sticker.label}`}
          onPress={() => Linking.openURL(sticker.url).catch(() => flash('Could not open the link'))}
          style={styles.pill}
        >
          <Ionicons name="link" size={14} color="#FFFFFF" />
          <Text style={styles.pillText}>{sticker.label}</Text>
          <Ionicons name="chevron-up" size={14} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.swipeHint}>Swipe up</Text>
      </View>
    );
  }

  if (sticker.type === 'music') {
    return (
      <View style={[styles.anchor, base]}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open audio ${sticker.title}`}
          onPress={() => go(`/reels/audio/${sticker.audioId}`)}
          style={styles.pill}
        >
          <Ionicons name="musical-notes" size={14} color="#FFFFFF" />
          <View>
            <Text style={styles.pillText}>{sticker.title}</Text>
            <Text style={styles.tiny}>{sticker.artist}</Text>
          </View>
        </Pressable>
      </View>
    );
  }

  if (sticker.type === 'countdown') {
    const remaining = Math.max(0, new Date(sticker.endsAt).getTime() - Date.now());
    const hours = Math.floor(remaining / 3_600_000);
    const minutes = Math.floor((remaining % 3_600_000) / 60_000);
    return (
      <View style={[styles.anchor, base]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Set a reminder for ${sticker.title}`}
          onPress={() => {
            setReminder(storyId);
            flash('Reminder set');
          }}
          style={[styles.card, styles.countdown]}
        >
          <Text style={styles.small}>{sticker.title}</Text>
          <Text style={styles.countdownTime}>
            {hours}h {minutes}m
          </Text>
          <View style={[styles.pill, styles.reminderPill]}>
            <Ionicons name={reminded ? 'notifications' : 'notifications-outline'} size={12} color="#FFFFFF" />
            <Text style={styles.tiny}>{reminded ? 'Reminder set' : 'Set reminder'}</Text>
          </View>
        </Pressable>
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
    <View style={[styles.anchor, base]}>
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
