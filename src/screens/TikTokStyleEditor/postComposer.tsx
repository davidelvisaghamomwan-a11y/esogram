import { Ionicons } from '@expo/vector-icons';
import * as DeviceLocation from 'expo-location';
import { useEffect, useState, type ComponentProps, type RefObject } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { searchDiscovery, type PostAudience } from '@/lib/api';
import { nearbyLocations, searchLocations } from '@/lib/locationApi';
import { CAPTION_LIMIT, captionIssue, characterCount, limitTextEdit } from '@/lib/textLimits';
import type { Location } from '@/lib/mockLocations';
import type { PostPrivacySettings } from '@/lib/postPrivacy';
import { EDITOR_PINK } from './editorChrome';
import { EditorSlidePreview, EditorWhiteSheet } from './editorSheets';

type Icon = ComponentProps<typeof Ionicons>['name'];
type Choice = { value: PostAudience; label: string };
type Mode = 'audience' | 'location' | 'hashtag' | 'mention';


export function EditorPostComposer({ backHandler, caption, onCaption, choices, audience, onAudience, privacy, onPrivacy, location, onLocation,
  cover, editableCover, onCover, video, canAdd, onAdd, onBack, onPreview, onDraft, onPost, progress, error }: {
  backHandler: RefObject<(() => boolean) | null>;
  caption: string; onCaption: (value: string) => void;
  choices: Choice[]; audience: PostAudience; onAudience: (value: PostAudience) => void;
  privacy?: PostPrivacySettings; onPrivacy?: (patch: Partial<PostPrivacySettings>) => void;
  location: Location | null; onLocation: (value: Location | null) => void;
  cover?: string; editableCover: boolean; onCover: () => void; video: boolean; canAdd: boolean; onAdd: () => void;
  onBack: () => void; onPreview: () => void; onDraft: () => void; onPost: () => void;
  progress: { value: number; label: string } | null; error: string | null;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode | null>(null);
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Location[]>([]);
  const [nearby, setNearby] = useState<Location[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [locationBusy, setLocationBusy] = useState(false);
  const [searchState, setSearchState] = useState<'loading' | 'ready' | 'failed'>('ready');
  const [nearbyMessage, setNearbyMessage] = useState('');
  const busy = Boolean(progress);
  const invalidCaption = captionIssue(caption);
  const [insertionError, setInsertionError] = useState<string | null>(null);
  useEffect(() => {
    backHandler.current = () => {
      if (!mode) return false;
      setMode(null);
      return true;
    };
    return () => { backHandler.current = null; };
  }, [backHandler, mode]);
  const show = (next: Mode) => {
    setQuery('');
    setFound([]);
    setPlaces([]);
    setSearchState('ready');
    setMode(next);
  };

  useEffect(() => {
    const active = query.trim();
    if (!mode || mode === 'audience' || (mode !== 'location' && !active)) return;
    let cancelled = false;
    setSearchState('loading');
    const timer = setTimeout(() => {
      if (mode === 'location') {
        void searchLocations(active).then((result) => {
          if (cancelled) return;
          setPlaces(result.ok ? result.data : []);
          setSearchState(result.ok ? 'ready' : 'failed');
        });
      } else {
        void searchDiscovery(active).then((results) => {
          if (cancelled) return;
          setFound(mode === 'hashtag' ? results.hashtags.map(({ name }) => name) : results.users.map(({ username }) => username));
          setSearchState('ready');
        }).catch(() => { if (!cancelled) setSearchState('failed'); });
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [mode, query]);

  const loadNearby = async () => {
    if (locationBusy) return;
    setLocationBusy(true);
    setNearbyMessage('');
    try {
      const permission = await DeviceLocation.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setNearbyMessage('Location access is off. You can still search by place or city.');
        return;
      }
      const { coords } = await DeviceLocation.getCurrentPositionAsync({ accuracy: DeviceLocation.Accuracy.Low });
      const response = await nearbyLocations(coords.latitude, coords.longitude);
      if (response.ok) {
        setNearby(response.data);
        if (!response.data.length) setNearbyMessage('No nearby places found. Try searching by name.');
      } else setNearbyMessage('Nearby places could not load. Search by name.');
    } catch {
      setNearbyMessage('Nearby places could not load. Search by name.');
    } finally {
      setLocationBusy(false);
    }
  };

  const selectPlace = (value: Location | null) => { onLocation(value); setMode(null); };
  const append = (value: string) => {
    const next = caption.trimEnd() + (caption.trim() ? ' ' : '') + value + ' ';
    const issue = characterCount(next) > CAPTION_LIMIT ? 'Use up to 2,000 characters' : null;
    if (issue) {
      setInsertionError(issue);
      setMode(null);
      return;
    }
    setInsertionError(null);
    onCaption(next);
    setMode(null);
  };
  const locationRows = !query.trim() && nearby.length ? nearby : places;

  return (
    <View style={[styles.page, { paddingTop: top, paddingBottom: bottom }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to editing" disabled={busy}
          onPress={onBack} style={styles.icon}>
          <Ionicons name="chevron-back" size={26} color="#141414" />
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={onPreview} style={styles.textButton}>
          <Text style={styles.title}>Preview</Text>
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <View style={styles.mediaRow}>
          <Pressable accessibilityRole={editableCover ? 'button' : undefined} accessibilityLabel={editableCover ? 'Choose cover' : 'Cover'}
            style={styles.cover} disabled={!editableCover || busy} onPress={onCover}>
            <EditorSlidePreview uri={cover} video={video} />
            <Text style={styles.coverLabel}>Cover</Text>
          </Pressable>
          {canAdd ? <Pressable accessibilityRole="button" accessibilityLabel="Add media" style={styles.add}
            disabled={busy} onPress={onAdd}><Ionicons name="add" size={34} color="#141414" /></Pressable> : null}
        </View>
        <TextInput accessibilityLabel="Post description" value={caption} onChangeText={(value) => {
            setInsertionError(null);
            onCaption(limitTextEdit(caption, value, CAPTION_LIMIT));
          }}
          placeholder="Write a description…" placeholderTextColor="#636363"
          multiline style={styles.description} editable={!busy} />
        <View style={styles.tools}>
          <Pressable accessibilityRole="button" accessibilityLabel="Find hashtags" disabled={busy} style={styles.smallTool}
            onPress={() => show('hashtag')}><Text style={styles.symbol}>#</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Mention someone" disabled={busy} style={styles.smallTool}
            onPress={() => show('mention')}><Text style={styles.symbol}>@</Text></Pressable>
        </View>
        <View style={styles.locationRow}>
          <View style={styles.grow}>
            <ComposerRow icon="location-outline" label={location?.name ?? 'Add location'} disabled={busy} onPress={() => show('location')} />
          </View>
          {location ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Remove location" disabled={busy}
              onPress={() => selectPlace(null)} style={styles.locationClear}>
              <Ionicons name="close-circle" size={22} color="#6b6b6b" />
            </Pressable>
          ) : null}
        </View>
        {nearby.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.tools}>
            {nearby.slice(0, 6).map((place) => (
              <Pressable key={place.id} accessibilityRole="button" disabled={busy} style={styles.chip} onPress={() => selectPlace(place)}>
                <Text style={styles.label}>{place.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <ComposerRow icon="globe-outline" label={`${choices.find(({ value }) => value === audience)?.label ?? 'Choose who'} can view this post`}
          disabled={busy} onPress={() => show('audience')} />
        {audience === 'SUBSCRIBERS' && privacy && onPrivacy ? (
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>Preview for non-subscribers</Text>
            <Text style={styles.hint}>Choose how much of this post people who are not subscribed can preview.</Text>
            <View style={styles.previewChips}>
              {[{ label: 'Full', value: 0 }, { label: '5s', value: 5 }, { label: '10s', value: 10 }, { label: '15s', value: 15 }, { label: '30s', value: 30 }].map((option) => {
                const selected = privacy.subscriberPreviewSeconds === option.value;
                return (
                  <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected }}
                    disabled={busy} style={[styles.previewChip, selected && styles.previewChipOn]}
                    onPress={() => onPrivacy({ subscriberPreviewSeconds: option.value })}>
                    <Text style={[styles.label, selected && styles.previewChipLabelOn]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
        {privacy && onPrivacy ? (
          <View style={styles.previewCard}>
            <Text style={styles.previewTitle}>Video privacy</Text>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: privacy.allowComments }} disabled={busy}
              style={styles.previewRow} onPress={() => onPrivacy({ allowComments: !privacy.allowComments })}>
              <Text style={[styles.label, styles.grow]}>Allow comments</Text>
              <Text style={styles.previewState}>{privacy.allowComments ? 'On' : 'Off'}</Text>
            </Pressable>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: privacy.allowReuse }} disabled={busy}
              style={styles.previewRow} onPress={() => onPrivacy({ allowReuse: !privacy.allowReuse })}>
              <Text style={[styles.label, styles.grow]}>Allow reuse of content</Text>
              <Text style={styles.previewState}>{privacy.allowReuse ? 'On' : 'Off'}</Text>
            </Pressable>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: privacy.aiGenerated }} disabled={busy}
              style={styles.previewRow} onPress={() => onPrivacy({ aiGenerated: !privacy.aiGenerated })}>
              <Text style={[styles.label, styles.grow]}>AI-generated content</Text>
              <Text style={styles.previewState}>{privacy.aiGenerated ? 'On' : 'Off'}</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
      {invalidCaption || insertionError || error ? <Text accessibilityRole="alert" style={styles.error}>{invalidCaption || insertionError || error}</Text> : null}
      {progress ? <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.value) }}
        style={styles.progress}><ActivityIndicator color={EDITOR_PINK} /><Text style={styles.label}>{progress.label} {Math.round(progress.value)}%</Text></View> : null}
      <View style={styles.dock}>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.draft} onPress={onDraft}><Text style={styles.title}>Drafts</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy || !!invalidCaption} style={[styles.post, invalidCaption ? { opacity: 0.5 } : null]} onPress={onPost}><Text style={styles.postLabel}>{error ? 'Retry post' : 'Post'}</Text></Pressable>
      </View>
      {mode === 'audience' ? (
        <EditorWhiteSheet title="Who can view this post" close={() => setMode(null)}>
          {choices.map(({ value, label }) => (
            <Pressable key={value} accessibilityRole="radio" aria-checked={audience === value} style={styles.row}
              onPress={() => { onAudience(value); setMode(null); }}>
              <Text style={styles.label}>{label}</Text>
              <Ionicons name={audience === value ? 'radio-button-on' : 'radio-button-off'} size={25}
                color={audience === value ? EDITOR_PINK : '#777'} />
            </Pressable>
          ))}
        </EditorWhiteSheet>
      ) : null}
      {mode === 'location' ? (
        <View style={[styles.page, { paddingTop: top, paddingBottom: bottom }]}>
          <View style={styles.header}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close location" onPress={() => setMode(null)} style={styles.icon}>
              <Ionicons name="close" size={26} color="#171717" />
            </Pressable>
            <Text accessibilityRole="header" style={styles.title}>Add location</Text>
            <View style={styles.icon} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            <TextInput accessibilityLabel="Search locations" placeholder="Search locations" placeholderTextColor="#636363" style={styles.search}
              value={query} onChangeText={setQuery} />
            {location ? <ComposerRow icon="close-circle-outline" label={`Remove ${location.name}`} onPress={() => selectPlace(null)} /> : null}
            {!query.trim() ? (
              <Pressable accessibilityRole="button" style={styles.chip} disabled={locationBusy} onPress={() => void loadNearby()}>
                <Text style={styles.label}>{locationBusy ? 'Finding nearby places…' : 'Find places near me'}</Text>
              </Pressable>
            ) : null}
            {nearbyMessage && !query.trim() ? <Text style={styles.hint}>{nearbyMessage}</Text> : null}
            {!query.trim() ? <Text style={styles.hint}>{nearby.length ? 'Popular places near you' : 'Popular places'}</Text> : null}
            {searchState === 'loading' ? <ActivityIndicator color={EDITOR_PINK} /> : null}
            {searchState === 'failed' && !locationRows.length ? <Text style={styles.hint}>Places could not load. Try a new search.</Text> : null}
            {searchState === 'ready' && !locationRows.length ? <Text style={styles.hint}>No matching places found.</Text> : null}
            {locationRows.map((place) => (
              <Pressable key={place.id} accessibilityRole="button" style={styles.place} onPress={() => selectPlace(place)}>
                <Text style={styles.title}>{place.name}</Text>
                {place.address ? <Text style={styles.hint}>{place.address}</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
      {mode === 'hashtag' || mode === 'mention' ? (
        <EditorWhiteSheet title={mode === 'hashtag' ? 'Find hashtags' : 'Mention someone'} close={() => setMode(null)}>
          <TextInput accessibilityLabel={mode === 'hashtag' ? 'Search hashtags' : 'Search people'} autoFocus
            placeholder={mode === 'hashtag' ? 'Search hashtags' : 'Search people'} placeholderTextColor="#636363" style={styles.search}
            autoCapitalize="none" value={query} onChangeText={(value) => { setFound([]); setQuery(value.replace(/^[#@]+/, '')); }} />
          {searchState === 'loading' && query.trim() ? <ActivityIndicator color={EDITOR_PINK} /> : null}
          {searchState === 'failed' && query.trim() ? <Text style={styles.hint}>Search could not load. Try again.</Text> : null}
          {mode === 'hashtag' && /^[\p{L}\p{N}_]{1,100}$/u.test(query.trim()) && !found.includes(query.trim()) ? (
            <ComposerRow icon="pricetag-outline" label={`Use #${query.trim()}`} onPress={() => append(`#${query.trim()}`)} />
          ) : null}
          {found.map((item) => {
            const value = `${mode === 'hashtag' ? '#' : '@'}${item}`;
            return <ComposerRow key={value} icon={mode === 'hashtag' ? 'pricetag-outline' : 'person-outline'} label={value} onPress={() => append(value)} />;
          })}
        </EditorWhiteSheet>
      ) : null}
    </View>
  );
}

function ComposerRow({ icon, label, onPress, disabled }: { icon: Icon; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" style={styles.row} disabled={disabled} onPress={onPress}>
      <Ionicons name={icon} size={21} color="#171717" />
      <Text style={[styles.label, styles.grow]}>{label}</Text>
      <Ionicons name="chevron-forward" size={20} color="#6b6b6b" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFillObject, zIndex: 9, backgroundColor: '#fff' },
  previewCard: { backgroundColor: '#F7F7F7', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 8, marginTop: 12 },
  previewTitle: { color: '#171717', fontSize: 16, fontWeight: '800' },
  previewRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewState: { color: '#6b6b6b', fontSize: 14, fontWeight: '700' },
  previewChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  previewChip: { minWidth: 54, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', alignItems: 'center' },
  previewChipOn: { backgroundColor: EDITOR_PINK },
  previewChipLabelOn: { color: '#fff' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 14, minHeight: 52 },
  icon: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: '#171717' },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  body: { paddingHorizontal: 16, paddingVertical: 12, gap: 10 },
  mediaRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cover: { backgroundColor: '#252525', width: 100, height: 100, borderRadius: 12, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  coverLabel: { position: 'absolute', left: 6, top: 5, color: '#fff', fontWeight: '800', textShadowColor: '#222', textShadowRadius: 4 },
  add: { backgroundColor: '#f2f2f2', width: 100, height: 100, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  description: { minHeight: 152, color: '#171717', paddingVertical: 10, fontSize: 16, textAlignVertical: 'top' },
  tools: { flexDirection: 'row', gap: 8, paddingBottom: 8 },
  smallTool: { backgroundColor: '#f3f3f3', minHeight: 40, minWidth: 40, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  symbol: { fontSize: 22, fontWeight: '700', color: '#171717' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 9, minHeight: 52, justifyContent: 'space-between' },
  locationRow: { flexDirection: 'row', alignItems: 'center' },
  locationClear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 16, fontWeight: '600', color: '#171717' },
  grow: { flex: 1 },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#f2f2f2', borderRadius: 8 },
  hint: { fontSize: 14, color: '#616161' },
  place: { minHeight: 68, paddingVertical: 10, gap: 4 },
  search: { minHeight: 44, borderRadius: 10, backgroundColor: '#f3f3f3', padding: 10, color: '#171717' },
  dock: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 10 },
  draft: { flex: 1, minHeight: 49, borderRadius: 30, backgroundColor: '#f1f1f1', alignItems: 'center', justifyContent: 'center' },
  post: { flex: 1, minHeight: 49, borderRadius: 30, backgroundColor: EDITOR_PINK, alignItems: 'center', justifyContent: 'center' },
  postLabel: { fontWeight: '800', fontSize: 17, color: '#fff' },
  error: { color: '#a12138', paddingHorizontal: 16, paddingVertical: 6 },
  progress: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, alignItems: 'center' },
});
