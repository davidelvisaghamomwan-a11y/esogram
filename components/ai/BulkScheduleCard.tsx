/**
 * Bulk auto-scheduler card for AI Studio -> Characters.
 *
 * Uses `buildBulkSchedule` to spread a batch of uploaded photos/videos evenly
 * across active AI characters with automatic captions.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { buildBulkSchedule, buildBulkCarouselSchedule, type BulkCharacterTarget, type BulkCarouselGroup } from '@/lib/aiBulkSchedule';
import { enqueueAiPost } from '@/lib/aiUploadQueue';
import { TOUCH_TARGET } from '@/lib/layout';
import { useTheme } from '@/lib/theme';
import { defaultLocalSchedule, localScheduleToIso } from '@/lib/aiSchedule';
import { pickMedia, type PickedMedia } from '@/lib/uploads';
import * as ImagePicker from 'expo-image-picker';
import { toPickedMedia } from '@/lib/uploads';

const INTERVAL_OPTIONS = [
  { hours: 24, label: 'Every 1 day' },
  { hours: 48, label: 'Every 2 days' },
  { hours: 72, label: 'Every 3 days' },
];

export function BulkScheduleCard({
  characters,
  onQueued,
}: {
  characters: BulkCharacterTarget[];
  onQueued?: (count: number) => void;
}) {
  const theme = useTheme();
  const [selectedCharId, setSelectedCharId] = useState<string>(characters[0]?.id ?? '');
  const [items, setItems] = useState<PickedMedia[]>([]);
  const [intervalHours, setIntervalHours] = useState(48);
  const [defaultCaption, setDefaultCaption] = useState('');
  const [startDate, setStartDate] = useState(defaultLocalSchedule().date);
  const [startTime, setStartTime] = useState(defaultLocalSchedule().time);
  const [isCarousel, setIsCarousel] = useState(false);
  const [photosPerCarousel, setPhotosPerCarousel] = useState(10);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const targetChar = characters.find((c) => c.id === selectedCharId) ?? characters[0] ?? null;
  const mediaByUri = useMemo(() => new Map(items.map((m) => [m.uri, m])), [items]);

  const startAt = localScheduleToIso(startDate, startTime);

  const preview = useMemo(() => {
    if (!targetChar || !startAt) return [];
    if (isCarousel) {
      const imageItems = items.filter((m) => m.kind === 'image');
      if (imageItems.length === 0) return [];
      const groups: BulkCarouselGroup[] = [];
      for (let i = 0; i < imageItems.length; i += photosPerCarousel) {
        const group = imageItems.slice(i, i + photosPerCarousel);
        groups.push({
          mediaKeys: group.map((m) => m.uri),
          caption: defaultCaption || undefined,
        });
      }
      return buildBulkCarouselSchedule([targetChar], groups, { startAt: new Date(startAt), intervalHours });
    }
    return buildBulkSchedule(
      [targetChar],
      items.map((m) => ({
        mediaKey: m.uri,
        mediaType: m.kind === 'video' ? 'video' : 'image',
        caption: defaultCaption || undefined,
      })),
      { startAt: new Date(startAt), intervalHours },
    );
  }, [targetChar, items, defaultCaption, intervalHours, isCarousel, photosPerCarousel, startAt]);

  const pickBatch = async () => {
    setNotice('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: true,
        selectionLimit: 20,
        quality: 0.9,
      });
      if (!result.canceled && result.assets.length) {
        const picked = result.assets.map((asset) => toPickedMedia(asset, asset.type === 'video' ? 'video' : 'image'));
        setItems((prev) => [...prev, ...picked].slice(0, 20));
      } else {
        const single = await pickMedia('image');
        if (single) setItems((prev) => [...prev, single].slice(0, 20));
      }
    } catch {
      setNotice('Could not open gallery picker.');
    }
  };

  const queueAll = async () => {
    if (!preview.length || busy) return;
    setBusy(true);
    setNotice('');
    let queued = 0;
    try {
      for (let i = 0; i < preview.length; i++) {
        const plan = preview[i];
        const character = characters.find((c) => c.id === plan.characterId);
        if (!character) continue;

        if (plan.isCarousel && plan.mediaKeys) {
          // Carousel: multiple photos in one scheduled post.
          const photoMedia = plan.mediaKeys
            .map((uri) => mediaByUri.get(uri))
            .filter((m): m is PickedMedia => Boolean(m));
          if (photoMedia.length === 0) continue;
          await enqueueAiPost({
            characterId: character.id,
            characterName: character.name,
            body: plan.body,
            scheduledAt: plan.scheduledAt,
            photos: photoMedia,
            video: null,
          });
        } else {
          // Single media post.
          const media = items[i];
          if (!media) continue;
          await enqueueAiPost({
            characterId: character.id,
            characterName: character.name,
            body: plan.body,
            scheduledAt: plan.scheduledAt,
            photos: media.kind === 'video' ? [] : [media],
            video: media.kind === 'video' ? media : null,
          });
        }
        queued += 1;
      }
      setItems([]);
      setDefaultCaption('');
      setNotice(`Scheduled ${queued} post${queued === 1 ? '' : 's'} across ${characters.length} character${characters.length === 1 ? '' : 's'}.`);
      onQueued?.(queued);
    } catch {
      setNotice(queued > 0 ? `Scheduled ${queued} before an error occurred.` : 'Could not schedule batch.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.header}>
        <Ionicons name="calendar-outline" size={20} color={theme.accent} />
        <Text style={[styles.title, { color: theme.text }]}>Bulk auto-schedule</Text>
      </View>
      <Text style={[styles.sub, { color: theme.textMuted }]}>
        Pick one character and upload up to 20 of their photos or videos. They will be auto-spaced automatically.
        {isCarousel ? ' In carousel mode, photos are grouped into multi-photo posts (up to 10 photos each); videos are skipped.' : ''}
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.intervals}>
        {characters.map((c) => {
          const active = c.id === targetChar?.id;
          return (
            <Pressable
              key={c.id}
              accessibilityRole="button"
              onPress={() => setSelectedCharId(c.id)}
              style={[
                styles.chip,
                { borderColor: active ? theme.accent : theme.border, backgroundColor: active ? theme.accent : 'transparent' },
              ]}>
              <Text style={[styles.chipText, { color: active ? theme.onAccent : theme.text }]}>{c.name}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.intervals}>
        {INTERVAL_OPTIONS.map((opt) => {
          const active = intervalHours === opt.hours;
          return (
            <Pressable
              key={opt.hours}
              accessibilityRole="button"
              onPress={() => setIntervalHours(opt.hours)}
              style={[
                styles.chip,
                { borderColor: active ? theme.accent : theme.border, backgroundColor: active ? theme.accent : 'transparent' },
              ]}>
              <Text style={[styles.chipText, { color: active ? theme.onAccent : theme.text }]}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ checked: isCarousel }}
        accessibilityLabel={isCarousel ? 'Carousel mode off' : 'Carousel mode on'}
        onPress={() => setIsCarousel((value) => !value)}
        style={[
          styles.chip,
          {
            borderColor: isCarousel ? theme.accent : theme.border,
            backgroundColor: isCarousel ? theme.accent : 'transparent',
          },
        ]}>
        <Ionicons name={isCarousel ? 'checkmark-circle' : 'square-outline'} size={18} color={isCarousel ? theme.onAccent : theme.textMuted} />
        <Text style={[styles.chipText, { color: isCarousel ? theme.onAccent : theme.text }]}>Carousel posts</Text>
      </Pressable>

      {isCarousel ? (
        <View style={styles.intervals}>
          {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((count) => {
            const active = photosPerCarousel === count;
            return (
              <Pressable
                key={count}
                accessibilityRole="button"
                onPress={() => setPhotosPerCarousel(count)}
                style={[
                  styles.chip,
                  { borderColor: active ? theme.accent : theme.border, backgroundColor: active ? theme.accent : 'transparent' },
                ]}>
                <Text style={[styles.chipText, { color: active ? theme.onAccent : theme.text }]}>{count} photos</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Text style={[styles.sub, { color: theme.textMuted }]}>Start date and time (local):</Text>
      <View style={styles.inputs}>
        <TextInput
          value={startDate}
          onChangeText={setStartDate}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background, flex: 1 }]}
        />
        <TextInput
          value={startTime}
          onChangeText={setStartTime}
          placeholder="HH:MM"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background, width: 90 }]}
        />
      </View>
      {startAt ? (
        <Text style={[styles.notice, { color: theme.textMuted }]}>
          First post: {new Date(startAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </Text>
      ) : (
        <Text style={[styles.notice, { color: theme.danger }]}>Enter a valid future date and time.</Text>
      )}

      <TextInput
        value={defaultCaption}
        onChangeText={setDefaultCaption}
        placeholder="Optional shared caption (leave blank for auto)"
        placeholderTextColor={theme.textMuted}
        style={[styles.input, { color: theme.text, borderColor: theme.border, backgroundColor: theme.background }]}
      />

      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => void pickBatch()}
          disabled={busy || items.length >= 20}
          style={[styles.btn, { borderColor: theme.border, borderWidth: 1 }]}>
          <Ionicons name="images-outline" size={18} color={theme.text} />
          <Text style={[styles.btnText, { color: theme.text }]}>
            {items.length ? `Add more (${items.length}/20)` : 'Pick media'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => void queueAll()}
          disabled={busy || !preview.length}
          style={[styles.btn, { backgroundColor: theme.accent, opacity: busy || !preview.length ? 0.5 : 1 }]}>
          <Text style={[styles.btnText, { color: theme.onAccent }]}>
            {busy ? 'Scheduling…' : `Schedule ${preview.length || ''}`.trim()}
          </Text>
        </Pressable>
      </View>

      {notice ? <Text style={[styles.notice, { color: theme.textMuted }]}>{notice}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 10, marginVertical: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '700' },
  sub: { fontSize: 12.5, lineHeight: 18 },
  intervals: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, justifyContent: 'center' },
  chipText: { fontSize: 12, fontWeight: '600' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 13 },
  inputs: { flexDirection: 'row', gap: 8, marginTop: 6 },
  actions: { flexDirection: 'row', gap: 8 },
  btn: { flex: 1, minHeight: TOUCH_TARGET, borderRadius: 10, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 13, fontWeight: '700' },
  notice: { fontSize: 12 },
});
