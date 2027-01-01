import { useAndroidBackFallback } from '@/hooks/useAndroidBackFallback';
/**
 * Esogram AI home — /ai
 *
 * The hub: a prompt field, the spec's prompt chips, three starting sections
 * and the AI personae. A chip fills the field; Send opens the AI chat with the
 * question already in the thread.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppHeader } from '@/components/ui/AppHeader';
import { Badge, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SPACE } from '@/lib/design';
import { aiRepo } from '@/lib/spec/repository';
import type { AIPersona } from '@/lib/spec/fixtures';
import { useTheme } from '@/lib/theme';
import { type } from '@/lib/typography';
import { go } from '@/utils/navigation';

export default function EsogramAIHomeScreen() {
  useAndroidBackFallback('/home');
  const theme = useTheme();
  const [prompt, setPrompt] = useState('');
  const [personas, setPersonas] = useState<AIPersona[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    aiRepo.personas().then((result) => {
      if (result.status === 'error') setError(result.message);
      else setPersonas(result.data);
    });
  }, []);

  const send = () => {
    const text = prompt.trim();
    if (!text) return;
    go(`/direct/ai?prompt=${encodeURIComponent(text)}`);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: theme.background }]} edges={['bottom']}>
      <AppHeader
        title="Esogram AI"
        subtitle="Ask anything"
        hideBack
        actions={[{ icon: 'settings-outline', label: 'AI settings', onPress: () => go('/ai/settings') }]}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={[styles.hero, { backgroundColor: theme.aiSurface }]}>
          <View style={[styles.spark, { backgroundColor: theme.ai }]}>
            <Ionicons name="sparkles" size={22} color="#FFFFFF" />
          </View>
          <Text style={[type.h2, { color: theme.text }]}>What can I help with?</Text>
          <Text style={[type.body, { color: theme.textMuted }]}>
            Ask a question, write a caption, or make an image. Tap a chip to start.
          </Text>
        </View>

        {error ? (
          <Card style={styles.error}>
            <Text style={[type.body, { color: theme.text }]}>{error}</Text>
            <Button label="Try again" variant="secondary" onPress={() => setError('')} />
          </Card>
        ) : null}

        <View style={styles.chips}>
          {aiRepo.prompts.map((chip) => (
            <Pressable
              key={chip}
              onPress={() => setPrompt(chip)}
              accessibilityRole="button"
              accessibilityLabel={chip}
              style={[styles.chip, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Text style={[type.label, { color: theme.text }]}>{chip}</Text>
            </Pressable>
          ))}
        </View>

        <View style={[styles.inputRow, { borderColor: theme.border, backgroundColor: theme.input }]}>
          <TextInput
            value={prompt}
            onChangeText={setPrompt}
            placeholder="Message Esogram AI…"
            placeholderTextColor={theme.textMuted}
            accessibilityLabel="Message Esogram AI"
            style={[type.body, styles.input, { color: theme.text }]}
            onSubmitEditing={send}
            returnKeyType="send"
          />
          <Pressable
            onPress={send}
            disabled={!prompt.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send"
            style={[styles.send, { backgroundColor: prompt.trim() ? theme.accent : theme.surfaceAlt }]}>
            <Ionicons name="arrow-up" size={18} color={prompt.trim() ? theme.onAccent : theme.textMuted} />
          </Pressable>
        </View>

        <Text style={[type.label, { color: theme.text }]}>Start here</Text>
        {aiRepo.sections.map((section) => (
          <Card key={section.id} flat style={styles.section}>
            <Text style={[type.bodyStrong, { color: theme.text }]}>{section.title}</Text>
            <Text style={[type.body, { color: theme.textMuted }]}>{section.body}</Text>
          </Card>
        ))}

        <Text style={[type.label, { color: theme.text }]}>AI personae</Text>
        {personas === null ? (
          <ActivityIndicator color={theme.accent} />
        ) : (
          personas.map((persona) => (
            <Pressable
              key={persona.id}
              onPress={() => go(`/studio?persona=${persona.id}`)}
              accessibilityRole="button"
              accessibilityLabel={persona.name}
              style={[styles.persona, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Image source={{ uri: persona.avatar }} style={styles.personaAvatar} />
              <View style={styles.personaBody}>
                <Text style={[type.bodyStrong, { color: theme.text }]} numberOfLines={1}>
                  {persona.name}
                </Text>
                <Text style={[type.caption, { color: theme.textMuted }]} numberOfLines={2}>
                  {persona.bio}
                </Text>
              </View>
              <Badge label="AI" tone="accent" />
            </Pressable>
          ))
        )}

        <Button label="Open AI Studio" variant="secondary" onPress={() => go('/studio')} fullWidth />
        <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
          AI can make mistakes. Check important info.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: SPACE.lg, gap: SPACE.md, paddingBottom: SPACE.huge },
  hero: { borderRadius: 16, padding: SPACE.lg, gap: SPACE.xs },
  spark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACE.xs,
  },
  error: { gap: SPACE.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACE.sm },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 999,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    paddingLeft: SPACE.lg,
    paddingRight: SPACE.xs,
    minHeight: 52,
  },
  input: { flex: 1, paddingVertical: SPACE.sm },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  section: { gap: SPACE.xxs },
  persona: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACE.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: SPACE.md,
  },
  personaAvatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#EFEFEF' },
  personaBody: { flex: 1, gap: SPACE.xxs },
});
