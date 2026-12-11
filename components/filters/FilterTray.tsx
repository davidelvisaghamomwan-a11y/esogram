/**
 * The filter tray: bottom horizontal scroll, 56×56 circles, 11 px names.
 *
 * Each circle shows the user's own media with that filter on it, so the tray
 * is a hint and the full preview above is the truth. The selected circle gets
 * a 2 px border, a check and a bold name. The last cell opens the custom
 * filter builder.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ScrollView, StyleSheet, Text, Pressable, View } from 'react-native';
import { FilterCircle } from './FilteredLayer';
import { FILTER_SURFACE, FILTER_UI, type FilterSurface } from '@/config/filters';
import { scaleParams, type Filter } from '@/lib/filters';

export function FilterTray({
  filters,
  selectedId,
  intensity,
  thumbUri,
  surface = 'story',
  onSelect,
  onCreate,
  onLongPress,
}: {
  filters: Filter[];
  selectedId: string;
  intensity: number;
  thumbUri: string;
  surface?: FilterSurface;
  onSelect: (filter: Filter) => void;
  onCreate?: () => void;
  onLongPress?: (filter: Filter) => void;
}) {
  const tokens = FILTER_SURFACE[surface];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={[styles.tray, { height: FILTER_UI.trayHeight, backgroundColor: tokens.trayBg }]}
      contentContainerStyle={styles.row}>
      {filters.map((filter) => {
        const selected = filter.id === selectedId;
        return (
          <Pressable
            key={filter.id}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onSelect(filter);
            }}
            onLongPress={() => onLongPress?.(filter)}
            delayLongPress={320}
            style={styles.cell}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${filter.name} filter`}>
            <View>
              <FilterCircle
                uri={thumbUri}
                params={scaleParams(filter.params, filter.id === 'original' ? 0 : intensity)}
                size={FILTER_UI.thumb}
                selected={selected}
                borderColor={tokens.selectedBorder}
              />
              {selected ? (
                <View style={styles.check}>
                  <Ionicons name="checkmark" size={11} color="#000000" />
                </View>
              ) : null}
              {filter.isFavorite ? (
                <View style={styles.star}>
                  <Ionicons name="star" size={9} color="#FFC107" />
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              style={[
                styles.name,
                {
                  color: selected ? tokens.nameSelected : tokens.name,
                  fontWeight: selected ? '700' : '600',
                },
              ]}>
              {filter.name}
            </Text>
          </Pressable>
        );
      })}
      {onCreate ? (
        <Pressable
          onPress={onCreate}
          style={styles.cell}
          accessibilityRole="button"
          accessibilityLabel="Create a filter">
          <View
            style={[
              styles.create,
              { borderColor: tokens.selectedBorder, width: FILTER_UI.thumb, height: FILTER_UI.thumb },
            ]}>
            <Ionicons name="add" size={24} color={tokens.label} />
          </View>
          <Text style={[styles.name, { color: tokens.name }]}>Create</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  tray: { flexGrow: 0 },
  row: { paddingHorizontal: FILTER_UI.padding, gap: FILTER_UI.gap, alignItems: 'center' },
  cell: { width: FILTER_UI.thumb + 8, alignItems: 'center', gap: 5, paddingVertical: 6 },
  name: { fontSize: FILTER_UI.nameSize, textAlign: 'center' },
  check: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
  },
  star: {
    position: 'absolute',
    left: -1,
    top: -1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  create: {
    borderRadius: FILTER_UI.radius,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
