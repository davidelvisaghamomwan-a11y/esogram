/**
 * The comment composer.
 *
 * Left to right: your avatar, the field, then picture, GIF, emoji, sticker and,
 * when the host allows it, gift, then the blue Post button when there is text or
 * a picture. In reply mode a bar above says "Replying to @name" with a cancel X.
 *
 * The quick emoji row is not on the bar: the emoji icon opens it, with the full
 * list under it. Android back (or a tap outside) closes every panel, because
 * each one is a `Sheet`, a Modal with an `onRequestClose` handler.
 *
 * Typing "@" opens a short list of people, filtered as you type. A tap inserts
 * the full handle and a space.
 *
 * A picture is picked from the device gallery. The host uploads it to R2 and
 * stores the public address in the comment text as `[image:URL]`, the same way
 * a GIF is `[gif:URL]`. `CommentText` renders both, so the comment stays one
 * plain string that the server can store and every device can show.
 */
import { COMMENT_LIMIT, characterCount, limitTextEdit } from '@/lib/textLimits';
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { SmartPressable as Pressable } from '@/components/SmartPressable';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { Sheet } from '@/components/profile/ui';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { MentionSuggestions } from '@/components/MentionSuggestions';
import { useCaptionTokens } from '@/lib/hooks/useCaptionTokens';
import { pickMedia, type PickedMedia } from '@/lib/uploads';
import {
  COMMENT_EMOJIS,
  COMMENT_STICKERS,
  GIF_LIBRARY,
} from '@/lib/mockComments';

type PickerKind = 'gif' | 'emoji' | 'sticker';

/** The eight quick emojis, now the first row of the emoji panel. */
const QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

export function CommentComposer({
  draft,
  onChange,
  onSend,
  onOpenGift,
  replyTo,
  onCancelReply,
  postAuthor,
  disabled = false,
  disabledReason = 'Comments are turned off.',
}: {
  draft: string;
  onChange: (value: string) => void;
  /** `photo` is the picked picture, still on the device; the host uploads it. */
  onSend: (text: string, photo?: PickedMedia | null) => void;
  /** Opens the gift sheet. Without it the gift button is hidden. */
  onOpenGift?: () => void;
  /** Handle being replied to, or null. */
  replyTo: string | null;
  onCancelReply: () => void;
  /** Owner of the post, named in the placeholder. */
  postAuthor?: string;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const theme = useTheme();
  const me = useProfileStore((state) => state.me);
  const users = useProfileStore((state) => state.users);
  const [picker, setPicker] = useState<PickerKind | null>(null);
  const [photo, setPhoto] = useState<PickedMedia | null>(null);
  // The spec cycles the hint while the field is empty.
  const [hint, setHint] = useState(0);
  useEffect(() => {
    if (draft || replyTo) return;
    const timer = setInterval(() => setHint((index) => (index + 1) % 3), 3500);
    return () => clearInterval(timer);
  }, [draft, replyTo]);

  const updateDraft = (value: string) => onChange(limitTextEdit(draft, value, COMMENT_LIMIT));
  const textInput = useCaptionTokens(draft, updateDraft);

  const insert = (value: string) => updateDraft(`${draft}${value}`);

  /** The gallery picker. A cancelled or refused pick changes nothing. */
  const pickPicture = async () => {
    const picked = await pickMedia('image');
    if (picked) setPhoto(picked);
  };

  const send = () => {
    const picked = photo;
    setPhoto(null);
    onSend(draft, picked);
  };

  if (disabled) {
    return (
      <View style={[styles.disabledBar, { borderTopColor: theme.border }]}>
        <Ionicons name="chatbubble-ellipses-outline" size={17} color={theme.textMuted} />
        <Text style={[styles.disabledText, { color: theme.textMuted }]}>{disabledReason}</Text>
      </View>
    );
  }

  const showPost = draft.trim().length > 0 || photo !== null;

  return (
    <View style={[styles.wrap, { borderTopColor: theme.border, backgroundColor: theme.background }]}>
      {replyTo ? (
        <View style={[styles.replyBar, { backgroundColor: theme.surface }]}>
          <Text style={[styles.replyText, { color: theme.textMuted }]} numberOfLines={1}>
            Replying to <Text style={{ color: theme.text, fontWeight: '700' }}>{replyTo}</Text>
          </Text>
          <Pressable
            onPress={onCancelReply}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Cancel reply">
            <Ionicons name="close" size={16} color={theme.textMuted} />
          </Pressable>
        </View>
      ) : null}

      <MentionSuggestions mentionQuery={textInput.token?.query ?? ''} visible={textInput.token?.symbol === '@'} onSelectUser={textInput.insert} />

      {photo ? (
        <View style={styles.attachmentRow}>
          <View style={styles.attachment}>
            <Image source={{ uri: photo.uri }} style={styles.attachmentImage} accessibilityLabel="Picture to send" />
            <Pressable
              onPress={() => setPhoto(null)}
              style={styles.attachmentRemove}
              accessibilityRole="button"
              accessibilityLabel="Remove picture">
              <Ionicons name="close" size={13} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.row}>
        <EsogramAvatar
          imageUrl={users[me]?.avatar}
          username={me}
          size={32}
          style={{ marginBottom: 4 }}
        />
        <TextInput
          ref={textInput.inputRef}
          value={draft}
          onChangeText={textInput.onChangeText}
          onSelectionChange={textInput.onSelectionChange}
          placeholder={
            replyTo
              ? `Reply to ${replyTo}…`
              : hint === 0 && postAuthor
                ? `Add a comment for ${postAuthor}…`
                : hint === 1
                  ? 'Start the conversation…'
                  : 'What do you think of this?'
          }
          placeholderTextColor={theme.textMuted}
          multiline
          style={[styles.input, { color: theme.text }]}
          accessibilityLabel="Comment text"
        />

        <View style={styles.tools}>
          {/* The picture stays reachable after typing, so text and a photo mix. */}
          <Pressable
            onPress={() => void pickPicture()}
            style={styles.tool}
            accessibilityRole="button"
            accessibilityLabel="Add a picture">
            <Ionicons name="image-outline" size={22} color={theme.textMuted} />
          </Pressable>
          {draft.trim().length > 0 || photo ? null : (
            <>
              <Pressable
                onPress={() => setPicker('gif')}
                style={styles.tool}
                accessibilityRole="button"
                accessibilityLabel="Add a GIF">
                <View style={[styles.gifBadge, { borderColor: theme.textMuted }]}>
                  <Text style={[styles.gifText, { color: theme.textMuted }]}>GIF</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => setPicker('emoji')}
                style={styles.tool}
                accessibilityRole="button"
                accessibilityLabel="Add an emoji">
                <Ionicons name="happy-outline" size={22} color={theme.textMuted} />
              </Pressable>
              <Pressable
                onPress={() => setPicker('sticker')}
                style={styles.tool}
                accessibilityRole="button"
                accessibilityLabel="Add a sticker">
                <Ionicons name="sparkles-outline" size={21} color={theme.textMuted} />
              </Pressable>
              {onOpenGift ? (
                <Pressable
                  onPress={onOpenGift}
                  style={styles.tool}
                  accessibilityRole="button"
                  accessibilityLabel="Send a gift">
                  <Ionicons name="gift-outline" size={21} color={theme.textMuted} />
                </Pressable>
              ) : null}
            </>
          )}
        </View>

        {showPost ? (
          <Pressable
            onPress={send}
            accessibilityRole="button"
            accessibilityLabel="Post comment"
            style={styles.post}>
            <Text style={[styles.postText, { color: theme.accent }]}>Post</Text>
          </Pressable>
        ) : null}
      </View>

      <Sheet
        visible={picker !== null}
        onClose={() => setPicker(null)}
        title={picker === 'gif' ? 'GIFs' : picker === 'emoji' ? 'Emoji' : 'Stickers'}>
        {picker === 'gif' ? (
          <View style={styles.grid}>
            {GIF_LIBRARY.map((gif) => (
              <Pressable
                key={gif.id}
                onPress={() => {
                  const next = `${draft.trim() ? `${draft} ` : ''}[gif:${gif.url}]`;
                  if (characterCount(next) <= COMMENT_LIMIT) onChange(next);
                  setPicker(null);
                }}
                style={styles.gifTile}
                accessibilityRole="button"
                accessibilityLabel="GIF">
                <Image source={{ uri: gif.url }} style={styles.gifImage} />
              </Pressable>
            ))}
          </View>
        ) : picker === 'emoji' ? (
          <View>
            <View style={[styles.quickRow, { borderBottomColor: theme.border }]}>
              {QUICK_EMOJIS.map((emoji) => (
                <Pressable
                  key={emoji}
                  onPress={() => insert(emoji)}
                  style={styles.quickCell}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${emoji}`}>
                  <Text style={styles.quickEmoji}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.gridWrap}>
              {COMMENT_EMOJIS.map((item, index) => (
                <Pressable
                  key={`${item}-${index}`}
                  onPress={() => insert(item)}
                  style={styles.emojiCell}
                  accessibilityRole="button"
                  accessibilityLabel={`Emoji ${item}`}>
                  <Text style={styles.emoji}>{item}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View style={styles.gridWrap}>
            {COMMENT_STICKERS.map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  insert(item);
                  setPicker(null);
                }}
                style={styles.stickerCell}
                accessibilityRole="button"
                accessibilityLabel={`Sticker ${item}`}>
                <Text style={styles.sticker}>{item}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  replyText: { fontSize: 12, flex: 1 },
  mentionList: {
    maxHeight: 190,
    marginHorizontal: 12,
    marginBottom: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  mentionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, minHeight: 44 },
  mentionAvatar: { width: 26, height: 26, borderRadius: 13 },
  mentionName: { fontSize: 13, fontWeight: '600' },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  quickCell: { minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  quickEmoji: { fontSize: 26 },
  attachmentRow: { paddingHorizontal: 12, paddingBottom: 6 },
  attachment: { width: 64, height: 64 },
  attachmentImage: { width: 64, height: 64, borderRadius: 8, backgroundColor: '#EFEFEF' },
  attachmentRemove: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, marginBottom: 4 },
  input: { flex: 1, minHeight: 38, maxHeight: 120, fontSize: 14, paddingVertical: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingBottom: 4 },
  tool: { width: 30, height: 36, alignItems: 'center', justifyContent: 'center' },
  gifBadge: {
    borderWidth: 1.2,
    borderRadius: 4,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  gifText: { fontSize: 9, fontWeight: '800' },
  post: { paddingHorizontal: 6, paddingBottom: 10 },
  postText: { fontSize: 14, fontWeight: '700' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingBottom: 12 },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 8 },
  gifTile: { width: '47%', maxWidth: 180 },
  gifImage: { width: '100%', height: 110, borderRadius: 8, backgroundColor: '#EFEFEF' },
  emojiCell: {
    width: '12.5%',
    maxWidth: 56,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 26 },
  stickerCell: {
    width: '25%',
    maxWidth: 96,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sticker: { fontSize: 44 },
  disabledBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  disabledText: { fontSize: 13 },
});
