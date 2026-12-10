/**
 * The sticker / GIF / emoji picker — a 55% bottom sheet over the chat.
 *
 * It stays a sheet, not a screen, so the conversation and the person you are
 * writing to stay visible behind it. Tabs: Recent, Stickers, GIFs, Emojis,
 * Avatars. Search filters the active tab live.
 *
 * A tap sends at once: there is no Send button. An emoji tap inserts into the
 * field instead (so a message can mix words and emoji); long-press an emoji to
 * send it on its own as a big emoji.
 *
 * Deep links open the chat with `?picker=stickers|gifs|emojis|avatars`:
 *   instaclone://direct/t/123/stickers
 *   instaclone://direct/t/123/gifs
 *   instaclone://direct/t/123/emojis
 *   https://instaclone.app/direct/t/123/stickers
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import {
  AVATAR_POSES,
  EMOJIS,
  GIFS,
  STICKERS,
  STICKER_PACKS,
  type EmojiItem,
  type Gif,
  type Sticker,
} from '@/data/mockStickers';
import { useStickerStore } from '@/store/stickerStore';
import { useProfileStore } from '@/store/profileStore';

export type PickerTab = 'recent' | 'stickers' | 'gifs' | 'emojis' | 'avatars';

const TABS: { key: PickerTab; label: string }[] = [
  { key: 'recent', label: 'Recent' },
  { key: 'stickers', label: 'Stickers' },
  { key: 'gifs', label: 'GIFs' },
  { key: 'emojis', label: 'Emojis' },
  { key: 'avatars', label: 'Avatars' },
];

const STICKER_FILTERS = ['All', 'Love', 'Happy', 'Funny', 'Animals', 'Food'] as const;
const GIF_FILTERS = ['Trending', 'Love', 'Funny', 'Reactions', 'Animals', 'Sports'] as const;
const EMOJI_FILTERS = ['Smileys', 'Animals', 'Food', 'Activities', 'Objects', 'Symbols', 'Flags'] as const;
const SKIN_TONES = ['🏻', '🏼', '🏽', '🏾', '🏿'];

export function StickerPicker({
  visible,
  initialTab = 'stickers',
  onClose,
  onSendSticker,
  onSendGif,
  onInsertEmoji,
  onSendEmoji,
  onOpenPack,
  onCreateAvatar,
}: {
  visible: boolean;
  initialTab?: PickerTab;
  onClose: () => void;
  onSendSticker: (sticker: Sticker | { glyph: string; name: string; id: string }) => void;
  onSendGif: (gif: Gif) => void;
  onInsertEmoji: (emoji: string) => void;
  onSendEmoji: (emoji: string) => void;
  onOpenPack: (packId: string) => void;
  onCreateAvatar: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const avatar = useProfileStore((state) => state.users[state.me]?.avatar);
  const recentStickers = useStickerStore((state) => state.recentStickers);
  const recentGifs = useStickerStore((state) => state.recentGifs);
  const recentEmojis = useStickerStore((state) => state.recentEmojis);
  const favoriteStickers = useStickerStore((state) => state.favoriteStickers);
  const favoriteGifs = useStickerStore((state) => state.favoriteGifs);
  const packs = useStickerStore((state) => state.packs);
  const settings = useStickerStore((state) => state.settings);
  const addRecent = useStickerStore((state) => state.addRecent);
  const toggleFavorite = useStickerStore((state) => state.toggleFavorite);
  const addPack = useStickerStore((state) => state.addPack);
  const setSkinTone = useStickerStore((state) => state.setSkinTone);
  const skinTones = useStickerStore((state) => state.skinTones);

  const [tab, setTab] = useState<PickerTab>(visible ? initialTab : initialTab);
  const [query, setQuery] = useState('');
  const [stickerFilter, setStickerFilter] = useState<string>('All');
  const [gifFilter, setGifFilter] = useState<string>('Trending');
  const [emojiFilter, setEmojiFilter] = useState<string>('Smileys');
  const [sheet, setSheet] = useState<
    | { kind: 'sticker'; sticker: Sticker }
    | { kind: 'gif'; gif: Gif }
    | { kind: 'emoji'; emoji: EmojiItem }
    | null
  >(null);

  // A deep link (?picker=gifs) opens the sheet straight on that tab.
  useEffect(() => {
    if (visible) setTab(initialTab);
  }, [visible, initialTab]);

  const text = query.trim().toLowerCase();

  const stickers = useMemo(() => {
    const list =
      stickerFilter === 'All'
        ? STICKERS
        : STICKERS.filter((item) => item.category === stickerFilter.toLowerCase());
    return list.filter(
      (item) =>
        !text || item.name.toLowerCase().includes(text) || item.keywords.some((word) => word.includes(text))
    );
  }, [stickerFilter, text]);

  const gifs = useMemo(() => {
    const list =
      gifFilter === 'Trending'
        ? GIFS
        : GIFS.filter((item) => item.category === gifFilter.toLowerCase());
    return list.filter(
      (item) =>
        !text || item.title.toLowerCase().includes(text) || item.keywords.some((word) => word.includes(text))
    );
  }, [gifFilter, text]);

  const emojis = useMemo(() => {
    const list = EMOJIS.filter((item) => item.category === emojiFilter.toLowerCase());
    return list.filter(
      (item) =>
        !text || item.name.toLowerCase().includes(text) || item.keywords.some((word) => word.includes(text))
    );
  }, [emojiFilter, text]);

  const sendSticker = (sticker: Sticker) => {
    addRecent('sticker', sticker.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSendSticker(sticker);
    onClose();
  };

  const sendGif = (gif: Gif) => {
    addRecent('gif', gif.id);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onSendGif(gif);
    onClose();
  };

  const tapEmoji = (item: EmojiItem) => {
    addRecent('emoji', item.id);
    Haptics.selectionAsync().catch(() => {});
    onInsertEmoji(item.emoji);
  };

  const packCards = (
    <View>
      <Text style={[styles.section, { color: theme.text }]}>Sticker packs</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.packRow}>
        {STICKER_PACKS.map((pack) => {
          const added = packs.includes(pack.id);
          return (
            <Pressable
              key={pack.id}
              onPress={() => onOpenPack(pack.id)}
              onLongPress={() => {
                addPack(pack.id);
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              }}
              style={[styles.packCard, { borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={`${pack.name} pack`}>
              <Text style={styles.packCover}>{pack.cover}</Text>
              <Text style={[styles.packName, { color: theme.text }]} numberOfLines={1}>
                {pack.name}
              </Text>
              <Text style={[styles.packMeta, { color: theme.textMuted }]}>
                {pack.count} · {added ? 'Added' : 'Tap to open'}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close picker" />
        <View style={[styles.sheet, { backgroundColor: '#FFFFFF', paddingBottom: insets.bottom }]}>
          <View style={styles.grabber} />

          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: '#000000' }]}>Send a sticker</Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={22} color="#000000" />
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabsBar}
            contentContainerStyle={styles.tabs}>
            {TABS.filter((item) => {
              if (item.key === 'stickers') return settings.showStickers;
              if (item.key === 'gifs') return settings.showGifs;
              if (item.key === 'avatars') return settings.showAvatars;
              return true;
            }).map((item) => (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityLabel={`${item.label} tab`}>
                <Text style={[styles.tabText, { color: tab === item.key ? '#000000' : '#737373' }]}>
                  {item.label}
                </Text>
                {tab === item.key ? <View style={styles.tabLine} /> : null}
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.search}>
            <Ionicons name="search" size={16} color="#737373" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search stickers, GIFs, emojis…"
              placeholderTextColor="#737373"
              style={styles.searchInput}
            />
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {tab === 'recent' ? (
              <>
                <Text style={[styles.section, { color: theme.text }]}>Recent stickers</Text>
                {recentStickers.length ? (
                  <View style={styles.grid}>
                    {recentStickers.map((id) => {
                      const item = STICKERS.find((sticker) => sticker.id === id);
                      if (!item) return null;
                      return (
                        <StickerTile key={id} sticker={item} onPress={() => sendSticker(item)} />
                      );
                    })}
                  </View>
                ) : (
                  <Text style={styles.empty}>No stickers yet</Text>
                )}
                <Text style={[styles.section, { color: theme.text }]}>Recent GIFs</Text>
                {recentGifs.length ? (
                  <View style={styles.grid}>
                    {recentGifs.map((id) => {
                      const item = GIFS.find((gif) => gif.id === id);
                      if (!item) return null;
                      return <GifTile key={id} gif={item} onPress={() => sendGif(item)} />;
                    })}
                  </View>
                ) : (
                  <Text style={styles.empty}>No GIFs yet</Text>
                )}
                <Text style={[styles.section, { color: theme.text }]}>Recent emojis</Text>
                <View style={styles.emojiGrid}>
                  {recentEmojis.length ? (
                    recentEmojis.map((id) => {
                      const item = EMOJIS.find((emoji) => emoji.id === id);
                      if (!item) return null;
                      return (
                        <Pressable
                          key={id}
                          onPress={() => tapEmoji(item)}
                          style={styles.emojiCell}
                          accessibilityRole="button"
                          accessibilityLabel={item.name}>
                          <Text style={styles.emoji}>{item.emoji}</Text>
                        </Pressable>
                      );
                    })
                  ) : (
                    <Text style={styles.empty}>No emojis yet</Text>
                  )}
                </View>
              </>
            ) : null}

            {tab === 'stickers' ? (
              <>
                {packCards}
                <Chips items={STICKER_FILTERS} active={stickerFilter} onPick={setStickerFilter} />
                {favoriteStickers.length ? (
                  <>
                    <Text style={[styles.section, { color: theme.text }]}>Favorites</Text>
                    <View style={styles.grid}>
                      {favoriteStickers.map((id) => {
                        const item = STICKERS.find((sticker) => sticker.id === id);
                        if (!item) return null;
                        return <StickerTile key={id} sticker={item} onPress={() => sendSticker(item)} />;
                      })}
                    </View>
                  </>
                ) : null}
                <Text style={[styles.section, { color: theme.text }]}>
                  {stickerFilter === 'All' ? 'All stickers' : stickerFilter}
                </Text>
                {stickers.length ? (
                  <View style={styles.grid}>
                    {stickers.map((item) => (
                      <StickerTile
                        key={item.id}
                        sticker={item}
                        onPress={() => sendSticker(item)}
                        onLongPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setSheet({ kind: 'sticker', sticker: item });
                        }}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={styles.empty}>
                    {text ? `No results for “${query.trim()}”` : 'No stickers'}
                  </Text>
                )}
              </>
            ) : null}

            {tab === 'gifs' ? (
              <>
                <Chips items={GIF_FILTERS} active={gifFilter} onPick={setGifFilter} />
                {favoriteGifs.length ? (
                  <>
                    <Text style={[styles.section, { color: theme.text }]}>Favorites</Text>
                    <View style={styles.grid}>
                      {favoriteGifs.map((id) => {
                        const item = GIFS.find((gif) => gif.id === id);
                        if (!item) return null;
                        return <GifTile key={id} gif={item} onPress={() => sendGif(item)} />;
                      })}
                    </View>
                  </>
                ) : null}
                <Text style={[styles.section, { color: theme.text }]}>
                  {gifFilter === 'Trending' ? 'Trending now' : gifFilter}
                </Text>
                {gifs.length ? (
                  <View style={styles.grid}>
                    {gifs.map((item) => (
                      <GifTile
                        key={item.id}
                        gif={item}
                        onPress={() => sendGif(item)}
                        onLongPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          setSheet({ kind: 'gif', gif: item });
                        }}
                      />
                    ))}
                  </View>
                ) : (
                  <Text style={styles.empty}>
                    {text ? `No results for “${query.trim()}”` : 'No GIFs'}
                  </Text>
                )}
              </>
            ) : null}

            {tab === 'emojis' ? (
              <>
                <Chips items={EMOJI_FILTERS} active={emojiFilter} onPick={setEmojiFilter} />
                <View style={styles.emojiGrid}>
                  {emojis.map((item) => (
                    <Pressable
                      key={item.id}
                      onPress={() => tapEmoji(item)}
                      onLongPress={() => {
                        Haptics.selectionAsync().catch(() => {});
                        setSheet({ kind: 'emoji', emoji: item });
                      }}
                      style={styles.emojiCell}
                      accessibilityRole="button"
                      accessibilityLabel={item.name}>
                      <Text style={styles.emoji}>
                        {item.emoji}
                        {skinTones[item.id] ?? ''}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {!emojis.length ? (
                  <Text style={styles.empty}>{text ? `No results for “${query.trim()}”` : 'No emojis'}</Text>
                ) : null}
                <Text style={styles.hint}>
                  Tap puts the emoji in the field. Long-press sends it as a big emoji.
                </Text>
              </>
            ) : null}

            {tab === 'avatars' ? (
              <>
                <Text style={[styles.section, { color: theme.text }]}>Your avatar</Text>
                <View style={styles.grid}>
                  {AVATAR_POSES.map((pose) => (
                    <Pressable
                      key={pose.id}
                      onPress={() =>
                        onSendSticker({
                          id: `avatar-${pose.id}`,
                          name: pose.name,
                          glyph: pose.glyph,
                          packId: 'avatar',
                          packName: 'Avatar',
                          category: 'happy',
                          keywords: [pose.name],
                        })
                      }
                      style={[styles.stickerTile, { backgroundColor: pose.background }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Avatar ${pose.name}`}>
                      <Text style={styles.avatarGlyph}>{pose.glyph}</Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.avatarActions}>
                  <Pressable
                    onPress={onCreateAvatar}
                    style={[styles.avatarButton, { borderColor: theme.border }]}
                    accessibilityRole="button">
                    <Ionicons name="person-add-outline" size={18} color={theme.text} />
                    <Text style={[styles.avatarButtonText, { color: theme.text }]}>
                      {avatar ? 'Edit avatar' : 'Create avatar'}
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </ScrollView>

          {/* Long-press sheet */}
          <Modal visible={Boolean(sheet)} transparent animationType="fade" onRequestClose={() => setSheet(null)}>
            <Pressable style={styles.actionBackdrop} onPress={() => setSheet(null)} />
            <View style={[styles.actionSheet, { paddingBottom: insets.bottom + 8 }]}>
              {sheet?.kind === 'sticker' ? (
                <>
                  <SheetRow
                    label="Send"
                    icon="paper-plane-outline"
                    onPress={() => {
                      sendSticker(sheet.sticker);
                      setSheet(null);
                    }}
                  />
                  <SheetRow
                    label={
                      favoriteStickers.includes(sheet.sticker.id) ? 'Remove from favorites' : 'Add to favorites'
                    }
                    icon="star-outline"
                    onPress={() => {
                      toggleFavorite('sticker', sheet.sticker.id);
                      setSheet(null);
                    }}
                  />
                  <SheetRow
                    label="View pack"
                    icon="albums-outline"
                    onPress={() => {
                      const packId = sheet.sticker.packId;
                      setSheet(null);
                      onOpenPack(packId);
                    }}
                  />
                  <SheetRow label="Report" icon="flag-outline" onPress={() => setSheet(null)} />
                </>
              ) : null}
              {sheet?.kind === 'gif' ? (
                <>
                  <SheetRow
                    label="Send"
                    icon="paper-plane-outline"
                    onPress={() => {
                      sendGif(sheet.gif);
                      setSheet(null);
                    }}
                  />
                  <SheetRow
                    label={favoriteGifs.includes(sheet.gif.id) ? 'Remove from favorites' : 'Favorite'}
                    icon="star-outline"
                    onPress={() => {
                      toggleFavorite('gif', sheet.gif.id);
                      setSheet(null);
                    }}
                  />
                  <SheetRow label="Share" icon="share-outline" onPress={() => setSheet(null)} />
                  <SheetRow label="Report" icon="flag-outline" onPress={() => setSheet(null)} />
                </>
              ) : null}
              {sheet?.kind === 'emoji' ? (
                <>
                  <Text style={styles.sheetTitle}>
                    {sheet.emoji.emoji} {sheet.emoji.name}
                  </Text>
                  <SheetRow
                    label="Send as big emoji"
                    icon="paper-plane-outline"
                    onPress={() => {
                      onSendEmoji(sheet.emoji.emoji);
                      setSheet(null);
                      onClose();
                    }}
                  />
                  <SheetRow
                    label="Insert in message"
                    icon="text-outline"
                    onPress={() => {
                      tapEmoji(sheet.emoji);
                      setSheet(null);
                    }}
                  />
                  <View style={styles.tones}>
                    <Text style={styles.tonesLabel}>Skin tone</Text>
                    {SKIN_TONES.map((tone) => (
                      <Pressable
                        key={tone}
                        onPress={() => {
                          setSkinTone(sheet.emoji.id, tone);
                          setSheet(null);
                        }}
                        style={styles.toneButton}
                        accessibilityRole="button"
                        accessibilityLabel={`Skin tone ${tone}`}>
                        <Text style={styles.tone}>{tone}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}
            </View>
          </Modal>
        </View>
      </View>
    </Modal>
  );
}

function Chips({
  items,
  active,
  onPick,
}: {
  items: readonly string[];
  active: string;
  onPick: (item: string) => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {items.map((item) => {
        const on = item === active;
        return (
          <Pressable
            key={item}
            onPress={() => onPick(item)}
            style={[
              styles.chip,
              { backgroundColor: on ? '#000000' : '#EFEFEF', borderColor: on ? '#000000' : '#DBDBDB' },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${item} filter`}>
            <Text style={{ color: on ? '#FFFFFF' : theme.text, fontSize: 13, fontWeight: '600' }}>
              {item}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function StickerTile({
  sticker,
  onPress,
  onLongPress,
}: {
  sticker: Sticker;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={320}
      style={styles.stickerTile}
      accessibilityRole="button"
      accessibilityLabel={`${sticker.name} sticker`}>
      <Text style={styles.stickerGlyph}>{sticker.glyph}</Text>
    </Pressable>
  );
}

function GifTile({ gif, onPress, onLongPress }: { gif: Gif; onPress: () => void; onLongPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={320}
      style={styles.gifTile}
      accessibilityRole="button"
      accessibilityLabel={`${gif.title} GIF`}>
      <Image source={{ uri: gif.previewUrl }} style={StyleSheet.absoluteFill} />
      <View style={styles.gifBadge}>
        <Text style={styles.gifBadgeText}>GIF</Text>
      </View>
      <Text style={styles.gifTitle} numberOfLines={1}>
        {gif.title}
      </Text>
    </Pressable>
  );
}

function SheetRow({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.sheetRow} accessibilityRole="button">
      <Ionicons name={icon} size={20} color="#000000" />
      <Text style={styles.sheetRowText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { height: '58%', borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  grabber: { width: 38, height: 4, borderRadius: 2, backgroundColor: '#DBDBDB', alignSelf: 'center', marginTop: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 6 },
  title: { flex: 1, fontSize: 16, fontWeight: '700' },
  close: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  tabsBar: { height: 50, flexGrow: 0 },
  tabs: { paddingHorizontal: 8, gap: 4, alignItems: 'center' },
  tab: { paddingHorizontal: 12, height: 40, justifyContent: 'center', alignItems: 'center' },
  tabText: { fontSize: 14, fontWeight: '700' },
  tabLine: { height: 2, backgroundColor: '#000000', width: '100%', marginTop: 6, borderRadius: 1 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 8,
    backgroundColor: '#EFEFEF',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 15, color: '#000000' },
  body: { paddingHorizontal: 16, paddingBottom: 24 },
  section: { fontSize: 14, fontWeight: '700', marginTop: 12, marginBottom: 8 },
  chips: { gap: 8, paddingVertical: 8 },
  chip: { paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stickerTile: {
    width: 80,
    height: 80,
    borderRadius: 14,
    backgroundColor: '#F5F5F5',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickerGlyph: { fontSize: 44 },
  avatarGlyph: { fontSize: 44 },
  gifTile: { width: 120, height: 120, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000000' },
  gifBadge: { position: 'absolute', top: 6, left: 6, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  gifBadgeText: { color: '#FFFFFF', fontSize: 9, fontWeight: '800' },
  gifTitle: { position: 'absolute', bottom: 0, left: 0, right: 0, color: '#FFFFFF', fontSize: 11, padding: 6, backgroundColor: 'rgba(0,0,0,0.35)' },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  emojiCell: { width: '12.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontSize: 32 },
  empty: { fontSize: 13, color: '#737373', paddingVertical: 12 },
  hint: { fontSize: 12, color: '#737373', marginTop: 10 },
  packRow: { gap: 10, paddingBottom: 8 },
  packCard: { width: 116, borderRadius: 12, borderWidth: 1, padding: 10, gap: 2, backgroundColor: '#FFFFFF' },
  packCover: { fontSize: 30 },
  packName: { fontSize: 12, fontWeight: '700' },
  packMeta: { fontSize: 10 },
  avatarActions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  avatarButton: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 10, borderWidth: 1, paddingHorizontal: 14 },
  avatarButtonText: { fontSize: 14, fontWeight: '600' },
  actionBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  actionSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 10 },
  actionRow: {},
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 18 },
  sheetRowText: { fontSize: 15, color: '#000000' },
  sheetTitle: { fontSize: 15, fontWeight: '700', color: '#000000', paddingHorizontal: 18, paddingVertical: 8 },
  tones: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 10 },
  tonesLabel: { fontSize: 12, color: '#737373' },
  toneButton: { width: 34, height: 34, borderRadius: 8, backgroundColor: '#F5F5F5', alignItems: 'center', justifyContent: 'center' },
  tone: { fontSize: 20 },
});
