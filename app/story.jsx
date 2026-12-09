import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { useTheme } from '@/lib/theme';
import { loadHomeFeed, toImageSource } from '@/lib/feed';

// Every slide plays for five seconds, as on Instagram.
const SLIDE_MS = 5000;
const TICK_MS = 100;

const INK = '#000000';
const LINE = '#262626';
const TEXT = '#FFFFFF';
const MUTED = '#C7C7C7';

/**
 * The story viewer: full-bleed photo, five-second slides that can be paused,
 * a context card with the editor's notes, and a sheet with the sources.
 */
const Story = () => {
  const { t } = useLanguage();
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const wantedUser = typeof params.user === 'string' ? params.user : '';

  const [stories, setStories] = useState([]);
  const [index, setIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const noteTimer = useRef(null);

  const showNote = useCallback((message) => {
    setNote(message);
    if (noteTimer.current) clearTimeout(noteTimer.current);
    noteTimer.current = setTimeout(() => setNote(''), 2400);
  }, []);

  useEffect(() => () => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
  }, []);

  useEffect(() => {
    let active = true;
    loadHomeFeed(null, 10).then((page) => {
      if (!active) return;
      const list = page.stories.filter((story) => !story.isMine);
      const start = list.findIndex((story) => story.author.username === wantedUser);
      setStories(list);
      setIndex(start > 0 ? start : 0);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [wantedUser]);

  const current = stories[index];

  // The clock stops while a slide is held or the sheet is open.
  useEffect(() => {
    if (!current || sheetOpen) return undefined;
    const timer = setInterval(() => {
      if (!paused) setElapsed((value) => value + TICK_MS);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [current, paused, sheetOpen]);

  useEffect(() => {
    if (elapsed < SLIDE_MS) return;
    if (index < stories.length - 1) {
      setIndex(index + 1);
      setElapsed(0);
    } else if (stories.length) {
      router.back();
    }
  }, [elapsed, index, stories.length, router]);

  const goTo = useCallback(
    (next) => {
      if (next < 0) {
        setElapsed(0);
        return;
      }
      if (next >= stories.length) {
        router.back();
        return;
      }
      setIndex(next);
      setElapsed(0);
    },
    [stories.length, router]
  );

  const handleShare = useCallback(async () => {
    if (!current) return;
    try {
      await Share.share({
        message: `${current.author.username} on Esogram${current.context ? `: ${current.context.headline}` : ''}`,
      });
    } catch {
      showNote(t.story.shareFailed);
    }
  }, [current, showNote, t.story.shareFailed]);

  const handleReply = useCallback(() => {
    if (!reply.trim()) return;
    setReply('');
    showNote(t.story.replySent);
  }, [reply, showNote, t.story.replySent]);

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={TEXT} />
      </View>
    );
  }

  if (!current) {
    return (
      <SafeAreaView style={styles.centered}>
        <Text style={styles.empty}>{t.story.noStories}</Text>
        <Pressable onPress={() => router.back()} style={styles.emptyButton}>
          <Text style={styles.emptyButtonLabel}>OK</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const media = toImageSource(current.image ?? current.author.avatar);
  const storyContext = current.context;

  return (
    <View style={styles.screen}>
      {media ? (
        <Image source={media} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#141414' }]} />
      )}

      {/* Soft scrims keep the header and the reply bar readable on any photo. */}
      <Scrim top />
      <Scrim />

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']} pointerEvents="box-none">
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          pointerEvents="box-none">
        <View style={styles.progressRow}>
          {stories.map((story, position) => {
            const fill =
              position < index ? 100 : position === index ? Math.min(100, (elapsed / SLIDE_MS) * 100) : 0;
            return (
              <View key={story.id} style={styles.track}>
                <View style={[styles.fill, { width: `${fill}%` }]} />
              </View>
            );
          })}
        </View>

        <View style={styles.header}>
          <Pressable
            style={styles.author}
            onPress={() => router.push(`/profile?user=${encodeURIComponent(current.author.username)}`)}>
            <Avatar source={current.author.avatar} name={current.author.username} size={34} />
            <Text style={styles.username}>{current.author.username}</Text>
            <Text style={styles.time}>{formatAge(current.createdAt)}</Text>
            {storyContext?.location ? (
              <View style={styles.locationPill}>
                <View style={styles.locationDot} />
                <Text style={styles.locationText} numberOfLines={1}>
                  {storyContext.location}
                </Text>
              </View>
            ) : null}
          </Pressable>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => router.back()}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Close story">
              <Text style={styles.close}>✕</Text>
            </Pressable>
            <Pressable
              onPress={() => setSheetOpen(true)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Story and fact context">
              <Icon name="more" size={22} color={TEXT} />
            </Pressable>
          </View>
        </View>

        <View style={styles.zones} pointerEvents="box-none">
          <Pressable
            style={styles.zone}
            onPress={() => goTo(index - 1)}
            onPressIn={() => setPaused(true)}
            onPressOut={() => setPaused(false)}
            accessibilityLabel="Previous slide"
          />
          <Pressable
            style={styles.zone}
            onPress={() => goTo(index + 1)}
            onPressIn={() => setPaused(true)}
            onPressOut={() => setPaused(false)}
            accessibilityLabel="Next slide"
          />
        </View>

                  {paused ? <Text style={styles.paused}>{t.story.paused}</Text> : null}

        <View style={styles.bottom} pointerEvents="box-none">
          {storyContext ? (
            <Pressable style={styles.card} onPress={() => setSheetOpen(true)}>
              <View style={styles.cardTop}>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{storyContext.badge}</Text>
                </View>
                <Text style={styles.cardSource}>{storyContext.publishedAt}</Text>
              </View>
              <Text style={styles.cardHeadline} numberOfLines={2}>
                {storyContext.headline}
              </Text>
              {storyContext.facts[0] ? (
                <Text style={styles.cardFact} numberOfLines={1}>
                  • {storyContext.facts[0]}
                </Text>
              ) : null}
              <Text style={styles.cardLink}>
                {storyContext.source} · {t.story.tapDetails}
              </Text>
            </Pressable>
          ) : null}

          {note ? <Text style={styles.note}>{note}</Text> : null}

          <View style={styles.replyRow}>
            <TextInput
              value={reply}
              onChangeText={setReply}
              onSubmitEditing={handleReply}
              placeholder={t.story.reply}
              placeholderTextColor={MUTED}
              style={styles.replyInput}
              returnKeyType="send"
            />
            <Pressable
              onPress={() => showNote(t.story.reactionSent)}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="React">
              <Icon name="heart" size={26} color={TEXT} />
            </Pressable>
            <Pressable
              onPress={handleShare}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel="Share story">
              <Icon name="share" size={24} color={TEXT} />
            </Pressable>
          </View>
        </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <View style={[styles.sheetBackdrop, { backgroundColor: theme.scrim }]}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.elevated,
                borderColor: theme.border,
                paddingBottom: 20 + insets.bottom,
              },
            ]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>{t.story.context}</Text>

              {storyContext ? (
                <>
                  <View style={styles.sheetBadgeRow}>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{storyContext.badge}</Text>
                    </View>
                    <Text style={styles.cardSource}>{storyContext.publishedAt}</Text>
                  </View>
                  <Text style={[styles.sheetHeadline, { color: theme.text }]}>
                    {storyContext.headline}
                  </Text>
                  <Text style={[styles.sheetSummary, { color: theme.textMuted }]}>
                    {storyContext.summary}
                  </Text>

                  <Text style={[styles.sheetSection, { color: theme.text }]}>
                    {t.story.keyFacts}
                  </Text>
                  {storyContext.facts.map((fact) => (
                    <Text key={fact} style={[styles.sheetBullet, { color: theme.textMuted }]}>
                      • {fact}
                    </Text>
                  ))}

                  <Text style={[styles.sheetSection, { color: theme.text }]}>
                    {t.story.sources}
                  </Text>
                  <Pressable
                    onPress={() => Linking.openURL(storyContext.sourceUrl)}
                    style={styles.sheetLinkButton}>
                    <Text style={[styles.sheetLink, { color: theme.accent }]}>
                      {storyContext.source} · {storyContext.publishedAt}
                    </Text>
                  </Pressable>
                </>
              ) : (
                <Text style={[styles.sheetSummary, { color: theme.textMuted }]}>
                  {t.story.coverage}: —
                </Text>
              )}

              <Text style={[styles.sheetSection, { color: theme.text }]}>
                {t.story.howItWorks}
              </Text>
              <Text style={[styles.sheetBullet, { color: theme.textMuted }]}>• {t.story.howTap}</Text>
              <Text style={[styles.sheetBullet, { color: theme.textMuted }]}>• {t.story.howHold}</Text>
              <Text style={[styles.sheetBullet, { color: theme.textMuted }]}>• {t.story.howTimer}</Text>
              <Text style={[styles.sheetBullet, { color: theme.textMuted }]}>• {t.story.howLink}</Text>
            </ScrollView>

            <Pressable
              style={[styles.sheetClose, { backgroundColor: theme.surface, borderColor: theme.border }]}
              onPress={() => setSheetOpen(false)}>
              <Text style={[styles.sheetCloseLabel, { color: theme.text }]}>OK</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

    </View>
  );
};

/** Four stacked strips make a soft fade without a gradient library. */
function Scrim({ top = false }) {
  const steps = [0.34, 0.24, 0.14, 0.06];
  const ordered = top ? steps : [...steps].reverse();
  return (
    <View
      pointerEvents="none"
      style={top ? styles.scrimTop : styles.scrimBottom}>
      {ordered.map((opacity) => (
        <View
          key={`${top ? 't' : 'b'}-${opacity}`}
          style={[styles.scrimStep, { backgroundColor: `rgba(0,0,0,${opacity})` }]}
        />
      ))}
    </View>
  );
}

/** "45m", "2h", "3d" — short, as on Instagram. */
function formatAge(createdAt) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: INK,
  },
  centered: {
    flex: 1,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  empty: {
    color: MUTED,
    fontSize: 14,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 22,
    paddingVertical: 8,
  },
  emptyButtonLabel: {
    color: TEXT,
    fontWeight: '700',
  },
  scrimTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  scrimBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  scrimStep: {
    height: 34,
  },
  overlay: {
    flex: 1,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    paddingTop: 6,
  },
  track: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: TEXT,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 16,
    paddingTop: 12,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    overflow: 'hidden',
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#222222',
  },
  username: {
    color: TEXT,
    fontWeight: '700',
    fontSize: 14,
    flexShrink: 1,
  },
  time: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: 150,
  },
  locationDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: TEXT,
  },
  locationText: {
    color: TEXT,
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginLeft: 10,
    flexShrink: 0,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    color: TEXT,
    fontSize: 22,
    lineHeight: 24,
  },
  sheetLinkButton: {
    minHeight: 44,
    justifyContent: 'center',
  },
  zones: {
    ...StyleSheet.absoluteFillObject,
    top: 110,
    bottom: 220,
    flexDirection: 'row',
  },
  zone: {
    flex: 1,
  },
  paused: {
    position: 'absolute',
    alignSelf: 'center',
    top: '46%',
    color: TEXT,
    fontSize: 13,
    backgroundColor: 'rgba(0,0,0,0.45)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: 'hidden',
  },
  bottom: {
    marginTop: 'auto',
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  card: {
    backgroundColor: 'rgba(15,15,15,0.72)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    padding: 12,
    marginBottom: 12,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: TEXT,
    fontSize: 11,
    fontWeight: '700',
  },
  cardSource: {
    color: MUTED,
    fontSize: 11,
  },
  cardHeadline: {
    color: TEXT,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
  },
  cardFact: {
    color: MUTED,
    fontSize: 12,
    marginTop: 4,
  },
  cardLink: {
    color: TEXT,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  note: {
    color: TEXT,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 8,
  },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  replyInput: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'rgba(0,0,0,0.28)',
    color: TEXT,
    paddingHorizontal: 16,
    fontSize: 14,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#111111',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 24,
    maxHeight: '78%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#4A4A4A',
    marginBottom: 12,
  },
  sheetTitle: {
    color: TEXT,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 12,
  },
  sheetBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  sheetHeadline: {
    color: TEXT,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  sheetSummary: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  sheetSection: {
    color: TEXT,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 18,
    marginBottom: 6,
  },
  sheetBullet: {
    color: MUTED,
    fontSize: 13,
    lineHeight: 20,
  },
  sheetLink: {
    color: '#4F9CF9',
    fontSize: 13,
    fontWeight: '600',
  },
  sheetClose: {
    marginTop: 18,
    borderRadius: 10,
    backgroundColor: '#262626',
    alignItems: 'center',
    paddingVertical: 12,
  },
  sheetCloseLabel: {
    color: TEXT,
    fontWeight: '700',
  },
});

export default Story;
