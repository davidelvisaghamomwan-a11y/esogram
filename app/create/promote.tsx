/**
 * Promote a story — /create/promote.
 * Opened from Story insights ("Promote Story").
 *
 * Mock boost screen: choose a goal and a budget, then show a confirmation. The
 * Worker has no ads route yet, so the button only confirms on the device.
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { goBack } from '@/utils/navigation';

const C = {
  background: '#FFFFFF',
  text: '#000000',
  secondary: '#737373',
  border: '#DBDBDB',
  blue: '#0095F6',
  selected: '#E7F3FF',
} as const;

const GOALS = ['More profile visits', 'More followers', 'More messages'];
const BUDGETS = ['$5 / day', '$10 / day', '$20 / day'];

export default function PromoteStoryScreen() {
  const insets = useSafeAreaInsets();
  const [goal, setGoal] = useState(GOALS[0]);
  const [budget, setBudget] = useState(BUDGETS[1]);
  const [done, setDone] = useState(false);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/story/settings')} hitSlop={10} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={26} color={C.text} />
        </Pressable>
        <Text style={styles.title}>Promote story</Text>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        <View style={styles.card}>
          <Ionicons name="megaphone-outline" size={22} color={C.blue} />
          <Text style={styles.cardTitle}>Put your story in front of more people</Text>
          <Text style={styles.cardText}>
            Pick a goal and a daily budget. You can stop the promotion at any time.
          </Text>
        </View>

        <Text style={styles.label}>Goal</Text>
        {GOALS.map((item) => (
          <Pressable
            key={item}
            onPress={() => setGoal(item)}
            style={[styles.option, goal === item && styles.optionOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: goal === item }}
          >
            <Text style={styles.optionText}>{item}</Text>
            {goal === item ? <Ionicons name="checkmark-circle" size={18} color={C.blue} /> : null}
          </Pressable>
        ))}

        <Text style={styles.label}>Daily budget</Text>
        {BUDGETS.map((item) => (
          <Pressable
            key={item}
            onPress={() => setBudget(item)}
            style={[styles.option, budget === item && styles.optionOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: budget === item }}
          >
            <Text style={styles.optionText}>{item}</Text>
            {budget === item ? <Ionicons name="checkmark-circle" size={18} color={C.blue} /> : null}
          </Pressable>
        ))}

        <Pressable onPress={() => setDone(true)} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>{done ? 'Promotion created' : `Promote • ${budget}`}</Text>
        </Pressable>
        {done ? <Text style={styles.doneText}>Your story is now promoted to {goal.toLowerCase()}.</Text> : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10 },
  title: { fontSize: 16, fontWeight: '700', color: C.text },
  content: { paddingHorizontal: 14, gap: 10 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, borderRadius: 12, padding: 14, gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: C.text },
  cardText: { fontSize: 12, color: C.secondary, lineHeight: 17 },
  label: { fontSize: 12, fontWeight: '700', color: C.secondary, marginTop: 8, textTransform: 'uppercase' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  optionOn: { backgroundColor: C.selected, borderColor: C.blue },
  optionText: { fontSize: 14, color: C.text },
  button: { backgroundColor: C.blue, borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 16 },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  doneText: { fontSize: 12, color: C.secondary, textAlign: 'center' },
});
