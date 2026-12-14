/**
 * One post from a fictional AI character, shown on Home.
 *
 * The Studio publishes these posts; this card brings their photos to the
 * regular feed without the like, save and profile links that belong to real
 * accounts. A tap opens the whole post, photos and text, over the feed.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { AiCharacter, AiCharacterEntry } from '@/lib/aiCharactersApi';
import { useTheme } from '@/lib/theme';

export function AiCharacterPostCard({
  post,
  author,
}: {
  post: AiCharacterEntry;
  author?: AiCharacter;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const images = post.media_urls?.length
    ? post.media_urls
    : post.media_url
      ? [post.media_url]
      : [];
  const cover = images[0];
  if (!cover) return null;
  const name = post.author_name || author?.name || 'AI character';
  const meta = author?.handle ? `AI character · @${author.handle}` : 'AI character';

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={[styles.card, { borderColor: theme.border, backgroundColor: theme.surface }]}
        accessibilityRole="button"
        accessibilityLabel={`Open the post by ${name}`}>
        <View style={styles.header}>
          {author?.avatar_url ? (
            <Image source={{ uri: author.avatar_url }} style={styles.avatar} contentFit="cover" />
          ) : (
            <View style={[styles.avatar, { backgroundColor: theme.skeleton }]} />
          )}
          <View style={styles.names}>
            <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
              {name}
            </Text>
            <Text numberOfLines={1} style={[styles.meta, { color: theme.textMuted }]}>
              {meta}
            </Text>
          </View>
          <Ionicons name="sparkles-outline" size={16} color={theme.textMuted} />
        </View>

        <Image
          source={{ uri: cover }}
          style={[styles.photo, { backgroundColor: theme.skeleton }]}
          contentFit="cover"
          transition={160}
          accessibilityLabel={`Photo by ${name}`}
        />

        {post.body ? (
          <Text numberOfLines={4} style={[styles.body, { color: theme.text }]}>
            {post.body}
          </Text>
        ) : null}
        {images.length > 1 ? (
          <Text style={[styles.meta, { color: theme.textMuted }]}>{images.length} photos</Text>
        ) : null}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={styles.backdrop}>
          <View style={styles.modalHeader}>
            <View style={styles.modalAuthor}>
              {author?.avatar_url ? (
                <Image source={{ uri: author.avatar_url }} style={styles.avatar} contentFit="cover" />
              ) : null}
              <View style={styles.names}>
                <Text numberOfLines={1} style={styles.modalName}>
                  {name}
                </Text>
                <Text numberOfLines={1} style={styles.modalMeta}>
                  {meta}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => setOpen(false)}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel="Close">
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            {images.map((uri, index) => (
              <Image
                key={`${uri}-${index}`}
                source={{ uri }}
                style={styles.fullPhoto}
                contentFit="contain"
                accessibilityLabel={`Photo ${index + 1} of ${images.length} by ${name}`}
              />
            ))}
            {post.body ? <Text style={styles.modalText}>{post.body}</Text> : null}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  names: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, fontWeight: '700' },
  meta: { fontSize: 11, marginTop: 1 },
  photo: { width: '100%', aspectRatio: 4 / 5, borderRadius: 10 },
  body: { fontSize: 14, lineHeight: 19 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 12,
  },
  modalAuthor: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  modalName: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  modalMeta: { color: '#D3D3D3', fontSize: 11, marginTop: 1 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalBody: { paddingHorizontal: 16, paddingBottom: 48, gap: 12 },
  fullPhoto: { width: '100%', aspectRatio: 3 / 4, borderRadius: 10 },
  modalText: { color: '#FFFFFF', fontSize: 15, lineHeight: 21 },
});
