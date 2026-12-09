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
import { fetchSearchSuggestions, searchAll } from '@/lib/api';
import { toImageSource } from '@/lib/feed';
import { PostGrid } from '@/components/PostGrid';

const EMPTY_RESULTS = { users: [], hashtags: [], posts: [] };
const EMPTY_SUGGESTIONS = { users: [], hashtags: [] };

export default function SearchScreen() {
  const router = useRouter();
  const { t } = useLanguage();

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
      <Image source={toImageSource(user.avatar)} style={styles.avatar} />
      <View style={styles.userText}>
        <Text style={styles.username} numberOfLines={1}>
          {user.username}
        </Text>
        <Text style={styles.displayName} numberOfLines={1}>
          {user.displayName}
        </Text>
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );

  const renderTags = (tags) => (
    <View style={styles.tagRow}>
      {tags.map((tag) => (
        <Pressable
          key={tag}
          style={styles.tag}
          onPress={() => setQuery(tag)}
          accessibilityRole="button"
          accessibilityLabel={`#${tag}`}>
          <Text style={styles.tagText}>#{tag}</Text>
        </Pressable>
      ))}
    </View>
  );

  const header = (
    <View>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Image
            source={require('@/assets/images/arrow-left.png')}
            style={styles.headerIcon}
          />
        </Pressable>
        <View style={styles.inputWrap}>
          <Image
            source={require('@/assets/images/search-gray.png')}
            style={styles.icon}
          />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t.search.placeholder}
            placeholderTextColor="#8e8e8e"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            returnKeyType="search"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear">
              <Image
                source={require('@/assets/images/close-circle.png')}
                style={styles.icon}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {trimmed ? (
        <View>
          {results.users.length > 0 ? (
            <View>
              <Text style={styles.sectionTitle}>{t.search.people}</Text>
              {results.users.map(renderUser)}
            </View>
          ) : null}
          {results.hashtags.length > 0 ? (
            <View>
              <Text style={styles.sectionTitle}>{t.search.tags}</Text>
              {renderTags(results.hashtags)}
            </View>
          ) : null}
          {results.posts.length > 0 ? (
            <Text style={styles.sectionTitle}>{t.search.posts}</Text>
          ) : null}
        </View>
      ) : (
        <View>
          <Text style={styles.sectionTitle}>{t.search.suggestions}</Text>
          {suggestions.users.map(renderUser)}
          {suggestions.hashtags.length > 0 ? (
            <View>
              <Text style={styles.sectionTitle}>{t.search.trending}</Text>
              {renderTags(suggestions.hashtags)}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#ffffff' }} edges={['top', 'bottom']}>
<View style={styles.screen}>
      <PostGrid
        tiles={results.posts}
        header={header}
        onPressTile={(tile) =>
          router.push(`/comments?postId=${encodeURIComponent(tile.id)}`)
        }
        empty={
          trimmed && !searching && !hasResults ? (
            <Text style={styles.empty}>{t.search.noResults}</Text>
          ) : searching ? (
            <ActivityIndicator style={styles.loading} color="#1877F2" />
          ) : null
        }
      />
    </View>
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
    paddingTop: 8,
    paddingBottom: 10,
    paddingHorizontal: 14,
    gap: 10,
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
  chevron: {
    fontSize: 20,
    color: '#c7c7c7',
    marginLeft: 6,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 8,
    backgroundColor: '#f2f2f2',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  input: {
    flex: 1,
    fontSize: 13,
    color: '#000000',
    padding: 0,
  },
  sectionTitle: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 6,
    fontSize: 13,
    fontWeight: '700',
    color: '#262626',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#f2f2f2',
  },
  userText: {
    flex: 1,
    marginLeft: 10,
  },
  username: {
    fontSize: 14,
    fontWeight: '700',
    color: '#000000',
  },
  displayName: {
    fontSize: 12,
    color: '#8e8e8e',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 4,
  },
  tag: {
    borderRadius: 14,
    backgroundColor: '#f2f2f2',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  tagText: {
    fontSize: 12,
    color: '#262626',
    fontWeight: '600',
  },
  loading: {
    marginTop: 40,
  },
  empty: {
    marginTop: 40,
    textAlign: 'center',
    color: '#8e8e8e',
    fontSize: 14,
  },
});
