import { Ionicons } from '@expo/vector-icons';
import * as DeviceLocation from 'expo-location';
import { useEffect, useState, type ComponentProps, type RefObject } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View, Switch, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { searchDiscovery, type PostAudience } from '@/lib/api';
import { nearbyLocations, searchLocations } from '@/lib/locationApi';
import { CAPTION_LIMIT, captionIssue, characterCount, limitTextEdit } from '@/lib/textLimits';
import type { Location } from '@/lib/mockLocations';
import type { PostPrivacySettings } from '@/lib/postPrivacy';
import { EDITOR_PINK } from './editorChrome';
import { EditorSlidePreview, EditorWhiteSheet } from './editorSheets';
import { SchedulePicker } from '@/components/SchedulePicker';
import { defaultScheduledAt, formatScheduledDate } from '@/lib/scheduleFormat';
import { TagPeoplePicker } from './TagPeoplePicker';
import { InternalVideoLinkPicker } from './InternalVideoLinkPicker';
import { parsePostLink, type PostDetails, type PostDraftState, type ShareTarget } from './postDraftState';

type Icon = ComponentProps<typeof Ionicons>['name'];
type Choice = { value: PostAudience; label: string };
type Mode = 'audience' | 'location' | 'hashtag' | 'mention' | 'disclosure' | 'link' | 'link-video' | 'more' | 'share' | 'expand' | 'schedule' | 'tag';
const SHARE_LABEL: Record<ShareTarget, string> = { whatsapp: 'WhatsApp', instagram: 'Instagram (share sheet)', copy_link: 'Copy link' };


export function EditorPostComposer({ backHandler, draft, onDetails, caption, onCaption, choices, audience, onAudience, privacy, onPrivacy, location, onLocation,
  cover, editableCover, onCover, video, canAdd, onAdd, onBack, onPreview, onDraft, onPost, progress, error, soundTitle }: {
  backHandler: RefObject<(() => boolean) | null>;
  draft: PostDraftState; onDetails: (patch: Partial<PostDetails>) => void;
  caption: string; onCaption: (value: string) => void;
  choices: Choice[]; audience: PostAudience; onAudience: (value: PostAudience) => void;
  privacy?: PostPrivacySettings; onPrivacy?: (patch: Partial<PostPrivacySettings>) => void;
  location: Location | null; onLocation: (value: Location | null) => void;
  cover?: string; editableCover: boolean; onCover: () => void; video: boolean; canAdd: boolean; onAdd: () => void;
  onBack: () => void; onPreview: () => void; onDraft: () => void; onPost: () => void;
  progress: { value: number; label: string } | null; error: string | null;
  soundTitle?: string | null;
}) {
  const { height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const [mode, setMode] = useState<Mode | null>(null);
  const [query, setQuery] = useState('');
  const [popular, setPopular] = useState<Location[]>([]);
  const [linkError, setLinkError] = useState('');
  const [scheduleValue, setScheduleValue] = useState<string | null>(null);
  const [symbolInserted, setSymbolInserted] = useState(false);
  useEffect(() => {
    let active = true;
    void searchLocations('').then((result) => { if (active && result.ok) setPopular(result.data); });
    return () => { active = false; };
  }, []);
  const [places, setPlaces] = useState<Location[]>([]);
  const [nearby, setNearby] = useState<Location[]>([]);
  const [found, setFound] = useState<string[]>([]);
  const [locationBusy, setLocationBusy] = useState(false);
  const [searchState, setSearchState] = useState<'loading' | 'ready' | 'failed'>('ready');
  const [nearbyMessage, setNearbyMessage] = useState('');
  const busy = Boolean(progress);
  const invalidCaption = captionIssue(caption.trim());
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
    setQuery(next === 'link' ? draft.linkUrl ?? '' : '');
    setLinkError('');
    const token = next === 'hashtag' ? '#' : next === 'mention' ? '@' : '';
    const prefix = caption.trimEnd() + (caption.trim() ? ' ' : '') + token;
    setSymbolInserted(Boolean(token) && characterCount(prefix) <= CAPTION_LIMIT);
    if (token && characterCount(prefix) <= CAPTION_LIMIT) onCaption(prefix);
    setFound([]);
    setPlaces([]);
    setSearchState('ready');
    if (next === 'schedule') setScheduleValue(draft.scheduledAt ?? defaultScheduledAt());
    setMode(next);
  };

  useEffect(() => {
    const active = query.trim();
    if (mode !== 'location' && !((mode === 'hashtag' || mode === 'mention') && active)) return;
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
    const base = caption.trimEnd();
    const next = (symbolInserted && base.endsWith(value[0]) ? base.slice(0, -1) : base + (base ? ' ' : '')) + value + ' ';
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
  const editDescription = (value: string) => {
    setInsertionError(null);
    onCaption(limitTextEdit(caption, value, CAPTION_LIMIT));
  };
  const quickPlaces = nearby.length ? nearby : popular;
  const locationRows = !query.trim() && nearby.length ? nearby : places;

  return (
    <View style={[styles.page, { paddingTop: top, paddingBottom: bottom }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to editing" disabled={busy}
          onPress={onBack} style={styles.icon}>
          <Ionicons name="chevron-back" size={26} color="#141414" />
        </Pressable>
        <Text accessibilityRole="header" pointerEvents="none" style={[styles.title, styles.headerTitle]}>Post</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Preview post" disabled={busy} onPress={onPreview} style={styles.textButton}>
          <Text style={styles.previewText}>Preview</Text>
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaRow}>
          <Pressable accessibilityRole={editableCover ? 'button' : undefined} accessibilityLabel={editableCover ? 'Edit cover' : 'Cover'}
            style={[styles.cover, editableCover && styles.coverEditable]} disabled={!editableCover || busy} onPress={onCover}>
            <EditorSlidePreview uri={cover} video={video} />
            <View style={styles.coverLabelWrap}>
              {editableCover ? <Ionicons name="pencil" size={11} color="#FFFFFF" /> : null}
              <Text style={styles.coverLabel}>{editableCover ? 'Edit cover' : 'Cover'}</Text>
            </View>
          </Pressable>
          {canAdd ? <Pressable accessibilityRole="button" accessibilityLabel="Add media" style={styles.add}
            disabled={busy} onPress={onAdd}><Ionicons name="add" size={26} color="#3D3D42" /><Text style={styles.addLabel}>Add</Text></Pressable> : null}
          {draft.mediaItems.slice(1).map((item, index) => (
            <View key={`${index}:${item.uri}`} style={styles.cover}>
              <EditorSlidePreview uri={item.coverUri ?? (item.type === 'image' ? item.uri : undefined)}
                video={item.type === 'video'} label={`Slide ${index + 2}`} />
            </View>
          ))}
        </ScrollView>
        <View style={styles.captionBox}>
          <TextInput accessibilityLabel="Post description" value={caption} onChangeText={editDescription}
            placeholder="Describe your post # @" placeholderTextColor="#828282"
            multiline style={[styles.description, { minHeight: Math.min(96, Math.max(64, Math.round(height * 0.08))) }]} editable={!busy} />
          <View style={styles.captionTools}>
            <Pressable accessibilityRole="button" accessibilityLabel="Find hashtags" disabled={busy} style={[styles.chipTool, styles.chipHashtag]}
              onPress={() => show('hashtag')}><Text style={styles.chipHashtagText}># Hashtags</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Mention someone" disabled={busy} style={[styles.chipTool, styles.chipMention]}
              onPress={() => show('mention')}><Text style={styles.chipMentionText}>@ Mention</Text></Pressable>
            <Text style={styles.counter}>{characterCount(caption)} / {CAPTION_LIMIT}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Expand description" disabled={busy} style={styles.expandTool}
              onPress={() => show('expand')}><Ionicons name="expand-outline" size={18} color="#171717" /></Pressable>
          </View>
        </View>
        <ComposerRow icon="megaphone-outline" label="Content disclosure and ads" disabled={busy} onPress={() => show('disclosure')} />
        <View style={styles.locationRow}>
          <View style={styles.grow}>
            <ComposerRow icon="location-outline" label={location ? `Location · ${location.name}` : 'Location'} info disabled={busy} onPress={() => show('location')} />
          </View>
          {location ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Remove location" disabled={busy}
              onPress={() => selectPlace(null)} style={styles.locationClear}>
              <Ionicons name="close-circle" size={22} color="#6b6b6b" />
            </Pressable>
          ) : null}
        </View>
        {quickPlaces.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.quickPlaces}>
            {quickPlaces.slice(0, 6).map((place) => (
              <Pressable key={place.id} accessibilityRole="button" disabled={busy} style={[styles.placeChip, location?.id === place.id && styles.previewChipOn]} accessibilityState={{ selected: location?.id === place.id }} onPress={() => selectPlace(location?.id === place.id ? null : place)}>
                <Text style={[styles.placeChipText, location?.id === place.id && styles.previewChipLabelOn]}>{place.name}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <ComposerRow icon="add-circle-outline" label="Add link" hint={draft.linkUrl ?? 'Products and more'} disabled={busy} onPress={() => show('link')} />
        <ComposerRow icon="videocam-outline" label="Link a video"
          hint={draft.linkedPostLabel ?? (draft.linkedPostId ? 'Esogram video' : 'Link one Esogram video')}
          disabled={busy} onPress={() => show('link-video')} />
        <ComposerRow icon="person-add-outline" label="Tag people"
          hint={draft.taggedUsers.length ? `${draft.taggedUsers.length} tagged` : 'Tag friends in this post'}
          disabled={busy} onPress={() => show('tag')} />
        <ComposerRow icon="calendar-outline" label="Schedule"
          hint={draft.scheduledAt ? formatScheduledDate(draft.scheduledAt) : 'Post now'}
          disabled={busy} onPress={() => show('schedule')} />
        <ComposerRow icon={audience === 'EVERYONE' ? 'globe-outline' : 'lock-closed-outline'} label={`${choices.find(({ value }) => value === audience)?.label ?? 'Choose who'} can view this post`}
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
        <SwitchRow label="Allow comments" icon="chatbubble-outline" value={draft.allowComments} disabled={busy}
          onChange={(allowComments) => onPrivacy?.({ allowComments })} />
        <SwitchRow label="Allow reuse of content" icon="albums-outline" value={draft.allowReuse} disabled={busy}
          subtitle="Duet, Stitch, stickers, and add to Story" onChange={(allowReuse) => onPrivacy?.({ allowReuse })} />
        {soundTitle ? (
          <View style={styles.soundNote}>
            <Ionicons name="musical-notes" size={16} color={EDITOR_PINK} />
            <Text numberOfLines={1} style={styles.soundNoteText}>Sound: <Text style={styles.soundNoteTitle}>{soundTitle}</Text> · added in editing</Text>
          </View>
        ) : null}
        <ComposerRow icon="settings-outline" label="More options" disabled={busy} onPress={() => show('more')} />
        <View style={styles.locationRow}>
          <View style={styles.grow}><ComposerRow icon="arrow-redo-outline" label="Share to" disabled={busy} onPress={() => show('share')} /></View>
          {draft.shareTo ? <Pressable accessibilityRole="button" accessibilityLabel="Clear sharing target" disabled={busy}
            style={styles.chip} onPress={() => onDetails({ shareTo: null })}>
            <Text style={styles.hint}>{SHARE_LABEL[draft.shareTo]} ×</Text>
          </Pressable> : null}
        </View>
      </ScrollView>
      {invalidCaption || insertionError || error ? <Text accessibilityRole="alert" style={styles.error}>{invalidCaption || insertionError || error}</Text> : null}
      {progress ? <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.value) }}
        style={styles.progress}><ActivityIndicator color={EDITOR_PINK} /><Text style={styles.label}>{progress.label} {Math.round(progress.value)}%</Text></View> : null}
      <View style={styles.dock}>
        <Pressable accessibilityRole="button" disabled={busy} style={styles.draft} onPress={onDraft}><Ionicons name="archive-outline" size={20} color="#171717" /><Text style={styles.title}>Drafts</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy || !!invalidCaption} style={[styles.post, invalidCaption ? { opacity: 0.5 } : null]} onPress={onPost}><Ionicons name="arrow-up-circle" size={21} color="#fff" /><Text style={styles.postLabel}>{draft.scheduledAt ? 'Schedule' : error ? 'Retry post' : 'Post'}</Text></Pressable>
      </View>
      {mode === 'expand' ? (
        <View style={[styles.page, styles.overlay, { paddingTop: top, paddingBottom: bottom }]}>
          <View style={styles.header}><Text style={styles.title}>Description</Text>
            <Pressable accessibilityRole="button" style={styles.textButton} onPress={() => setMode(null)}><Text style={styles.title}>Done</Text></Pressable>
          </View>
          <TextInput accessibilityLabel="Full description" value={caption} autoFocus multiline
            onChangeText={editDescription} style={[styles.description, styles.grow, styles.body]} />
        </View>
      ) : null}
      {mode === 'disclosure' || mode === 'more' || mode === 'share' || mode === 'link' ? (
        <EditorWhiteSheet title={{ disclosure: 'Content disclosure and ads', more: 'More options', share: 'Share to', link: 'Add link' }[mode]}
          close={() => setMode(null)}>
          {mode === 'disclosure' ? <>
            <SwitchRow label="Your brand" value={draft.contentDisclosure.ownBrand}
              onChange={(value) => onPrivacy?.({ contentDisclosure: value ? 'own_brand' : 'none' })} />
            <SwitchRow label="Branded content" value={draft.contentDisclosure.brandedContent}
              onChange={(value) => onPrivacy?.({ contentDisclosure: value ? 'third_party' : 'none' })} />
            <SwitchRow label="AI-generated content" value={draft.contentDisclosure.aiGenerated}
              onChange={(aiGenerated) => onPrivacy?.({ aiGenerated })} />
          </> : null}
          {mode === 'more' ? <>
            <SwitchRow label="Save to device" value={draft.moreOptions.saveToDevice}
              onChange={(saveToDevice) => onDetails({ moreOptions: { ...draft.moreOptions, saveToDevice } })} />
            <SwitchRow label="Allow high-quality uploads" value={draft.moreOptions.highQualityUpload}
              onChange={(highQualityUpload) => onDetails({ moreOptions: { ...draft.moreOptions, highQualityUpload } })} />
          </> : null}
          {mode === 'share' ? (Object.keys(SHARE_LABEL) as ShareTarget[]).map((target) => (
            <ComposerRow key={target} icon={draft.shareTo === target ? 'checkmark-circle' : 'radio-button-off'} label={SHARE_LABEL[target]}
              onPress={() => { onDetails({ shareTo: draft.shareTo === target ? null : target }); setMode(null); }} />
          )) : null}
          {mode === 'link' ? <>
            <TextInput accessibilityLabel="Link URL" placeholder="https://example.com" keyboardType="url"
              autoCapitalize="none" autoCorrect={false} maxLength={2048} style={styles.search} value={query}
              onChangeText={(value) => { setQuery(value); setLinkError(''); }} />
            {linkError ? <Text accessibilityRole="alert" style={styles.error}>{linkError}</Text> : null}
            <ComposerRow icon="checkmark-outline" label="Save link" onPress={() => {
              const linkUrl = parsePostLink(query);
              if (!linkUrl) { setLinkError('Enter a valid HTTP or HTTPS link.'); return; }
              onDetails({ linkUrl }); setMode(null);
            }} />
            {draft.linkUrl ? <ComposerRow icon="close-circle-outline" label="Remove link"
              onPress={() => { onDetails({ linkUrl: null }); setMode(null); }} /> : null}
          </> : null}
        </EditorWhiteSheet>
      ) : null}
      {mode === 'schedule' ? (
        <EditorWhiteSheet title="Schedule post" close={() => setMode(null)}>
          <SchedulePicker value={scheduleValue} onChange={setScheduleValue} />
          <Text style={styles.hint}>The post stays private until this time. The server publishes it automatically.</Text>
          {draft.scheduledAt ? (
            <Pressable accessibilityRole="button" style={styles.chip} disabled={busy}
              onPress={() => { onDetails({ scheduledAt: null }); setScheduleValue(null); setMode(null); }}>
              <Text style={styles.label}>Post now instead</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" disabled={busy || !scheduleValue}
            style={[styles.post, { flex: 0, minHeight: 46 }, !scheduleValue && { opacity: 0.5 }]}
            onPress={() => { if (scheduleValue) onDetails({ scheduledAt: scheduleValue }); setMode(null); }}>
            <Text style={styles.postLabel}>Set {scheduleValue ? formatScheduledDate(scheduleValue) : 'time'}</Text>
          </Pressable>
        </EditorWhiteSheet>
      ) : null}
      {mode === 'link-video' ? (
        <InternalVideoLinkPicker
          initialVideo={draft.linkedPostId ? {
            id: draft.linkedPostId,
            title: draft.linkedPostLabel ?? 'Linked Esogram video',
            username: '',
            thumbUrl: '',
            duration: 0,
            views: 0,
          } : null}
          onCancel={() => setMode(null)}
          onDone={(video) => {
            onDetails({
              linkedPostId: video?.id ?? null,
              linkedPostLabel: video ? `${video.title}${video.username ? ` · @${video.username}` : ''}` : null,
            });
            setMode(null);
          }}
        />
      ) : null}
      {mode === 'tag' ? (
        <TagPeoplePicker
          cover={cover}
          tags={draft.taggedUsers}
          onCancel={() => setMode(null)}
          onDone={(taggedUsers) => { onDetails({ taggedUsers }); setMode(null); }}
        />
      ) : null}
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
        <View style={[styles.page, styles.overlay, { paddingTop: top, paddingBottom: bottom }]}>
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

function SwitchRow({ icon, label, subtitle, value, onChange, disabled }: {
  icon?: Icon; label: string; subtitle?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  return <View style={styles.row}>
    {icon ? <Ionicons name={icon} size={21} color="#171717" /> : null}
    <View style={styles.grow}><Text style={styles.label}>{label}</Text>
      {subtitle ? <Text style={styles.hint}>{subtitle}</Text> : null}</View>
    <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} />
  </View>;
}

function ComposerRow({ icon, label, onPress, disabled, hint, info }: { icon: Icon; label: string; hint?: string; info?: boolean; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" style={styles.row} disabled={disabled} onPress={onPress}>
      <Ionicons name={icon} size={21} color="#171717" />
      <Text style={[styles.label, styles.grow]}>{label}{info ? <Text style={styles.hint}> ⓘ</Text> : null}</Text>
      {hint ? <Text numberOfLines={1} style={[styles.hint, styles.rowHint]}>{hint}</Text> : null}
      <Ionicons name="chevron-forward" size={20} color="#6b6b6b" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFillObject, zIndex: 9, backgroundColor: '#FFFFFF' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10, minHeight: 50, position: 'relative' },
  icon: { height: 44, width: 44, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  title: { fontSize: 17, fontWeight: '800', color: '#161616', textAlign: 'center' },
  headerTitle: { position: 'absolute', left: 60, right: 60 },
  textButton: { minHeight: 44, minWidth: 64, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 8 },
  previewText: { color: EDITOR_PINK, fontSize: 15, fontWeight: '700' },
  body: { paddingHorizontal: 16, paddingVertical: 8, gap: 6 },
  mediaRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  cover: { backgroundColor: '#252525', width: 96, height: 96, borderRadius: 10, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' },
  coverEditable: { borderWidth: 2, borderColor: '#161616' },
  coverLabelWrap: { position: 'absolute', left: 5, right: 5, bottom: 5, minHeight: 24, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.68)', flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  coverLabel: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '700' },
  add: { backgroundColor: '#F1F1F3', width: 68, height: 96, borderRadius: 10, alignItems: 'center', justifyContent: 'center', gap: 4 },
  addLabel: { color: '#3D3D42', fontSize: 11, fontWeight: '700' },
  captionBox: { borderWidth: 1, borderColor: '#ECECEF', backgroundColor: '#FAFAFB', borderRadius: 12, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 8, gap: 6 },
  description: { color: '#161616', fontSize: 16, lineHeight: 22, textAlignVertical: 'top', paddingVertical: 2 },
  captionTools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, rowGap: 6 },
  chipTool: { minHeight: 34, paddingHorizontal: 11, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  chipHashtag: { backgroundColor: '#E8F3FF' },
  chipHashtagText: { color: '#0066CC', fontSize: 14, fontWeight: '700' },
  chipMention: { backgroundColor: '#FFF0F4' },
  chipMentionText: { color: '#E0244C', fontSize: 14, fontWeight: '700' },
  counter: { color: '#8A8A90', fontSize: 11, fontVariant: ['tabular-nums'], marginLeft: 'auto' },
  expandTool: { width: 34, height: 34, borderRadius: 8, backgroundColor: '#EEEEF0', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 9, minHeight: 46, justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#F0F0F2' },
  rowHint: { maxWidth: '45%', fontSize: 12, color: '#85858C' },
  label: { fontSize: 15, fontWeight: '600', color: '#171717' },
  grow: { flex: 1 },
  hint: { fontSize: 13, color: '#616161' },
  locationRow: { flexDirection: 'row', alignItems: 'center' },
  locationClear: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  quickPlaces: { flexDirection: 'row', gap: 6, paddingLeft: 30, paddingBottom: 2 },
  placeChip: { alignSelf: 'flex-start', paddingHorizontal: 11, paddingVertical: 7, backgroundColor: '#F1F1F3', borderRadius: 15 },
  placeChipText: { fontSize: 12, fontWeight: '600', color: '#3D3D42' },
  chip: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 9, backgroundColor: '#f2f2f2', borderRadius: 8 },
  soundNote: { marginTop: 2, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 10, backgroundColor: '#F7F7F8', flexDirection: 'row', alignItems: 'center', gap: 8 },
  soundNoteText: { flex: 1, color: '#55555C', fontSize: 12 },
  soundNoteTitle: { color: '#171717', fontWeight: '700' },
  overlay: { zIndex: 10 },
  draft: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 50, borderRadius: 26, backgroundColor: '#F1F1F3', alignItems: 'center', justifyContent: 'center' },
  post: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 50, borderRadius: 26, backgroundColor: EDITOR_PINK, alignItems: 'center', justifyContent: 'center' },
  postLabel: { fontWeight: '800', fontSize: 16, color: '#fff' },
  dock: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, backgroundColor: '#FFFFFF' },
  search: { minHeight: 44, borderRadius: 10, backgroundColor: '#F3F3F3', padding: 10, color: '#171717' },
  place: { minHeight: 60, paddingVertical: 8, gap: 3, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#F0F0F2' },
  error: { color: '#A12138', paddingHorizontal: 16, paddingVertical: 6 },
  progress: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, alignItems: 'center' },
  previewCard: { backgroundColor: '#F7F7F7', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 8, marginTop: 12 },
  previewTitle: { color: '#171717', fontSize: 16, fontWeight: '800' },
  previewChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  previewChip: { minWidth: 54, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#fff', alignItems: 'center' },
  previewChipOn: { backgroundColor: EDITOR_PINK },
  previewChipLabelOn: { color: '#fff' },
  tools: { flexDirection: 'row', gap: 8, paddingBottom: 8 },
  smallTool: { backgroundColor: '#f3f3f3', minHeight: 40, minWidth: 40, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  symbol: { fontSize: 22, fontWeight: '700', color: '#171717' },
});
