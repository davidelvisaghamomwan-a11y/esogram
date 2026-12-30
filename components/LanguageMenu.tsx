import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LANGUAGES, useLanguage, type Language } from '@/lib/i18n';
import { useTheme } from '@/lib/theme';
import { useLayout } from '@/lib/layout';

export function LanguageMenu({ tone = 'default' }: { tone?: 'default' | 'light' } = {}) {
  const { language, setLanguage, t } = useLanguage();
  const theme = useTheme();
  const { safeBottom } = useLayout();
  const [open, setOpen] = useState(false);
  const triggerColor = tone === 'light' ? theme.overlayText : theme.text;

  const select = (item: Language) => {
    setLanguage(item);
    setOpen(false);
  };

  return (
    <View style={styles.row}>
      <Text style={[styles.label, { color: triggerColor }]}>{language.short}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t.login.changeLanguage}
        style={styles.chevronButton}>
        <Image
          source={require('@/assets/images/down-arrow.png')}
          style={[styles.chevron, { tintColor: triggerColor }]}
        />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}>
        <Pressable style={[styles.backdrop, { backgroundColor: theme.scrim }]} onPress={() => setOpen(false)}>
          <View style={[styles.card, { backgroundColor: theme.elevated, paddingBottom: 8 + safeBottom }]}>
            <Text style={[styles.title, { color: theme.textMuted }]}>{t.login.menuTitle}</Text>
            {LANGUAGES.map((item) => {
              const selected = item.short === language.short;
              return (
                <TouchableOpacity
                  key={item.short}
                  style={styles.item}
                  onPress={() => select(item)}
                  accessibilityRole="button">
                  <Text
                    style={[
                      styles.itemText,
                      { color: theme.text },
                      selected && { color: theme.accent, fontWeight: 'bold' },
                    ]}>
                    {item.label}
                  </Text>
                  {selected && <Text style={[styles.check, { color: theme.accent }]}>✓</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  label: {
    fontWeight: 'bold',
  },
  chevronButton: {
    width: 32,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevron: {
    width: 12,
    height: 12,
  },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 90,
    paddingHorizontal: 16,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 12,
    paddingTop: 8,
    elevation: 6,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    minHeight: 48,
  },
  itemText: {
    fontSize: 15,
    flexShrink: 1,
  },
  check: {
    fontWeight: 'bold',
  },
});
