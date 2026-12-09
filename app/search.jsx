import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useLanguage } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';
import { fetchSearchSuggestions, searchAll } from '@/lib/api';
import { Avatar } from '@/components/Avatar';
import { PostGrid } from '@/components/PostGrid';

const EMPTY_RESULTS = { users: [], hashtags: [], posts: [] };
const EMPTY_SUGGESTIONS = { users: [], hashtags: [] };

export default function SearchScreen() {
  const router = useRouter();
  const { t } = useLanguage();
  const theme = useTheme();
  const { gutter } = useLayout();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState(EMPTY_RESULTS);
  const [suggestions, setSuggestions] = useState(EMPTY_SUGGESTIONS);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchSearchSuggestions()
      .then((next) => {
        if (alive) setSuggestions(next);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults(EMPTY_RESULTS);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(() => {
      searchAll(trimmed)
        .then((next) => {
          if (alive) {
            setResults(next);
            setSearching(false);
          }
        })
        .catch(() => {
          if (alive) setSearching(false);
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  const trimmed = query.trim();
  const hasResults =
    results.users.length > 0 || results.hashtags.length > 0 || results.posts.length > 0;

  const renderUser = (user) => (
    <Pressable
      key={user.id}
      style={styles.userRow}
      onPress={() => router.push(`/profile?user=${encodeURIComponent(user.username)}`)}
      accessibilityRole="button"
      accessibilityLabel={user.username}>
      <Avatar source={user.avatar} name={user.username} size={44} />
      <View style={styles.userText}>
        <Text style={[styles.username, { color: theme.text }]} numberOfLines={1}>
          {user.username}
        </Text>
        <Text style={[styles.displayName, { color: theme.textMuted }]} numberOfLines={1}>
          {user.displayName}
        </Text>
      </View>
      <Text style={[styles.chevron, { color: theme.textMuted }]}>›</Text>
    </Pressable>
  );

  const renderTags = (tags) => (
    <View style={styles.tagRow}>
      {tags.map((tag) => (
        <Pressable
          key={tag}
          style={[styles.tag, { backgroundColor: theme.surface, borderColor: theme.border }]}
          onPress={() => setQuery(tag)}
          accessibilityRole="button"
          accessibilityLabel={`#${tag}`}>
          <Text style={[styles.tagText, { color: theme.text }]}>#{tag}</Text>
        </Pressable>
      ))}
    </View>
  );

  const header = (
    <View>
      <View style={[styles.header, { paddingHorizontal: gutter }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={[styles.headerIcon, { tintColor: theme.text }]}
          />
        </Pressable>
        <View
          style={[
            styles.inputWrap,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          <Image
            source={require('@/assets/images/search-gray.png')}
            style={[styles.icon, { tintColor: theme.textMuted }]}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t.search.placeholder}
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { color: theme.text }]}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            returnKeyType="search"
          />
          {query ? (
            <Pressable
              onPress={() => setQuery('')}
              style={styles.clearButton}
              accessibilityRole="button"
              accessibilityLabel="Clear">
              <Image
                source={require('@/assets/images/close-circle.png')}
                style={[styles.icon, { tintColor: theme.textMuted }]}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {trimmed ? (
        <View>
          {results.users.length > 0 ? (
            <View>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.search.people}</Text>
              {results.users.map(renderUser)}
            </View>
          ) : null}
          {results.hashtags.length > 0 ? (
            <View>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.search.tags}</Text>
              {renderTags(results.hashtags)}
            </View>
          ) : null}
          {results.posts.length > 0 ? (
            <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.search.posts}</Text>
          ) : null}
        </View>
      ) : (
        <View>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.search.suggestions}</Text>
          {suggestions.users.map(renderUser)}
          {suggestions.hashtags.length > 0 ? (
            <View>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>{t.search.trending}</Text>
              {renderTags(suggestions.hashtags)}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['top']}>
      <PostGrid
        tiles={results.posts}
        header={header}
        onPressTile={(tile) =>
          router.push(`/comments?postId=${encodeURIComponent(tile.id)}`)
        }
        empty={
          trimmed && !searching && !hasResults ? (
            <Text style={[styles.empty, { color: theme.textMuted }]}>{t.search.noResults}</Text>
          ) : searching ? (
            <ActivityIndicator style={styles.loading} color={theme.textMuted} />
          ) : null
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 8,
    gap: 6,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIcon: {
    width: 22,
    height: 22,
    resizeMode: 'contain',
  },
  icon: {
    width: 16,
    height: 16,
    resizeMode: 'contain',
  },
  clearButton: {
    width: 32,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    fontSize: 20,
    marginLeft: 6,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 10,
    minHeight: 44,
  },
  input: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 8,
  },
  sectionTitle: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 6,
    fontSize: 13,
    fontWeight: '700',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    minHeight: 56,
  },
  userText: {
    flex: 1,
    marginLeft: 10,
    marginRight: 6,
  },
  username: {
    fontSize: 14,
    fontWeight: '700',
  },
  displayName: {
    fontSize: 12,
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  tag: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    minHeight: 36,
    justifyContent: 'center',
  },
  tagText: {
    fontSize: 12,
    fontWeight: '600',
  },
  loading: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    fontSize: 14,
    paddingHorizontal: 24,
  },
});
