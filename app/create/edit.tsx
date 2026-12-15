/**
 * Edit step — /create/edit (esogram://create/edit)
 *
 * Back  -> /create/select (selection is still in the store)
 * Next  -> /create/caption
 * Draft -> store.createStore.saveDraft() (AsyncStorage) then /profile
 *
 * Filters are drawn as a translucent overlay and the sliders are overlays too,
 * so the preview updates on every change without re-encoding the file.
 */
import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { useCreateStore, type CreateMedia } from '@/store/createStore';
import { FilterOverlay } from '@/components/filters/FilteredLayer';
import { FilterTray } from '@/components/filters/FilterTray';
import { IntensitySlider } from '@/components/filters/IntensitySlider';
import { FILTER_SAMPLE_MEDIA } from '@/config/filters';
import { filterStyle, scaleParams } from '@/lib/filters';
import { useFilterStore } from '@/store/filterStore';
import { CreateMediaView } from '@/components/create/CreateMediaView';
import { CreateHeader, VerticalSlider } from '@/components/create/ui';
import { PhotoOverlay, type PhotoOverlayItem } from '@/components/create/PhotoOverlay';
import { Notice, PrimaryButton, Sheet, useNotice } from '@/components/profile/ui';
import { go, goBack, goReplace } from '@/utils/navigation';
import { useProfileStore } from '@/store/profileStore';

// Sticker groups. Each sticker is one emoji, laid on the photo like text.
const STICKER_GROUPS: { label: string; items: string[] }[] = [
  { label: 'Faces & moods', items: ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','😉','😊','😇','🥰','😍','🤩','😘','😗','☺️','😚','😙','🥲','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🫢','🫣','🤫','🤔','🫡','🤐','🤨','😐','😑','😶','🫥','😶‍🌫️','😏','😒','🙄','😬','😮‍💨','🤥','🫨','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🤧','🥵','🥶','🥴','😵','🤯','🥳','🥸','😎','🤓','🧐','😭','😢','🥺','😩','😫','😤','😠','😡','🤬','😱','😨','😰','😥','😓','🫠','🫶'] },
  { label: 'Hands & people', items: ['👋','🤚','🖐️','✋','🖖','🫱','🫲','🫳','🫴','👌','🤌','🤏','✌️','🤞','🫰','🤟','🤘','🤙','👈','👉','👆','🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','🫶','👐','🤲','🤝','🙏','✍️','💅','🤳','💪','🦾','🦿','🦵','🦶','👂','🦻','👃','🧠','🫀','🫁','🦷','🦴','👀','👁️','👅','👄','🫦','👶','🧒','👦','👧','🧑','👨','👩','🧔','👱','👴','👵','🙋','🙆','🙅','💁','🙇','🤦','🤷','🧏','🧍','🧎','🏃','💃','🕺'] },
  { label: 'Hearts & love', items: ['❤️','🧡','💛','💚','💙','💜','🖤','🩶','🤍','🤎','💔','❤️‍🔥','❤️‍🩹','❣️','💕','💞','💓','💗','💖','💘','💝','💟','♥️','💌','💋','💍','💎','🫶','💑','💏'] },
  { label: 'Animals & nature', items: ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐻‍❄️','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🙈','🙉','🙊','🐔','🐧','🐦','🦆','🦅','🦉','🦇','🐺','🐗','🐴','🦄','🐝','🪱','🦋','🐌','🐞','🐜','🪰','🪲','🦟','🦗','🕷️','🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦞','🦀','🐡','🐠','🐟','🐬','🐳','🦈','🐊','🐅','🐆','🦓','🦍','🦧','🐘','🦛','🦏','🐪','🐫','🦒','🦘','🦬','🐄','🐎','🐖','🐑','🐐','🦌','🐕','🐈','🐓','🦃','🦚','🦜','🦢','🪿','🦩','🕊️','🐇','🦝','🦨','🦡','🦦','🦥','🐁','🐀','🐿️','🦔','🌵','🎄','🌲','🌳','🌴','🪵','🌱','🌿','☘️','🍀','🎍','🪴','🎋','🍃','🍂','🍁','🍄','🌾','💐','🌷','🌹','🥀','🪻','🪷','🌺','🌸','🌼','🌻','🌞','🌝','🌛','🌜','🌚','🌕','🌙','⭐','🌟','✨','⚡','☄️','💥','🔥','🌪️','🌈','☀️','🌤️','⛅','🌧️','⛈️','❄️','☃️','🌊'] },
  { label: 'Food & drink', items: ['🍏','🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🍆','🥑','🥦','🥬','🥒','🌶️','🫑','🌽','🥕','🫒','🧄','🧅','🥔','🍠','🫘','🥐','🥯','🍞','🥖','🥨','🧀','🥚','🍳','🧈','🥞','🧇','🥓','🥩','🍗','🍖','🌭','🍔','🍟','🍕','🫓','🥪','🥙','🧆','🌮','🌯','🫔','🥗','🥘','🫕','🥫','🍝','🍜','🍲','🍛','🍣','🍱','🥟','🦪','🍤','🍙','🍚','🍘','🍥','🥠','🥮','🍢','🍡','🍧','🍨','🍦','🥧','🧁','🍰','🎂','🍮','🍭','🍬','🍫','🍿','🍩','🍪','🌰','🥜','🍯','🥛','🍼','☕','🫖','🍵','🧃','🥤','🧋','🫗','🍶','🍺','🍻','🥂','🍷','🥃','🍸','🍹','🧉','🍾'] },
  { label: 'Travel & places', items: ['🌍','🌎','🌏','🌐','🗺️','🧭','🏔️','⛰️','🌋','🗻','🏕️','🏖️','🏜️','🏝️','🏞️','🏟️','🏛️','🏗️','🧱','🛖','🏘️','🏚️','🏠','🏡','🏢','🏣','🏤','🏥','🏦','🏨','🏩','🏪','🏫','🏬','🏭','🏯','🏰','💒','🗼','🗽','⛪','🕌','🛕','🕍','⛩️','🕋','⛲','⛺','🌁','🌃','🏙️','🌄','🌅','🌆','🌇','🌉','♨️','🎠','🛝','🎡','🎢','💈','🎪','🚂','🚃','🚄','🚅','🚆','🚇','🚈','🚉','✈️','🛫','🛬','🛩️','💺','🚁','🚀','🛸','🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🛵','🏍️','🛺','🚲','🛴','🛹','⛵','🚤','🛥️','🛳️','🚢','⚓'] },
  { label: 'Activities & sports', items: ['⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🥏','🎱','🪀','🏓','🏸','🏒','🏑','🥍','🏏','🪃','🥅','⛳','🪁','🏹','🎣','🤿','🥊','🥋','🎽','🛹','🛼','🛷','⛸️','🥌','🎿','⛷️','🏂','🏋️','🤼','🤸','⛹️','🤺','🏇','🧘','🏄','🏊','🤽','🚣','🧗','🚴','🚵','🎯','🪂','🎮','🕹️','🎲','♟️','🎭','🎨','🧵','🪡','🧶','🎼','🎤','🎧','🎹','🥁','🎷','🎺','🪗','🎸','🪕','🎻','🪇','🪈','🎬','🎥','📸','📷','🎞️','🎟️','🎫'] },
  { label: 'Objects & style', items: ['⌚','📱','💻','⌨️','🖥️','🖨️','🖱️','🖲️','💽','💾','💿','📀','📼','📷','📹','🎥','📞','☎️','📟','📠','🔋','🪫','🔌','💡','🔦','🕯️','🪔','🧯','🛢️','🛍️','🛒','🎁','🎀','🎊','🎉','🎈','🎂','🎄','🎃','🎗️','🎟️','🎫','🪄','🪅','🪩','🧸','🪆','🖼️','🪞','🪟','🛏️','🛋️','🪑','🚪','🪜','🧳','🌂','☂️','🧵','🪡','🧶','👓','🕶️','🥽','🥼','🦺','👔','👕','👖','🧣','🧤','🧥','🧦','👗','👘','🥻','🩱','🩲','🩳','👙','👚','👜','👛','👝','🎒','👞','👟','🥾','🥿','👠','👡','🩰','👢','👑','💍','💄','💅','💎'] },
  { label: 'Symbols & signs', items: ['❤️','💯','💢','💬','🗯️','💭','💤','💫','🌀','♠️','♥️','♦️','♣️','🃏','🀄','🎴','🔇','🔈','🔉','🔊','📢','📣','📯','🔔','🔕','🎵','🎶','💹','🏧','🚮','🚰','♿','🚹','🚺','🚻','🚼','🚾','🛂','🛃','🛄','🛅','⚠️','🚸','⛔','🚫','🚳','🚭','🚯','🚱','🚷','📵','🔞','☢️','☣️','⬆️','↗️','➡️','↘️','⬇️','↙️','⬅️','↖️','↕️','↔️','↩️','↪️','⤴️','⤵️','🔃','🔄','🔙','🔚','🔛','🔜','🔝','🟢','🟡','🟠','🔴','🟣','⚫','⚪','🟤','🔵','🟧','🟨','🟩','🟦','🟪','⬛','⬜','🟥','🟫','✨','🌟','⭐','💥','🔥','⚡','🌈','🎯','✅','☑️','✔️','❌','❎','➕','➖','➗','✖️','♾️','💲','©️','®️','™️','#️⃣','*️⃣','0️⃣','1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣'] },
];

let overlayCount = 0;

/** One id per overlay, so two fast taps never share an id. */
function nextOverlayId(kind: 'text' | 'sticker'): string {
  overlayCount += 1;
  return `${kind}-${Date.now()}-${overlayCount}`;
}

const CROPS: { label: string; ratio: number }[] = [
  // Zero keeps the original aspect ratio.
  { label: 'Portrait 4:5', ratio: 4 / 5 },
  { label: 'Square 1:1', ratio: 1 },
  { label: 'Landscape 16:9', ratio: 16 / 9 },
  { label: 'Original', ratio: 0 },
];

/**
 * An edit of a post that already exists starts at the caption page: the photo
 * is on the server, so there is nothing to pick. Old /create/edit?postId links
 * come here too, so they never land on the empty picker.
 */
export default function CreateEditScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  if (params.postId) {
    return (
      <Redirect
        href={`/create/caption?postId=${encodeURIComponent(String(params.postId))}` as never}
      />
    );
  }
  return <CreateEditBody />;
}

function CreateEditBody() {
  const theme = useTheme();
  const { height, mediaWidth, gutter } = useLayout();
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string; intensity?: string; uri?: string }>();
  const me = useProfileStore((state) => state.me);

  // The filter tray shares one store with stories and reels.
  const postFilters = useFilterStore((state) => state.postFilters);
  const selectedFilterId = useFilterStore((state) => state.selectedFilter);
  const filterIntensity = useFilterStore((state) => state.intensity);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setFilterIntensity = useFilterStore((state) => state.setIntensity);
  const activeFilter = postFilters.find((item) => item.id === selectedFilterId) ?? postFilters[0];
  const postParams = scaleParams(
    activeFilter?.params ?? {
      brightness: 1,
      contrast: 1,
      saturation: 1,
      warmth: 0,
      vignette: 0,
      grain: 0,
      fade: 0,
      sepia: 0,
      grayscale: 0,
      tintColor: '#FFFFFF',
      tintIntensity: 0,
    },
    filterIntensity
  );

  useEffect(() => {
    if (typeof params.filter !== 'string' || !params.filter) return;
    const value = Number(params.intensity);
    applyFilter(params.filter, Number.isFinite(value) ? value : 1);
  }, [applyFilter, params.filter, params.intensity]);
  const media = useCreateStore((state) => state.media);
  const activeIndex = useCreateStore((state) => state.activeIndex);
  const adjustments = useCreateStore((state) => state.adjustments);
  const setActiveIndex = useCreateStore((state) => state.setActiveIndex);
  const setFilter = useCreateStore((state) => state.setFilter);
  const setAdjustment = useCreateStore((state) => state.setAdjustment);
  const resetAdjustments = useCreateStore((state) => state.resetAdjustments);
  const applyEditsToAll = useCreateStore((state) => state.applyEditsToAll);
  const saveDraft = useCreateStore((state) => state.saveDraft);
  const { notice, show } = useNotice();

  const [toolsTab, setToolsTab] = useState<'filter' | 'edit'>('filter');
  const setPhotoGeometry = useCreateStore((state) => state.setPhotoGeometry);
  const [texts, setTexts] = useState<PhotoOverlayItem[]>([]);
  const [stickers, setStickers] = useState<PhotoOverlayItem[]>([]);
  const [textSheet, setTextSheet] = useState(false);
  const [stickerSheet, setStickerSheet] = useState(false);
  const [stickerSearch, setStickerSearch] = useState('');
  const [cropSheet, setCropSheet] = useState(false);
  const [draftText, setDraftText] = useState('');
  // The text being written again after a tap, and the box the finger picked.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const current = media[activeIndex];
  const cropRatio = current?.cropRatio ?? 0;
  const rotation = current?.rotation ?? 0;
  const turned = rotation % 180 !== 0;
  const fileRatio = current?.width && current.height ? current.width / current.height : 4 / 5;
  const frameRatio = cropRatio || (turned ? 1 / fileRatio : fileRatio);
  const previewHeight = Math.min(height * 0.48, mediaWidth / frameRatio);
  const previewWidth = Math.min(mediaWidth, previewHeight * frameRatio);

  const brightnessOverlay = useMemo(() => {
    const value = adjustments.brightness;
    if (!value) return null;
    return value > 0 ? `rgba(255,255,255,${(value / 100) * 0.45})` : `rgba(0,0,0,${(-value / 100) * 0.55})`;
  }, [adjustments.brightness]);

  const warmthOverlay = adjustments.warmth
    ? adjustments.warmth > 0
      ? `rgba(255,150,60,${(adjustments.warmth / 100) * 0.3})`
      : `rgba(80,160,255,${(-adjustments.warmth / 100) * 0.3})`
    : null;

  const vignette = adjustments.vignette > 0 ? `rgba(0,0,0,${(adjustments.vignette / 100) * 0.55})` : null;

  if (!current) {
    return (
      <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
        <CreateHeader title="Edit" onBack={() => goBack('/create/select')} />
        <View style={styles.empty}>
          <Text style={{ color: theme.textMuted }}>Pick a photo first.</Text>
          <PrimaryButton label="Choose photo" onPress={() => go('/create/post/picker')} />
        </View>
      </SafeAreaView>
    );
  }

  // A video post has its own page: cover, sound, filters and trim.
  if (current.type === 'video') {
    return (
      <VideoEditBody
        current={current}
        theme={theme}
        gutter={gutter}
        mediaWidth={mediaWidth}
        onCancel={() => goBack('/create/post/picker')}
        onNext={() => router.push('/create/caption')}
      />
    );
  }

  const patchText = (id: string, patch: Partial<Pick<PhotoOverlayItem, 'x' | 'y' | 'scale'>>) =>
    setTexts((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const patchSticker = (id: string, patch: Partial<Pick<PhotoOverlayItem, 'x' | 'y' | 'scale'>>) =>
    setStickers((list) => list.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  /** A tap on a word opens it again, with its own words in the field. */
  const editText = (id: string) => {
    const found = texts.find((item) => item.id === id);
    if (!found) return;
    setSelectedId(id);
    setEditingId(id);
    setDraftText(found.text);
    setTextSheet(true);
  };

  const closeTextSheet = () => {
    setTextSheet(false);
    setEditingId(null);
    setDraftText('');
  };

  /** The selected word or sticker, or null when nothing is picked. */
  const selectedText = texts.find((item) => item.id === selectedId) ?? null;
  const selectedSticker = stickers.find((item) => item.id === selectedId) ?? null;

  /** Remove the picked word or sticker from the photo. */
  const deleteSelected = () => {
    if (!selectedId) return;
    setTexts((list) => list.filter((item) => item.id !== selectedId));
    setStickers((list) => list.filter((item) => item.id !== selectedId));
    if (editingId === selectedId) closeTextSheet();
    setSelectedId(null);
  };

  const addText = () => {
    const value = draftText.trim();
    if (!value) return;
    if (editingId) {
      setTexts((list) => list.map((item) => (item.id === editingId ? { ...item, text: value } : item)));
    } else {
      const id = nextOverlayId('text');
      setTexts((list) => [
        ...list,
        { id, text: value, x: 0.12, y: 0.18 + Math.min(list.length, 5) * 0.1, scale: 1 },
      ]);
      setSelectedId(id);
    }
    setDraftText('');
    setEditingId(null);
    setTextSheet(false);
  };

  const saveDraftAndLeave = () => {
    saveDraft();
    show('Saved to Drafts');
    setTimeout(() => goReplace(`/profile/${me}`), 700);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top', 'bottom']}>
      <View style={{ width: mediaWidth, alignSelf: 'center', flex: 1 }}>
      <CreateHeader
        title="Edit"
        onBack={() => goBack('/create/select')}
        right={
          <Pressable
            onPress={() => router.push('/create/caption')}
            style={styles.headerAction}
            accessibilityRole="button"
            accessibilityLabel="Next">
            <Text style={[styles.headerActionText, { color: theme.accent }]}>Next</Text>
          </Pressable>
        }
      />

      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        {/* Preview with filter tint, slider overlays, text and stickers */}
        <View style={[styles.previewWrap, { width: previewWidth, height: previewHeight, backgroundColor: theme.mediaBackground }]}>
          <View style={[styles.imageLayer, filterStyle(postParams), {
            width: turned ? previewHeight : previewWidth,
            height: turned ? previewWidth : previewHeight,
            transform: [{ rotate: `${rotation}deg` }],
          }]}>
            <CreateMediaView asset={current} />
          </View>
          {current.type === 'image' ? <FilterOverlay params={postParams} /> : null}
          {brightnessOverlay ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: brightnessOverlay }]} />
          ) : null}
          {warmthOverlay ? (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: warmthOverlay }]} />
          ) : null}
          {vignette ? (
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { borderWidth: 26, borderColor: vignette, borderRadius: 4 }]}
            />
          ) : null}

          {/* A tap on the photo clears the selection. */}
          {current.type === 'image' ? <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSelectedId(null)}
            accessibilityLabel="Photo"
          /> : null}
          {texts.map((item) => (
            <PhotoOverlay
              key={item.id}
              item={item}
              width={previewWidth}
              height={previewHeight}
              fontSize={22}
              selected={selectedId === item.id}
              onSelect={setSelectedId}
              onTap={editText}
              onChange={patchText}
            />
          ))}
          {stickers.map((item) => (
            <PhotoOverlay
              key={item.id}
              item={item}
              width={previewWidth}
              height={previewHeight}
              fontSize={34}
              selected={selectedId === item.id}
              onSelect={setSelectedId}
              onTap={setSelectedId}
              onChange={patchSticker}
            />
          ))}

          {selectedText || selectedSticker ? (
            <Pressable
              onPress={deleteSelected}
              style={[styles.deleteBadge, { backgroundColor: theme.background, borderColor: theme.border }]}
              accessibilityRole="button"
              accessibilityLabel={selectedText ? 'Delete text' : 'Delete sticker'}>
              <Ionicons name="trash-outline" size={18} color="#E5484D" />
            </Pressable>
          ) : null}

          {media.length > 1 ? (
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {activeIndex + 1}/{media.length}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Swipe between carousel photos: the edit belongs to the open one */}
        {media.length > 1 ? (
          <FlatList
            horizontal
            data={media}
            keyExtractor={(item) => item.uri}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: gutter, gap: 8, paddingVertical: 10 }}
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => setActiveIndex(index)}
                style={[styles.thumb, { borderColor: index === activeIndex ? theme.accent : theme.border }]}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${item.type === 'video' ? 'video' : 'photo'} ${index + 1}`}>
                <CreateMediaView asset={item} />
              </Pressable>
            )}
          />
        ) : null}

        {/* Video playback uses the native controls above. Photo tools are per slide. */}
        {current.type === 'image' ? <>
        {/* Two pill tabs: Filters and Adjust. The filter strip is under both. */}
        <View style={{ paddingHorizontal: gutter, paddingTop: 12 }}>
          <View style={[styles.segment, { backgroundColor: theme.surface }]}>
            {(['filter', 'edit'] as const).map((item) => (
              <Pressable
                key={item}
                onPress={() => setToolsTab(item)}
                style={[styles.segmentItem, toolsTab === item ? { backgroundColor: theme.accent } : null]}
                accessibilityRole="tab"
                accessibilityState={{ selected: toolsTab === item }}>
                <Text style={[styles.segmentText, { color: toolsTab === item ? '#FFFFFF' : theme.textMuted }]}>
                  {item === 'filter' ? 'Filters' : 'Adjust'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {toolsTab === 'edit' ? (
          <View style={{ paddingHorizontal: gutter, paddingTop: 10 }}>
            <View style={styles.adjustHead}>
              <Text style={[styles.adjustTitle, { color: theme.text }]}>Adjust</Text>
              <Pressable
                onPress={resetAdjustments}
                style={styles.reset}
                accessibilityRole="button"
                accessibilityLabel="Reset adjustments">
                <Ionicons name="refresh" size={15} color={theme.accent} />
                <Text style={[styles.resetText, { color: theme.accent }]}>Reset</Text>
              </Pressable>
            </View>
            <View style={styles.adjustRow}>
              <VerticalSlider label="Brightness" icon="sunny-outline" value={adjustments.brightness} onChange={(v) => setAdjustment('brightness', v)} />
              <VerticalSlider label="Contrast" icon="contrast-outline" value={adjustments.contrast} onChange={(v) => setAdjustment('contrast', v)} />
              <VerticalSlider label="Structure" icon="aperture-outline" value={adjustments.structure} onChange={(v) => setAdjustment('structure', v)} />
              <VerticalSlider label="Warmth" icon="thermometer-outline" value={adjustments.warmth} onChange={(v) => setAdjustment('warmth', v)} />
              <VerticalSlider label="Saturation" icon="water-outline" value={adjustments.saturation} onChange={(v) => setAdjustment('saturation', v)} />
              <VerticalSlider label="Highlights" icon="sunny" value={adjustments.highlights} onChange={(v) => setAdjustment('highlights', v)} />
              <VerticalSlider label="Shadows" icon="moon-outline" value={adjustments.shadows} onChange={(v) => setAdjustment('shadows', v)} />
            </View>
          </View>
        ) : activeFilter && activeFilter.id !== 'original' ? (
          <View style={{ paddingHorizontal: gutter, paddingTop: 8 }}>
            <IntensitySlider value={filterIntensity} onChange={setFilterIntensity} surface="post" />
          </View>
        ) : null}

        <FilterTray
          filters={postFilters}
          selectedId={activeFilter?.id ?? 'original'}
          intensity={filterIntensity}
          thumbUri={current.uri || FILTER_SAMPLE_MEDIA}
          surface="post"
          onSelect={(item) => {
            applyFilter(item.id);
            setFilter(item.name);
          }}
          onLongPress={(item) => void useFilterStore.getState().toggleFavorite(item.id)}
          onCreate={() => go(`/filters/create?uri=${encodeURIComponent(current.uri || FILTER_SAMPLE_MEDIA)}`)}
        />

        {(activeFilter?.id !== 'original' || Object.values(adjustments).some(Boolean) || texts.length > 0 || stickers.length > 0) ? (
          <Text style={{ color: theme.textMuted, paddingHorizontal: gutter, marginTop: 8 }}>
            Filters, adjustments, text and stickers are preview only.
          </Text>
        ) : null}

        {/* Bottom tools */}
        <View style={styles.toolsRow}>
          <Tool icon="crop-outline" label="Crop" onPress={() => setCropSheet(true)} />
          <Tool icon="refresh-outline" label="Rotate" onPress={() => setPhotoGeometry({ rotation: (rotation + 90) % 360 })} />
          <Tool icon="options-outline" label="Adjust" onPress={() => setToolsTab('edit')} />
          <Tool
            icon="text-outline"
            label="Text"
            onPress={() => {
              setEditingId(null);
              setDraftText('');
              setTextSheet(true);
            }}
          />
          <Tool icon="happy-outline" label="Sticker" onPress={() => setStickerSheet(true)} />
        </View>

        </> : null}
        <View style={{ paddingHorizontal: gutter }}>
          {current.type === 'image' && (selectedText || selectedSticker) ? (
            <PrimaryButton
              label={selectedText ? 'Delete text' : 'Delete sticker'}
              variant="secondary"
              onPress={deleteSelected}
            />
          ) : null}

          {current.type === 'image' && media.filter((item) => item.type === 'image').length > 1 ? (
            <>
              <PrimaryButton
                label="Apply to all photos"
                variant="secondary"
                onPress={() => {
                  applyEditsToAll();
                  show('Edits applied to all photos');
                }}
              />
              <View style={{ height: 8 }} />
            </>
          ) : null}
          <PrimaryButton label="Save as draft" variant="secondary" onPress={saveDraftAndLeave} />
        </View>
      </ScrollView>

      {/* Text overlay. Sheet lifts the field above the keyboard. */}
      <Sheet
        visible={textSheet}
        onClose={closeTextSheet}
        title={editingId ? 'Edit text' : 'Add text'}>
        <TextInput
          value={draftText}
          onChangeText={setDraftText}
          placeholder="Type something…"
          placeholderTextColor={theme.textMuted}
          style={[styles.textInput, { color: theme.text, borderColor: theme.border }]}
          autoFocus
          onSubmitEditing={addText}
          returnKeyType="done"
        />
        <PrimaryButton label={editingId ? 'Save text' : 'Add text'} onPress={addText} />
        {editingId ? (
          <>
            <View style={{ height: 8 }} />
            <PrimaryButton
              label="Delete text"
              variant="ghost"
              onPress={() => {
                const id = editingId;
                setTexts((list) => list.filter((item) => item.id !== id));
                setSelectedId(null);
                closeTextSheet();
              }}
            />
          </>
        ) : null}
      </Sheet>

      <Sheet visible={stickerSheet} onClose={() => { setStickerSheet(false); setStickerSearch(''); }} title="Stickers & Emoji">
        <TextInput
          value={stickerSearch}
          onChangeText={setStickerSearch}
          placeholder="Search emoji and stickers"
          placeholderTextColor={theme.textMuted}
          style={[styles.stickerSearch, { color: theme.text, borderColor: theme.border, backgroundColor: theme.surface }]}
          autoCorrect={false}
          accessibilityLabel="Search emoji and stickers"
        />
        {STICKER_GROUPS.filter((group) => !stickerSearch.trim() || group.label.toLowerCase().includes(stickerSearch.trim().toLowerCase()) || group.items.some((emoji) => emoji.includes(stickerSearch.trim()))).map((group) => (
          <View key={group.label} style={{ paddingBottom: 6 }}>
            <Text style={[styles.stickerGroupLabel, { color: theme.textMuted }]}>{group.label}</Text>
            <View style={styles.stickerGrid}>
              {group.items.filter((emoji) => !stickerSearch.trim() || emoji.includes(stickerSearch.trim()) || group.label.toLowerCase().includes(stickerSearch.trim().toLowerCase())).map((sticker) => (
                <Pressable
                  key={sticker}
                  onPress={() => {
                    const id = nextOverlayId('sticker');
                    setStickers((list) => [
                      ...list,
                      { id, text: sticker, x: 0.15, y: 0.55 + Math.min(list.length, 4) * 0.08, scale: 1 },
                    ]);
                    setSelectedId(id);
                    setStickerSheet(false);
                    setStickerSearch('');
                  }}
                  style={styles.stickerButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${sticker}`}>
                  <Text style={styles.sticker}>{sticker}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </Sheet>

      <Sheet visible={cropSheet} onClose={() => setCropSheet(false)} title="Crop">
        {CROPS.map((item) => (
          <Pressable
            key={item.label}
            onPress={() => {
              setPhotoGeometry({ cropRatio: item.ratio });
              setCropSheet(false);
            }}
            style={[styles.cropRow, { borderBottomColor: theme.border }]}
            accessibilityRole="button">
            <Text style={{ color: theme.text, fontSize: 15 }}>{item.label}</Text>
            {cropRatio === item.ratio ? <Ionicons name="checkmark" size={20} color={theme.accent} /> : null}
          </Pressable>
        ))}
      </Sheet>

      <Notice message={notice} />
      </View>
    </SafeAreaView>
  );
}

/** 7 -> 00:07. */
function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// The video editor is dark, as in the brief, whatever the app theme is.
const VIDEO = { background: '#141416', card: '#1F1F22', text: '#FFFFFF', muted: '#9A9A9E', blue: '#0A84FF', green: '#34C759', yellow: '#FFD60A' };

/**
 * The video post editor: a preview with a play button, the cover stills, the
 * sound switch, the filter strip and the yellow trim window. A photo post keeps
 * the Filters + Adjust page.
 */
function VideoEditBody({
  current,
  gutter,
  mediaWidth,
  onCancel,
  onNext,
}: {
  current: CreateMedia;
  theme: ReturnType<typeof useTheme>;
  gutter: number;
  mediaWidth: number;
  onCancel: () => void;
  onNext: () => void;
}) {
  const clip = Math.max(1, Number(current.duration) || 15);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const focused = useIsFocused();
  const [trim, setTrim] = useState({ start: 0, end: clip });
  const [cover, setCover] = useState(0);
  const [frames, setFrames] = useState<string[]>([]);
  const [now, setNow] = useState(0);

  const postFilters = useFilterStore((state) => state.postFilters);
  const selectedFilterId = useFilterStore((state) => state.selectedFilter);
  const applyFilter = useFilterStore((state) => state.applyFilter);
  const setFilter = useCreateStore((state) => state.setFilter);
  const music = useCreateStore((state) => state.music);
  const videoVolume = useCreateStore((state) => state.videoVolume);
  const musicVolume = useCreateStore((state) => state.musicVolume);
  const setVideoVolume = useCreateStore((state) => state.setVideoVolume);
  const setMusicVolume = useCreateStore((state) => state.setMusicVolume);
  const activeFilter = postFilters.find((item) => item.id === selectedFilterId) ?? postFilters[0];

  const player = useVideoPlayer(current.uri, (instance) => {
    instance.loop = true;
    instance.muted = false;
  });

  useEffect(() => {
    player.muted = muted || videoVolume <= 0;
    player.volume = Math.max(0, Math.min(1, videoVolume));
  }, [muted, player, videoVolume]);

  useEffect(() => {
    try {
      if (focused && !paused) player.play();
      else player.pause();
    } catch {
      // The editor may be closing; expo-video owns the release.
    }
  }, [focused, paused, player]);

  // Play only the kept window, and keep the clock on screen.
  useEffect(() => {
    const tick = setInterval(() => {
      const end = trim.end || clip;
      if (focused && !paused && player.currentTime >= end - 0.05) player.currentTime = trim.start;
      setNow(player.currentTime);
    }, 200);
    return () => clearInterval(tick);
  }, [clip, focused, paused, player, trim]);

  // Cover stills: real frames on a phone, the poster in the browser.
  useEffect(() => {
    let alive = true;
    const poster = current.thumbnail ?? current.uri;
    if (Platform.OS === 'web') {
      setFrames(Array.from({ length: 6 }, () => poster));
      return;
    }
    void (async () => {
      const list: string[] = [];
      for (let index = 0; index < 6; index += 1) {
        try {
          const frame = await VideoThumbnails.getThumbnailAsync(current.uri, {
            time: Math.round(((clip * index) / 5) * 1000),
            quality: 0.5,
          });
          list.push(frame.uri);
        } catch {
          // A clip the platform cannot decode keeps the frames it has.
        }
      }
      if (alive) setFrames(list.length ? list : [poster]);
    })();
    return () => {
      alive = false;
    };
  }, [clip, current]);

  // The two yellow trim handles.
  const [trackWidth, setTrackWidth] = useState(0);
  const widthRef = useRef(0);
  const trimRef = useRef(trim);
  trimRef.current = trim;
  const perSecond = () => (widthRef.current > 0 ? widthRef.current / clip : 0);

  const startHandle = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_event, gesture) => {
        const per = perSecond();
        if (!per) return;
        const next = Math.max(0, Math.min(trimRef.current.start + gesture.dx / per, trimRef.current.end - 1));
        setTrim({ start: Math.round(next * 2) / 2, end: trimRef.current.end });
      },
    })
  ).current;

  const endHandle = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_event, gesture) => {
        const per = perSecond();
        if (!per) return;
        const next = Math.min(clip, Math.max(trimRef.current.start + 1, trimRef.current.end + gesture.dx / per));
        setTrim({ start: trimRef.current.start, end: Math.round(next * 2) / 2 });
      },
    })
  ).current;

  const left = trackWidth * (trim.start / clip);
  const right = trackWidth * (Math.min(clip, trim.end) / clip);
  const stills = frames.length ? frames : [current.thumbnail ?? current.uri];
  const FILTER_NAMES = ['Normal', 'Clarendon', 'Gingham', 'Lark', 'Juno', 'Lofi'];
  const shown = FILTER_NAMES.map((name) => postFilters.find((item) => item.name === name)).filter(
    (item): item is (typeof postFilters)[number] => Boolean(item)
  );

  return (
    <SafeAreaView style={styles.videoScreen} edges={['top', 'bottom']}>
      <View style={{ width: mediaWidth, alignSelf: 'center', flex: 1 }}>
        {/* Cancel · Edit · Next */}
        <View style={styles.videoHeader}>
          <Pressable onPress={onCancel} style={styles.videoCancel} accessibilityRole="button" accessibilityLabel="Cancel">
            <Ionicons name="chevron-back" size={24} color={VIDEO.text} />
            <Text style={styles.videoCancelText}>Cancel</Text>
          </Pressable>
          <Text style={styles.videoTitle}>Edit</Text>
          <Pressable onPress={onNext} style={styles.videoNext} accessibilityRole="button" accessibilityLabel="Next">
            <Text style={styles.videoNextText}>Next</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: 96 }} showsVerticalScrollIndicator={false}>
          {/* The video, with its play button and clock. */}
          <View style={[styles.videoPreview, { marginHorizontal: gutter }]}>
            {current.thumbnail ? (
              <Image source={{ uri: current.thumbnail }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : null}
            <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} />
            <Pressable
              onPress={() => setPaused((value) => !value)}
              style={styles.videoPlay}
              accessibilityRole="button"
              accessibilityLabel={paused ? 'Play the video' : 'Pause the video'}>
              <Ionicons name={paused ? 'play' : 'pause'} size={30} color="#FFFFFF" />
            </Pressable>
            <View style={styles.videoClock}>
              <Text style={styles.videoClockText}>
                {clock(now)} / {clock(clip)}
              </Text>
            </View>
          </View>

          {/* Cover */}
          <View style={{ paddingHorizontal: gutter, marginTop: 14 }}>
            <Text style={styles.videoSection}>Cover</Text>
            <Text style={styles.videoSectionHint}>Choose cover photo</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: gutter, paddingVertical: 10 }}>
            {stills.map((uri, index) => (
              <Pressable
                key={`${uri}-${index}`}
                onPress={() => setCover(index)}
                style={[styles.coverCell, cover === index ? styles.coverCellActive : null]}
                accessibilityRole="button"
                accessibilityState={{ selected: cover === index }}
                accessibilityLabel={`Cover photo ${index + 1}`}>
                <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                {cover === index ? (
                  <>
                    <View style={styles.coverCheck}>
                      <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                    </View>
                    <Text style={styles.coverSelected}>Selected</Text>
                  </>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>

          {/* Sound */}
          <View style={[styles.soundRow, { marginHorizontal: gutter }]}>
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={22} color={VIDEO.text} />
            <Text style={styles.soundLabel}>Sound</Text>
            <Text style={styles.soundState}>{muted ? 'OFF' : 'ON'}</Text>
            <Switch
              value={!muted}
              onValueChange={(value) => setMuted(!value)}
              trackColor={{ true: VIDEO.green, false: '#3A3A3C' }}
              thumbColor={VIDEO.text}
              accessibilityLabel="Sound"
            />
          </View>

          {/* Volume: lower the clip, raise the added song. */}
          <View style={{ paddingHorizontal: gutter, marginTop: 14 }}>
            <Text style={styles.videoSection}>Volume</Text>
            <IntensitySlider
              label="Video volume"
              value={videoVolume}
              onChange={setVideoVolume}
              surface="story"
            />
            {music ? (
              <IntensitySlider
                label="Music volume"
                value={musicVolume}
                onChange={setMusicVolume}
                surface="story"
              />
            ) : null}
            <Text style={styles.videoSectionHint}>
              {music
                ? 'Lower the video volume and raise the music volume until the song sounds clear.'
                : 'Drag to set the video sound. Add music on the caption page to mix a song over it.'}
            </Text>
          </View>

          {/* Filters */}
          <Text style={[styles.videoSection, { paddingHorizontal: gutter, marginTop: 16 }]}>Filters</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: gutter, paddingVertical: 10 }}>
            {shown.map((item) => {
              const active = activeFilter?.id === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    applyFilter(item.id);
                    setFilter(item.name);
                  }}
                  style={styles.filterCell}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${item.name} filter`}>
                  <View style={[styles.videoFilterThumb, active ? styles.videoFilterThumbActive : null]}>
                    <Image source={{ uri: current.thumbnail ?? current.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  </View>
                  <Text style={[styles.videoFilterName, { color: active ? VIDEO.blue : VIDEO.muted }]} numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Trim */}
          <View style={[styles.trimCard, { marginHorizontal: gutter }]}>
            <View style={styles.trimHead}>
              <Ionicons name="cut-outline" size={20} color={VIDEO.text} />
              <Text style={styles.trimTitle}>Trim</Text>
            </View>
            <View
              style={styles.timeline}
              onLayout={(event) => {
                widthRef.current = event.nativeEvent.layout.width;
                setTrackWidth(event.nativeEvent.layout.width);
              }}>
              <View style={styles.frames}>
                {stills.map((uri, index) => (
                  <View key={`${uri}-f-${index}`} style={styles.frame}>
                    <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  </View>
                ))}
              </View>
              <View style={[styles.window, { left, width: Math.max(2, right - left) }]} pointerEvents="none" />
              <View
                style={[styles.handle, { left: Math.max(0, left - 5) }]}
                {...startHandle.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel={`Trim start ${trim.start} seconds`}
              />
              <View
                style={[styles.handle, { left: Math.max(0, right - 5) }]}
                {...endHandle.panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel={`Trim end ${trim.end} seconds`}
              />
            </View>
          </View>
        </ScrollView>

        <View style={[styles.videoFooter, { paddingHorizontal: gutter }]}>
          <Pressable onPress={onNext} style={styles.videoShare} accessibilityRole="button" accessibilityLabel="Next">
            <Text style={styles.videoShareText}>Next</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

function Tool({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable onPress={onPress} style={styles.tool} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={24} color={theme.text} />
      <Text style={[styles.toolLabel, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerAction: { paddingHorizontal: 14, paddingVertical: 10 },
  headerActionText: { fontSize: 15, fontWeight: '700' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  previewWrap: { overflow: 'hidden', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: 8 },
  imageLayer: { position: 'absolute' },
  counter: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  thumb: { width: 56, height: 56, borderRadius: 6, borderWidth: 2, overflow: 'hidden' },
  segment: { flexDirection: 'row', borderRadius: 999, padding: 3 },
  segmentItem: { flex: 1, minHeight: 36, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '700' },
  adjustHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 },
  adjustTitle: { fontSize: 20, fontWeight: '700' },
  reset: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
  resetText: { fontSize: 14, fontWeight: '600' },
  adjustRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', columnGap: 6, rowGap: 12, paddingBottom: 12 },
  toolTabs: { flexDirection: 'row', marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#DDDDDD' },
  toolTab: { flex: 1, alignItems: 'center', paddingTop: 12 },
  toolTabText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  toolTabLine: { height: 2, width: '100%', marginTop: 8 },
  filterItem: { alignItems: 'center', width: 72 },
  filterThumbWrap: { width: 62, height: 62, borderRadius: 8, borderWidth: 2, overflow: 'hidden' },
  filterThumb: { width: '100%', height: '100%' },
  filterLabel: { fontSize: 11, marginTop: 5 },
  toolsRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 14 },
  tool: { alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  toolLabel: { fontSize: 11 },
  textInput: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 12 },
  stickerButton: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  sticker: { fontSize: 32 },
  stickerSearch: { minHeight: 44, borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, marginBottom: 12, fontSize: 15 },
  stickerGroupLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 },
  deleteBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cropRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  videoScreen: { flex: 1, backgroundColor: VIDEO.background },
  videoHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 8 },
  videoCancel: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44 },
  videoCancelText: { color: VIDEO.text, fontSize: 17 },
  videoTitle: { flex: 1, textAlign: 'center', color: VIDEO.text, fontSize: 20, fontWeight: '700' },
  videoNext: { minHeight: 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: '#2C2C2E', alignItems: 'center', justifyContent: 'center' },
  videoNextText: { color: VIDEO.text, fontSize: 15, fontWeight: '600' },
  videoPreview: { aspectRatio: 16 / 10, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000000' },
  videoPlay: {
    position: 'absolute',
    alignSelf: 'center',
    top: '40%',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoClock: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  videoClockText: { color: VIDEO.text, fontSize: 12, fontWeight: '600' },
  videoSection: { color: VIDEO.text, fontSize: 20, fontWeight: '700' },
  videoSectionHint: { color: VIDEO.muted, fontSize: 13, marginTop: 2 },
  coverCell: { width: 96, height: 72, borderRadius: 10, overflow: 'hidden', backgroundColor: VIDEO.card, borderWidth: 2, borderColor: 'transparent' },
  coverCellActive: { borderColor: VIDEO.blue },
  coverCheck: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: VIDEO.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverSelected: {
    position: 'absolute',
    left: 6,
    bottom: 6,
    color: VIDEO.text,
    fontSize: 10,
    fontWeight: '700',
    backgroundColor: 'rgba(10,132,255,0.9)',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: VIDEO.card,
  },
  soundLabel: { flex: 1, color: VIDEO.text, fontSize: 18, fontWeight: '700' },
  soundState: { color: VIDEO.blue, fontSize: 14, fontWeight: '700' },
  filterCell: { width: 76, alignItems: 'center', gap: 6 },
  videoFilterThumb: { width: 72, height: 72, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  videoFilterThumbActive: { borderColor: VIDEO.blue },
  videoFilterName: { fontSize: 12, fontWeight: '600' },
  trimCard: { borderRadius: 14, backgroundColor: VIDEO.card, padding: 12, marginTop: 8 },
  trimHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 8 },
  trimTitle: { color: VIDEO.text, fontSize: 18, fontWeight: '700' },
  timeline: { height: 64, justifyContent: 'center' },
  frames: { flexDirection: 'row', height: 64, borderRadius: 8, overflow: 'hidden', gap: 2 },
  frame: { flex: 1, backgroundColor: '#2A2A2C' },
  window: { position: 'absolute', top: 0, bottom: 0, borderWidth: 2, borderColor: VIDEO.yellow, borderRadius: 6 },
  handle: { position: 'absolute', top: -4, bottom: -4, width: 10, borderRadius: 4, backgroundColor: VIDEO.yellow },
  videoFooter: { paddingTop: 8, paddingBottom: 6 },
  videoShare: { minHeight: 54, borderRadius: 27, backgroundColor: '#4B5BFF', alignItems: 'center', justifyContent: 'center' },
  videoShareText: { color: VIDEO.text, fontSize: 18, fontWeight: '700' },
});
