/**
 * The comment composer.
 *
 * Left to right: your avatar, the field, then GIF, emoji and sticker, then the
 * blue Post button when there is text. In reply mode a bar above says
 * "Replying to @name" with a cancel X; the reply goes to the parent comment.
 *
 * Typing "@" opens a short list of people, filtered as you type. A tap replaces
 * the handle being typed with the full one and a space, and the cursor goes to
 * the end of what was written. The same sheet is used on a caption.
 * The GIF and sticker pickers insert text, so the comment stays plain text that
 * the server can store.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useTheme } from '@/lib/theme';
import { useProfileStore } from '@/store/profileStore';
import { Sheet } from '@/components/profile/ui';
import { EsogramAvatar } from '@/components/EsogramAvatar';
import { MentionSuggestions } from '@/components/MentionSuggestions';
import { COMMENT_EMOJIS, COMMENT_STICKERS, GIF_LIBRARY } from '@/lib/mockComments';
import { applyMention, findActiveMention } from '@/utils/parseMentions';
import { placeCursorAt } from '@/utils/textCursor';

type PickerKind = 'gif' | 'emoji' | 'sticker';

/** The eight emojis above the field, as in the reference sheet. */
const QUICK_EMOJIS = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

export function CommentComposer({
  draft,
  onChange,
  onSend,
  replyTo,
  onCancelReply,
  postAuthor,
  disabled = false,
  disabledReason = 'Comments are turned off.',
}: {
  draft: string;
  onChange: (value: string) => void;
  onSend: () => void;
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
  const inputRef = useRef<TextInput>(null);
  // Where the cursor is. setNativeProps puts it back after a tap on a handle.
  const caret = useRef(0);
  const [suggestion, setSuggestion] = useState<{
    query: string;
    startIndex: number;
    endIndex: number;
  } | null>(null);

  // A send clears the draft from above, so the sheet closes with it.
  useEffect(() => {
    if (draft.length === 0) {
      setSuggestion(null);
      caret.current = 0;
    }
  }, [draft]);

  const previous = useRef(draft);

  const handleChange = (value: string) => {
    onChange(value);
    // Native reports the cursor on every keystroke; the web field may not, so a
    // longer value means the letters went in at the end.
    let at = Math.min(caret.current, value.length);
    if (value.length > previous.current.length) {
      const added = value.length - previous.current.length;
      at = at === 0 ? value.length : Math.min(value.length, at + added);
    }
    previous.current = value;
    caret.current = at;
    setSuggestion(findActiveMention(value, at));
  };

  const handleSelectUser = (username: string) => {
    if (!suggestion) return;
    onChange(applyMention(draft, suggestion.startIndex, suggestion.endIndex, username));
    const nextCaret = suggestion.startIndex + username.length + 2;
    caret.current = nextCaret;
    setSuggestion(null);
    inputRef.current?.focus();
    // The field is native, so the cursor is set on the native input.
    placeCursorAt(inputRef.current, nextCaret);
  };

  const insert = (value: string) => onChange(`${draft}${value}`);

  if (disabled) {
    return (
      <View style={[styles.disabledBar, { borderTopColor: theme.border }]}>
        <Ionicons name="chatbubble-ellipses-outline" size={17} color={theme.textMuted} />
        <Text style={[styles.disabledText, { color: theme.textMuted }]}>{disabledReason}</Text>
      </View>
    );
  }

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

      {/* The suggestion sheet sits above the field, as it does on a caption. */}
      <MentionSuggestions
        visible={suggestion !== null}
        mentionQuery={suggestion?.query ?? ''}
        onSelectUser={handleSelectUser}
      />

      {/* The emoji row: one tap adds the emoji to the draft. */}
      <View style={styles.quickRow}>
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

      <View style={styles.row}>
        <EsogramAvatar
          imageUrl={users[me]?.avatar}
          username={me}
          size={32}
          style={{ marginBottom: 4 }}
        />
        <TextInput
          ref={inputRef}
          value={draft}
          onChangeText={handleChange}
          onSelectionChange={(event) => {
            caret.current = event.nativeEvent.selection.end;
          }}
          placeholder={
            replyTo
              ? `Reply to ${replyTo}…`
              : postAuthor
                ? `Add a comment for ${postAuthor}…`
                : 'Add a comment…'
          }
          placeholderTextColor={theme.textMuted}
          multiline
          maxLength={2200}
          style={[styles.input, { color: theme.text }]}
          accessibilityLabel="Comment text"
        />

        {draft.trim().length === 0 ? (
          <View style={styles.tools}>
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
          </View>
        ) : (
          <Pressable
            onPress={onSend}
            accessibilityRole="button"
            accessibilityLabel="Post comment"
            style={styles.post}>
            <Text style={[styles.postText, { color: theme.accent }]}>Post</Text>
          </Pressable>
        )}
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
                  onChange(`${draft.trim() ? `${draft} ` : ''}[gif:${gif.url}]`);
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
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  quickCell: { minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center' },
  quickEmoji: { fontSize: 26 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  avatar: { width: 32, height: 32, borderRadius: 16, marginBottom: 4 },
  input: { flex: 1, minHeight: 38, maxHeight: 120, fontSize: 14, paddingVertical: 8 },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 4 },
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
