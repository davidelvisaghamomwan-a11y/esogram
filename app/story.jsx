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
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { TOUCH_TARGET, useLayout } from '@/lib/layout';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { loadHomeFeed, toImageSource } from '@/lib/feed';

// Every slide plays for five seconds, as on Instagram.
const SLIDE_MS = 5000;
const TICK_MS = 100;

/**
 * The story viewer: full-bleed photo, five-second slides that can be paused,
 * a context card with the editor's notes, and a sheet with the sources.
 *
 * The layout is a column: progress, header, tap zones that take the rest of the
 * height, then the panel. No fixed offsets, so the same screen works on a small
 * phone and on a large one. The panel sits inside the bottom safe area.
 */
const Story = () => {
  const { t } = useLanguage();
  const router = useRouter();
  const theme = useTheme();
  const { width, height, gutter, safeBottom } = useLayout();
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

  // Chrome on the photo follows the screen size, never a fixed pixel value.
  const avatarSize = Math.round(Math.min(42, Math.max(30, width * 0.09)));
  const scrimStep = Math.round(Math.min(46, Math.max(22, height * 0.055)));
  const iconSize = width < 360 ? 24 : 26;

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
      <View style={[styles.centered, { backgroundColor: theme.mediaBackground }]}>
        <ActivityIndicator color={theme.overlayText} />
      </View>
    );
  }

  if (!current) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: theme.mediaBackground }]}>
        <Text style={[styles.empty, { color: theme.overlayMuted }]}>{t.story.noStories}</Text>
        <Pressable
          onPress={() => router.back()}
          style={[styles.emptyButton, { borderColor: theme.overlayBorder }]}>
          <Text style={[styles.emptyButtonLabel, { color: theme.overlayText }]}>OK</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const media = toImageSource(current.image ?? current.author.avatar);
  const storyContext = current.context;

  return (
    <View style={[styles.screen, { backgroundColor: theme.mediaBackground }]}>
      {media ? (
        <Image source={media} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.mediaBackground }]} />
      )}

      {/* Soft scrims keep the header and the panel readable on any photo. */}
      <Scrim top color={theme.mediaBackground} step={scrimStep} />
      <Scrim color={theme.mediaBackground} step={scrimStep} />

      <SafeAreaView style={styles.overlay} edges={['top']} pointerEvents="box-none">
        <KeyboardAvoidingView
          style={styles.overlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          pointerEvents="box-none">
          <View style={[styles.progressRow, { paddingHorizontal: Math.max(gutter - 6, 8) }]}>
            {stories.map((story, position) => {
              const fill =
                position < index
                  ? 100
                  : position === index
                    ? Math.min(100, (elapsed / SLIDE_MS) * 100)
                    : 0;
              return (
                <View
                  key={story.id}
                  style={[styles.track, { backgroundColor: theme.overlayFill }]}>
                  <View style={[styles.fill, { width: `${fill}%`, backgroundColor: theme.overlayText }]} />
                </View>
              );
            })}
          </View>

          <View style={[styles.header, { paddingLeft: gutter, paddingRight: Math.max(gutter - 8, 4) }]}>
            <Pressable
              style={styles.author}
              onPress={() =>
                router.push(`/profile?user=${encodeURIComponent(current.author.username)}`)
              }>
              <Avatar
                source={current.author.avatar}
                name={current.author.username}
                size={avatarSize}
              />
              <Text style={[styles.username, { color: theme.overlayText }]} numberOfLines={1}>
                {current.author.username}
              </Text>
              <Text style={[styles.time, { color: theme.overlayMuted }]}>
                {formatAge(current.createdAt)}
              </Text>
              {storyContext?.location ? (
                <View style={[styles.locationPill, { backgroundColor: theme.overlayScrim }]}>
                  <View style={[styles.locationDot, { backgroundColor: theme.overlayText }]} />
                  <Text
                    style={[styles.locationText, { color: theme.overlayText }]}
                    numberOfLines={1}>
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
                <Text style={[styles.close, { color: theme.overlayText }]}>✕</Text>
              </Pressable>
              <Pressable
                onPress={() => setSheetOpen(true)}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="Story and fact context">
                <Icon name="more" size={22} color={theme.overlayText} />
              </Pressable>
            </View>
          </View>

          {/* The two tap zones take all the height between the header and the
              panel, so there are no fixed top or bottom offsets. */}
          <View style={styles.zones} pointerEvents="box-none">
            <Pressable
              style={styles.zone}
              onPress={() => goTo(index - 1)}
              onPressIn={() => setPaused(true)}
              onPressOut={() => setPaused(false)}
              accessibilityRole="button"
              accessibilityLabel="Previous slide"
            />
            <Pressable
              style={styles.zone}
              onPress={() => goTo(index + 1)}
              onPressIn={() => setPaused(true)}
              onPressOut={() => setPaused(false)}
              accessibilityRole="button"
              accessibilityLabel="Next slide"
            />
            {paused ? (
              <View style={styles.pausedWrap} pointerEvents="none">
                <Text
                  style={[
                    styles.paused,
                    { color: theme.overlayText, backgroundColor: theme.overlayScrim },
                  ]}>
                  {t.story.paused}
                </Text>
              </View>
            ) : null}
          </View>

          <View
            style={[
              styles.bottom,
              {
                paddingHorizontal: gutter,
                paddingBottom: Math.max(safeBottom, 10),
              },
            ]}
            pointerEvents="box-none">
            {storyContext ? (
              <Pressable
                style={[
                  styles.card,
                  { backgroundColor: theme.overlaySurface, borderColor: theme.overlayBorder },
                ]}
                onPress={() => setSheetOpen(true)}
                accessibilityRole="button">
                <View style={styles.cardTop}>
                  <View style={[styles.badge, { backgroundColor: theme.overlayFill }]}>
                    <Text style={[styles.badgeText, { color: theme.overlayText }]}>
                      {storyContext.badge}
                    </Text>
                  </View>
                  <Text style={[styles.cardSource, { color: theme.overlayMuted }]}>
                    {storyContext.publishedAt}
                  </Text>
                </View>
                <Text
                  style={[styles.cardHeadline, { color: theme.overlayText }]}
                  numberOfLines={2}>
                  {storyContext.headline}
                </Text>
                {storyContext.facts[0] ? (
                  <Text
                    style={[styles.cardFact, { color: theme.overlayMuted }]}
                    numberOfLines={1}>
                    • {storyContext.facts[0]}
                  </Text>
                ) : null}
                <Text style={[styles.cardLink, { color: theme.overlayText }]} numberOfLines={1}>
                  {storyContext.source} · {t.story.tapDetails}
                </Text>
              </Pressable>
            ) : null}

            {note ? (
              <Text style={[styles.note, { color: theme.overlayText }]}>{note}</Text>
            ) : null}

            <View style={styles.replyRow}>
              <TextInput
                value={reply}
                onChangeText={setReply}
                onSubmitEditing={handleReply}
                placeholder={t.story.reply}
                placeholderTextColor={theme.overlayMuted}
                style={[
                  styles.replyInput,
                  {
                    color: theme.overlayText,
                    borderColor: theme.overlayBorder,
                    backgroundColor: theme.overlayScrim,
                  },
                ]}
                returnKeyType="send"
              />
              <Pressable
                onPress={() => showNote(t.story.reactionSent)}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="React">
                <Icon name="heart" size={iconSize} color={theme.overlayText} />
              </Pressable>
              <Pressable
                onPress={handleShare}
                style={styles.iconButton}
                accessibilityRole="button"
                accessibilityLabel="Share story">
                <Icon name="share" size={iconSize - 2} color={theme.overlayText} />
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Modal
        visible={sheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setSheetOpen(false)}>
        <View style={[styles.sheetBackdrop, { backgroundColor: theme.scrim }]}>
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: theme.elevated,
                borderColor: theme.border,
                paddingHorizontal: Math.max(gutter, 16),
                // The sheet stays above the home indicator.
                paddingBottom: 20 + safeBottom,
              },
            ]}>
            <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>{t.story.context}</Text>

              {storyContext ? (
                <>
                  <View style={styles.sheetBadgeRow}>
                    <View style={[styles.badge, { backgroundColor: theme.surface }]}>
                      <Text style={[styles.badgeText, { color: theme.text }]}>
                        {storyContext.badge}
                      </Text>
                    </View>
                    <Text style={[styles.cardSource, { color: theme.textMuted }]}>
                      {storyContext.publishedAt}
                    </Text>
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
                    style={styles.sheetLinkButton}
                    accessibilityRole="link">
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
              onPress={() => setSheetOpen(false)}
              accessibilityRole="button">
              <Text style={[styles.sheetCloseLabel, { color: theme.text }]}>OK</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

/** Four stacked strips make a soft fade without a gradient library. */
function Scrim({ top = false, color, step }) {
  const steps = [0.34, 0.24, 0.14, 0.06];
  const ordered = top ? steps : [...steps].reverse();
  return (
    <View pointerEvents="none" style={top ? styles.scrimTop : styles.scrimBottom}>
      {ordered.map((opacity) => (
        <View
          key={`${top ? 't' : 'b'}-${opacity}`}
          style={{ height: step, backgroundColor: color, opacity }}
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
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  empty: {
    fontSize: 14,
    textAlign: 'center',
  },
  emptyButton: {
    marginTop: 16,
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 24,
  },
  emptyButtonLabel: {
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
  overlay: {
    flex: 1,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 4,
    paddingTop: 6,
  },
  track: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 8,
  },
  author: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: TOUCH_TARGET,
    overflow: 'hidden',
  },
  username: {
    fontWeight: '700',
    fontSize: 14,
    flexShrink: 1,
  },
  time: {
    fontSize: 13,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    // A share of the width instead of a fixed 150 points.
    maxWidth: '50%',
  },
  locationDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  locationText: {
    fontSize: 11,
    flexShrink: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginLeft: 4,
    flexShrink: 0,
  },
  iconButton: {
    width: TOUCH_TARGET,
    height: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  close: {
    fontSize: 22,
    lineHeight: 24,
  },
  zones: {
    flex: 1,
    flexDirection: 'row',
  },
  zone: {
    flex: 1,
  },
  pausedWrap: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paused: {
    fontSize: 13,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    overflow: 'hidden',
  },
  bottom: {
    paddingTop: 8,
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 8,
  },
  badge: {
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardSource: {
    fontSize: 11,
    flexShrink: 1,
  },
  cardHeadline: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
  },
  cardFact: {
    fontSize: 12,
    marginTop: 4,
  },
  cardLink: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  note: {
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 8,
  },
  replyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  replyInput: {
    flex: 1,
    minHeight: TOUCH_TARGET,
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    fontSize: 14,
  },
  sheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    maxHeight: '80%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 12,
  },
  sheetTitle: {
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
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  sheetSummary: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  sheetSection: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 18,
    marginBottom: 6,
  },
  sheetBullet: {
    fontSize: 13,
    lineHeight: 20,
  },
  sheetLink: {
    fontSize: 13,
    fontWeight: '600',
  },
  sheetLinkButton: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
  },
  sheetClose: {
    marginTop: 18,
    minHeight: TOUCH_TARGET,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetCloseLabel: {
    fontWeight: '700',
  },
});

export default Story;
