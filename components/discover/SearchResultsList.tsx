/**
 * The answer under the field, split into the five tabs.
 *
 * Top        Accounts shelf, then Tags, Places and Audio, three each
 * Accounts   every matching account, with Follow
 * Audio      every matching sound, with Play and Use audio
 * Tags       every matching tag, with Follow
 * Places     every matching place, with the map shortcut
 *
 * The rows arrive already built (`lib/searchData.ts`), so this file only
 * decides the order and the group. Pagination is a slice: the parent adds a
 * page when the list nears its end, which is the infinite scroll the brief
 * asks for without a second network request.
 *
 * A tab change slides the content in from the right by 12 px and fades it, so
 * the switch reads as a move, not a repaint.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useExplorePalette } from '@/lib/exploreTheme';
import type {
  SearchAudio,
  SearchPerson,
  SearchPlace,
  SearchReel,
  SearchTag,
} from '@/lib/searchData';
import { AccountRow, AudioRow, PlaceRow, ReelTile, TagRow } from './SearchRows';
import { SectionHeader } from './ui';
import type { DiscoverTab } from './SearchTabs';

export type SearchGroup = 'accounts' | 'tags' | 'places' | 'audio';

const PAGE_SIZE = 10;

export function SearchResultsList({
  query,
  tab,
  page,
  results,
  isMe,
  onSeeAll,
  onOpenPerson,
  onLongPressPerson,
  onFollowPerson,
  onOpenTag,
  onLongPressTag,
  onFollowTag,
  onOpenPlace,
  onLongPressPlace,
  onOpenPlaceMap,
  onOpenAudio,
  onPlayAudio,
  onUseAudio,
  onOpenReel,
  playingAudioId,
  tagSubtitleFor,
}: {
  query: string;
  tab: DiscoverTab;
  page: number;
  results: {
    people: SearchPerson[];
    tags: SearchTag[];
    places: SearchPlace[];
    audio: SearchAudio[];
    reels: SearchReel[];
  };
  isMe: string;
  onSeeAll: (group: SearchGroup) => void;
  onOpenPerson: (person: SearchPerson) => void;
  onLongPressPerson: (person: SearchPerson) => void;
  onFollowPerson: (person: SearchPerson) => void;
  onOpenTag: (tag: SearchTag) => void;
  onLongPressTag: (tag: SearchTag) => void;
  onFollowTag: (tag: SearchTag) => void;
  onOpenPlace: (place: SearchPlace) => void;
  onLongPressPlace: (place: SearchPlace) => void;
  onOpenPlaceMap: (place: SearchPlace) => void;
  onOpenAudio: (audio: SearchAudio) => void;
  onPlayAudio: (audio: SearchAudio) => void;
  onUseAudio: (audio: SearchAudio) => void;
  onOpenReel: (reel: SearchReel) => void;
  playingAudioId: string | null;
  /** The calm second line for a tag row: who follows it, or where it trends. */
  tagSubtitleFor?: (tag: SearchTag) => string;
}) {
  const palette = useExplorePalette();
  const slide = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    slide.setValue(1);
    Animated.timing(slide, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [slide, tab, query]);

  const limit = Math.max(PAGE_SIZE, page * PAGE_SIZE);
  const people = useMemo(() => results.people.slice(0, limit), [limit, results.people]);
  const tags = useMemo(() => results.tags.slice(0, limit), [limit, results.tags]);
  const places = useMemo(() => results.places.slice(0, limit), [limit, results.places]);
  const audio = useMemo(() => results.audio.slice(0, limit), [limit, results.audio]);
  const reels = useMemo(() => results.reels.slice(0, limit), [limit, results.reels]);

  const reelTiles = (rows: SearchReel[]) =>
    rows.map((reel) => (
      <ReelTile key={reel.id} reel={reel} onOpen={() => onOpenReel(reel)} />
    ));

  const accountRows = (rows: SearchPerson[]) =>
    rows.map((person) => (
      <AccountRow
        key={person.username}
        person={person}
        isMe={person.username === isMe}
        onOpen={() => onOpenPerson(person)}
        onLongPress={() => onLongPressPerson(person)}
        onFollow={() => onFollowPerson(person)}
      />
    ));

  const tagRows = (rows: SearchTag[]) =>
    rows.map((tag) => (
      <TagRow
        key={tag.tag}
        tag={tag}
        subtitle={tagSubtitleFor?.(tag)}
        onOpen={() => onOpenTag(tag)}
        onLongPress={() => onLongPressTag(tag)}
        onFollow={() => onFollowTag(tag)}
      />
    ));

  const placeRows = (rows: SearchPlace[]) =>
    rows.map((place) => (
      <PlaceRow
        key={place.id}
        place={place}
        onOpen={() => onOpenPlace(place)}
        onLongPress={() => onLongPressPlace(place)}
        onMap={() => onOpenPlaceMap(place)}
      />
    ));

  const audioRows = (rows: SearchAudio[]) =>
    rows.map((item) => (
      <AudioRow
        key={item.id}
        audio={item}
        playing={playingAudioId === item.id}
        onOpen={() => onOpenAudio(item)}
        onPlay={() => onPlayAudio(item)}
        onUse={() => onUseAudio(item)}
      />
    ));

  const isEmpty =
    tab === 'top'
      ? !results.people.length &&
        !results.tags.length &&
        !results.places.length &&
        !results.audio.length
      : tab === 'accounts'
        ? !results.people.length
        : tab === 'tags'
          ? !results.tags.length
          : tab === 'places'
            ? !results.places.length
            : tab === 'reels'
              ? !results.reels.length
              : !results.audio.length;

  if (isEmpty) {
    return null;
  }

  return (
    <Animated.View
      style={{
        opacity: slide.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }),
        transform: [
          { translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }) },
        ],
      }}>
      {tab === 'top' ? (
        <>
          {/* The line the brief asks for: what the mixed list is a top of. */}
          <Text style={[styles.filteredLine, { color: palette.secondary }]}>
            {`FILTERED RESULTS · TOP ${results.people.length ? 'ACCOUNTS' : 'RESULTS'}`}
          </Text>

          {results.people.length ? (
            <>
              <SectionHeader
                title="Accounts"
                action="See all"
                onAction={() => onSeeAll('accounts')}
              />
              {accountRows(results.people.slice(0, 2))}
            </>
          ) : null}

          {results.tags.length ? (
            <>
              <SectionHeader
                title="Hashtags"
                action="See all"
                onAction={() => onSeeAll('tags')}
              />
              {tagRows(results.tags.slice(0, 2))}
            </>
          ) : null}

          {results.places.length ? (
            <>
              <SectionHeader title="Places" action="See all" onAction={() => onSeeAll('places')} />
              {placeRows(results.places.slice(0, 2))}
            </>
          ) : null}

          {results.reels.length ? (
            <>
              <SectionHeader title="Reels" />
              <View style={styles.reelGrid}>{reelTiles(results.reels.slice(0, 2))}</View>
            </>
          ) : null}

          {results.audio.length ? (
            <>
              <SectionHeader title="Audio" action="See all" onAction={() => onSeeAll('audio')} />
              {audioRows(results.audio.slice(0, 2))}
            </>
          ) : null}
        </>
      ) : null}

      {tab === 'accounts' ? accountRows(people) : null}
      {tab === 'tags' ? tagRows(tags) : null}
      {tab === 'places' ? placeRows(places) : null}
      {tab === 'reels' ? <View style={styles.reelGrid}>{reelTiles(reels)}</View> : null}
      {tab === 'audio' ? audioRows(audio) : null}

      {/* The one quiet line at the end: it says the list is complete. */}
      {tab !== 'top' && !isEmpty ? (
        <Text style={[styles.end, { color: palette.secondary }]}>
          {`End of ${tab === 'accounts' ? 'accounts' : tab === 'tags' ? 'hashtags' : tab} for “${query}”`}
        </Text>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  shelf: { gap: 10, paddingHorizontal: 12, paddingBottom: 4 },
  tagGrid: {
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingBottom: 2,
  },
  filteredLine: {
    fontSize: 13,
    letterSpacing: 0.6,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 2,
  },
  // Three squares to a row with a hairline gutter, as the reference shows.
  reelGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 2,
    paddingHorizontal: 2,
    paddingBottom: 4,
  },
  end: { fontSize: 12, textAlign: 'center', paddingVertical: 18 },
});
