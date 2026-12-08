import { useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LANGUAGES, useLanguage, type Language } from '@/lib/i18n';

export function LanguageMenu() {
  const { language, setLanguage, t } = useLanguage();
  const [open, setOpen] = useState(false);

  const select = (item: Language) => {
    setLanguage(item);
    setOpen(false);
  };

  return (
    <View style={styles.row}>
      <Text style={styles.label}>{language.short}</Text>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t.login.changeLanguage}
        hitSlop={8}>
        <Image source={require('@/assets/images/down-arrow.png')} style={styles.chevron} />
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <View style={styles.card}>
            <Text style={styles.title}>{t.login.menuTitle}</Text>
            {LANGUAGES.map((item) => {
              const selected = item.short === language.short;
              return (
                <TouchableOpacity
                  key={item.short}
                  style={styles.item}
                  onPress={() => select(item)}>
                  <Text style={[styles.itemText, selected && styles.itemTextSelected]}>
                    {item.label}
                  </Text>
                  {selected && <Text style={styles.check}>✓</Text>}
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
  chevron: {
    width: 12,
    height: 12,
    marginTop: 5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    paddingTop: 90,
  },
  card: {
    width: 260,
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    color: '#757070ff',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  itemText: {
    fontSize: 15,
  },
  itemTextSelected: {
    fontWeight: 'bold',
    color: '#1877F2',
  },
  check: {
    color: '#1877F2',
    fontWeight: 'bold',
  },
});
