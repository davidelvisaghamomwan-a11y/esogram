/**
 * Date of birth picker: interactive Day / Month / Year selectors with a
 * live preview, calculated age badge, and modal wheel-style sheet pickers.
 *
 * The parent keeps the value as text (`DobParts`) and turns it into an ISO
 * date with `isoFromParts` when the form saves.
 */
import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  MIN_SIGNUP_AGE,
  ageFromISO,
  dobProblem,
  isoFromParts,
  type DobParts,
} from '@/lib/dob';
import { useTheme } from '@/lib/theme';

const MONTHS = [
  { value: '01', short: 'Jan', label: 'January' },
  { value: '02', short: 'Feb', label: 'February' },
  { value: '03', short: 'Mar', label: 'March' },
  { value: '04', short: 'Apr', label: 'April' },
  { value: '05', short: 'May', label: 'May' },
  { value: '06', short: 'Jun', label: 'June' },
  { value: '07', short: 'Jul', label: 'July' },
  { value: '08', short: 'Aug', label: 'August' },
  { value: '09', short: 'Sep', label: 'September' },
  { value: '10', short: 'Oct', label: 'October' },
  { value: '11', short: 'Nov', label: 'November' },
  { value: '12', short: 'Dec', label: 'December' },
] as const;

type PickerKind = 'day' | 'month' | 'year' | null;

type PickerOption = { value: string; label: string; meta?: string };

function daysInMonth(month: number, year: number): number {
  if (!month || month < 1 || month > 12) return 31;
  const safeYear = year && year >= 1900 ? year : 2000;
  return new Date(safeYear, month, 0).getDate();
}

export function DateOfBirthField({
  value,
  onChange,
  error,
  hint,
}: {
  value: DobParts;
  onChange: (next: DobParts) => void;
  /** Red text under the picker. */
  error?: string;
  /** Grey text under the picker, used when there is no error. */
  hint?: string;
}) {
  const theme = useTheme();
  const [openPicker, setOpenPicker] = useState<PickerKind>(null);

  const currentYear = new Date().getFullYear();
  const monthNum = Number(value.month) || 0;
  const yearNum = Number(value.year) || 0;
  const dayNum = Number(value.day) || 0;

  const maxDays = useMemo(
    () => daysInMonth(monthNum, yearNum),
    [monthNum, yearNum]
  );

  const selectedMonth = useMemo(
    () => MONTHS.find((m) => Number(m.value) === monthNum),
    [monthNum]
  );

  const iso = useMemo(() => isoFromParts(value), [value]);
  const age = useMemo(() => (iso ? ageFromISO(iso) : null), [iso]);
  const liveProblem = useMemo(() => (iso ? dobProblem(iso) : null), [iso]);
  const hasError = Boolean(error || liveProblem);

  const dayOptions = useMemo<PickerOption[]>(
    () =>
      Array.from({ length: maxDays }, (_, idx) => {
        const d = idx + 1;
        return {
          value: String(d).padStart(2, '0'),
          label: String(d),
        };
      }),
    [maxDays]
  );

  const monthOptions = useMemo<PickerOption[]>(
    () =>
      MONTHS.map((m) => ({
        value: m.value,
        label: m.label,
        meta: m.value,
      })),
    []
  );

  const yearOptions = useMemo<PickerOption[]>(() => {
    const list: PickerOption[] = [];
    for (let y = currentYear; y >= currentYear - 120; y -= 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [currentYear]);

  const activeTitle =
    openPicker === 'day'
      ? 'Select day'
      : openPicker === 'month'
        ? 'Select month'
        : 'Select year';

  const activeOptions =
    openPicker === 'day'
      ? dayOptions
      : openPicker === 'month'
        ? monthOptions
        : yearOptions;

  const activeValue =
    openPicker === 'day'
      ? value.day
        ? value.day.padStart(2, '0')
        : ''
      : openPicker === 'month'
        ? value.month
          ? value.month.padStart(2, '0')
          : ''
        : value.year;

  const handleSelect = (selected: string) => {
    if (!openPicker) return;
    if (openPicker === 'day') {
      onChange({ ...value, day: selected });
    } else if (openPicker === 'month') {
      const nextMax = daysInMonth(Number(selected), yearNum);
      const nextDay =
        dayNum > nextMax ? String(nextMax).padStart(2, '0') : value.day;
      onChange({ ...value, month: selected, day: nextDay });
    } else if (openPicker === 'year') {
      const nextMax = daysInMonth(monthNum, Number(selected));
      const nextDay =
        dayNum > nextMax ? String(nextMax).padStart(2, '0') : value.day;
      onChange({ ...value, year: selected, day: nextDay });
    }
    setOpenPicker(null);
  };

  const formattedPreview =
    iso && selectedMonth && dayNum > 0
      ? `${dayNum} ${selectedMonth.short} ${value.year}`
      : '';

  const statusText = error || liveProblem || '';

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.elevated,
            borderColor: hasError
              ? theme.danger
              : iso && !liveProblem
                ? theme.accent
                : theme.border,
          },
        ]}
      >
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: hasError
                    ? theme.surfaceAlt
                    : theme.accentSoft,
                },
              ]}
            >
              <Ionicons
                name="calendar-outline"
                size={16}
                color={hasError ? theme.danger : theme.accent}
              />
            </View>
            <Text style={[styles.title, { color: theme.text }]}>
              Date of birth
            </Text>
          </View>

          {formattedPreview ? (
            <View
              style={[
                styles.previewPill,
                {
                  backgroundColor: liveProblem
                    ? theme.danger
                    : theme.accentSoft,
                },
              ]}
            >
              <Text
                style={[
                  styles.previewText,
                  { color: liveProblem ? theme.onAccent : theme.accent },
                ]}
              >
                {formattedPreview}
                {age !== null && age >= 0 && !liveProblem ? ` · ${age}y` : ''}
              </Text>
            </View>
          ) : (
            <Text style={[styles.requiredTag, { color: theme.textMuted }]}>
              {MIN_SIGNUP_AGE}+ only
            </Text>
          )}
        </View>

        <View style={styles.row}>
          <Pressable
            onPress={() => setOpenPicker('day')}
            accessibilityRole="button"
            accessibilityLabel="Select birth day"
            style={({ pressed }) => [
              styles.tile,
              styles.dayTile,
              {
                backgroundColor: theme.background,
                borderColor:
                  openPicker === 'day'
                    ? theme.accent
                    : hasError
                      ? theme.danger
                      : value.day
                        ? theme.textMuted
                        : theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text style={[styles.tileLabel, { color: theme.textMuted }]}>
              DAY
            </Text>
            <View style={styles.tileValueRow}>
              <Text
                style={[
                  styles.tileValue,
                  { color: value.day ? theme.text : theme.textMuted },
                ]}
                numberOfLines={1}
              >
                {dayNum > 0 ? String(dayNum) : 'DD'}
              </Text>
              <Ionicons
                name="chevron-down"
                size={15}
                color={theme.textMuted}
              />
            </View>
          </Pressable>

          <Pressable
            onPress={() => setOpenPicker('month')}
            accessibilityRole="button"
            accessibilityLabel="Select birth month"
            style={({ pressed }) => [
              styles.tile,
              styles.monthTile,
              {
                backgroundColor: theme.background,
                borderColor:
                  openPicker === 'month'
                    ? theme.accent
                    : hasError
                      ? theme.danger
                      : value.month
                        ? theme.textMuted
                        : theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text style={[styles.tileLabel, { color: theme.textMuted }]}>
              MONTH
            </Text>
            <View style={styles.tileValueRow}>
              <Text
                style={[
                  styles.tileValue,
                  { color: selectedMonth ? theme.text : theme.textMuted },
                ]}
                numberOfLines={1}
              >
                {selectedMonth ? selectedMonth.label : 'Month'}
              </Text>
              <Ionicons
                name="chevron-down"
                size={15}
                color={theme.textMuted}
              />
            </View>
          </Pressable>

          <Pressable
            onPress={() => setOpenPicker('year')}
            accessibilityRole="button"
            accessibilityLabel="Select birth year"
            style={({ pressed }) => [
              styles.tile,
              styles.yearTile,
              {
                backgroundColor: theme.background,
                borderColor:
                  openPicker === 'year'
                    ? theme.accent
                    : hasError
                      ? theme.danger
                      : value.year
                        ? theme.textMuted
                        : theme.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text style={[styles.tileLabel, { color: theme.textMuted }]}>
              YEAR
            </Text>
            <View style={styles.tileValueRow}>
              <Text
                style={[
                  styles.tileValue,
                  { color: value.year ? theme.text : theme.textMuted },
                ]}
                numberOfLines={1}
              >
                {value.year || 'YYYY'}
              </Text>
              <Ionicons
                name="chevron-down"
                size={15}
                color={theme.textMuted}
              />
            </View>
          </Pressable>
        </View>
      </View>

      {statusText ? (
        <View style={styles.helperRow}>
          <Ionicons
            name="alert-circle-outline"
            size={13}
            color={theme.danger}
          />
          <Text style={[styles.helper, { color: theme.danger }]}>
            {statusText}
          </Text>
        </View>
      ) : hint ? (
        <View style={styles.helperRow}>
          <Ionicons
            name="lock-closed-outline"
            size={12}
            color={theme.textMuted}
          />
          <Text style={[styles.helper, { color: theme.textMuted }]}>
            {hint}
          </Text>
        </View>
      ) : null}

      <Modal
        visible={openPicker !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setOpenPicker(null)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setOpenPicker(null)}
          accessibilityLabel="Close date picker"
        >
          <Pressable
            style={[
              styles.sheet,
              {
                backgroundColor: theme.elevated,
                borderColor: theme.border,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <View
              style={[
                styles.sheetHandle,
                { backgroundColor: theme.border },
              ]}
            />
            <View
              style={[
                styles.sheetHeader,
                { borderBottomColor: theme.border },
              ]}
            >
              <View>
                <Text style={[styles.sheetTitle, { color: theme.text }]}>
                  {activeTitle}
                </Text>
                {openPicker === 'year' ? (
                  <Text
                    style={[styles.sheetSubtitle, { color: theme.textMuted }]}
                  >
                    You must be {MIN_SIGNUP_AGE} or older
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => setOpenPicker(null)}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}
              >
                <Ionicons name="close" size={22} color={theme.text} />
              </Pressable>
            </View>

            <FlatList
              data={activeOptions}
              keyExtractor={(item) => item.value}
              style={styles.list}
              showsVerticalScrollIndicator={false}
              renderItem={({ item }) => {
                const selected = item.value === activeValue;
                return (
                  <Pressable
                    onPress={() => handleSelect(item.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => [
                      styles.optionRow,
                      {
                        backgroundColor: selected
                          ? theme.accentSoft
                          : pressed
                            ? theme.background
                            : 'transparent',
                      },
                    ]}
                  >
                    <View style={styles.optionLeft}>
                      <Text
                        style={[
                          styles.optionLabel,
                          {
                            color: selected ? theme.accent : theme.text,
                            fontWeight: selected ? '700' : '500',
                          },
                        ]}
                      >
                        {item.label}
                      </Text>
                      {item.meta ? (
                        <Text
                          style={[
                            styles.optionMeta,
                            { color: theme.textMuted },
                          ]}
                        >
                          {item.meta}
                        </Text>
                      ) : null}
                    </View>
                    {selected ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={theme.accent}
                      />
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  card: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  requiredTag: {
    fontSize: 11,
    fontWeight: '600',
  },
  previewPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  previewText: {
    fontSize: 12,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    borderWidth: 1,
    borderRadius: 10,
    minHeight: 54,
    paddingHorizontal: 10,
    paddingVertical: 7,
    justifyContent: 'space-between',
  },
  dayTile: {
    flex: 0.9,
  },
  monthTile: {
    flex: 1.5,
  },
  yearTile: {
    flex: 1.1,
  },
  tileLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  tileValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tileValue: {
    fontSize: 15,
    fontWeight: '600',
    flexShrink: 1,
  },
  helperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 7,
    paddingHorizontal: 2,
  },
  helper: {
    fontSize: 12,
    flexShrink: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheet: {
    borderWidth: 1,
    borderRadius: 20,
    maxHeight: '62%',
    overflow: 'hidden',
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
    marginTop: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 18,
    paddingRight: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sheetSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    maxHeight: 340,
  },
  optionRow: {
    minHeight: 48,
    paddingHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  optionLabel: {
    fontSize: 16,
  },
  optionMeta: {
    fontSize: 13,
  },
});
