import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/lib/theme';
import { useLanguage } from '@/lib/i18n';
import { translateContent } from '@/lib/api';

/**
 * Displays the source text unchanged and appends a translation on demand.
 * The Worker caches translations, so repeat views do not call the provider.
 */
export function TranslateText({ text }: { text: string }) {
  const theme = useTheme();
  const { language } = useLanguage();
  const [translated, setTranslated] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!text?.trim()) return null;

  const toggle = async () => {
    if (translated) {
      setTranslated('');
      setError('');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await translateContent(text, language.code);
      setTranslated(result.translatedText);
    } catch {
      setError('Translation is temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => void toggle()}
        disabled={loading}
        style={styles.action}
        accessibilityRole="button"
        accessibilityLabel={translated ? 'Hide translation' : 'Translate text'}>
        <Ionicons name="language-outline" size={13} color={theme.accent} />
        <Text style={[styles.actionText, { color: theme.accent }]}>
          {loading ? 'Translating…' : translated ? 'Show original only' : 'Translate'}
        </Text>
      </Pressable>
      {translated ? (
        <View style={[styles.translation, { borderLeftColor: theme.border }]}>
          <Text style={[styles.translationText, { color: theme.text }]}>{translated}</Text>
          <Text style={[styles.languageLabel, { color: theme.textMuted }]}>
            {language.label}
          </Text>
        </View>
      ) : null}
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 4, alignItems: 'flex-start' },
  action: { minHeight: 28, flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: { fontSize: 12, fontWeight: '600' },
  translation: { marginTop: 3, paddingLeft: 9, borderLeftWidth: 2 },
  translationText: { fontSize: 13, lineHeight: 19 },
  languageLabel: { fontSize: 10, marginTop: 2 },
  error: { fontSize: 11, marginTop: 2 },
});
