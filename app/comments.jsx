import { useCallback, useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { createComment, fetchComments, fetchSessionUser } from '@/lib/api';
import { Avatar } from '@/components/Avatar';
import { daysSince } from '@/lib/feed';

function ageLabel(comment) {
  const days = daysSince(comment.createdAt);
  return days === 0 ? '1h' : `${days}d`;
}

export default function CommentsScreen() {
  const params = useLocalSearchParams();
  const router = useRouter();
  const { t } = useLanguage();
  const postId = typeof params.postId === 'string' ? params.postId : '';

  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [me, setMe] = useState(null);

  useEffect(() => {
    fetchSessionUser()
      .then((user) => setMe(user))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    fetchComments(postId)
      .then((next) => {
        if (active) {
          setComments(next);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [postId]);

  const handleSend = useCallback(async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setDraft('');
    try {
      const created = await createComment(postId, text);
      setComments((current) => [...current, created]);
    } catch {
      setDraft(text);
    } finally {
      setSending(false);
    }
  }, [draft, postId, sending]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={styles.headerIcon}
          />
        </Pressable>
        <Text style={styles.headerTitle}>{t.comments.title}</Text>
        <View style={styles.headerIcon} />
      </View>

      <FlatList
        data={comments}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.loading} color="#1877F2" />
          ) : (
            <Text style={styles.empty}>{t.comments.empty}</Text>
          )
        }
        renderItem={({ item }) => (
          <View style={styles.comment}>
            <Avatar name={item.username} style={styles.avatar} />
            <View style={styles.commentBody}>
              <Text style={styles.commentText}>
                <Text style={styles.commentUser}>{item.username} </Text>
                {item.text}
              </Text>
              <Text style={styles.commentMeta}>{ageLabel(item)}</Text>
            </View>
          </View>
        )}
      />

      <View style={styles.composer}>
        <Avatar source={me?.avatar} name={me?.username} style={styles.composerAvatar} />
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={t.comments.placeholder}
          placeholderTextColor="#8e8e8e"
          style={styles.input}
          onSubmitEditing={handleSend}
          returnKeyType="send"
        />
        <Pressable onPress={handleSend} hitSlop={8} disabled={!draft.trim() || sending}>
          <Text style={[styles.send, (!draft.trim() || sending) && styles.sendDisabled]}>
            {t.comments.post}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
</SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#dbdbdb',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  list: {
    padding: 14,
    paddingBottom: 24,
  },
  comment: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#f2f2f2',
  },
  commentBody: {
    flex: 1,
    marginLeft: 10,
  },
  commentText: {
    fontSize: 13,
    color: '#000000',
  },
  commentUser: {
    fontWeight: '700',
  },
  commentMeta: {
    marginTop: 3,
    fontSize: 11,
    color: '#8e8e8e',
  },
  loading: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    color: '#8e8e8e',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    paddingBottom: 24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#dbdbdb',
  },
  composerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f2f2f2',
  },
  input: {
    flex: 1,
    marginHorizontal: 10,
    fontSize: 13,
  },
  send: {
    color: '#1877F2',
    fontWeight: '700',
    fontSize: 13,
  },
  sendDisabled: {
    color: '#a8c9f5',
  },
});
