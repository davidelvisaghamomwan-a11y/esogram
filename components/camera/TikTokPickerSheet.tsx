import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  FlatList,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type PanResponderGestureState,
} from 'react-native';
import { useKeyboardHeight } from '@/lib/hooks/useKeyboardHeight';
import { useKeyboardPadding } from '@/lib/hooks/useKeyboardPadding';

export type PickerTab = {
  key: string;
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
};

export type PickerGridItem = {
  key: string;
  label: string;
  thumbnail: ReactNode;
  selected?: boolean;
  onPress: () => void;
};

export type PickerAction = {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  onPress: () => void;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  tabs: PickerTab[];
  activeTab: string;
  onTabChange: (key: string) => void;
  items: PickerGridItem[];
  searchOpen: boolean;
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  emptyMessage?: string;
  floatingAction?: ReactNode;
  topOverlay?: ReactNode;
  notice?: string | null;
  getActions?: (item: PickerGridItem) => PickerAction[];
  testID?: string;
};

const GRID_PADDING = 12;
const GRID_GAP = 6;
const COLLAPSED_RATIO = 0.42;
const EXPANDED_RATIO = 0.85;

/** Dark translucent TikTok-style draggable picker sheet with icon tabs and a 4-column thumbnail grid. */
export function TikTokPickerSheet({
  visible,
  onClose,
  tabs,
  activeTab,
  onTabChange,
  items,
  searchOpen,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search',
  emptyMessage = 'Nothing here yet.',
  floatingAction,
  topOverlay,
  notice,
  getActions,
  testID,
}: Props) {
  const { width, height } = useWindowDimensions();
  const keyboardHeight = useKeyboardHeight();
  const keyboardPad = useKeyboardPadding();
  // Android edge-to-edge does not shrink the window, so move the sheet up
  // by the keyboard height. A resized window already makes room by itself.
  const keyboardOffset = Platform.OS === 'ios' ? keyboardHeight : keyboardPad;
  const collapsed = Math.round(height * COLLAPSED_RATIO);
  const expanded = Math.round(height * EXPANDED_RATIO);
  const maxSheetHeight = Math.max(180, height - keyboardOffset - 8);
  const sheetHeight = useRef(new Animated.Value(collapsed)).current;
  const expandedRef = useRef(false);
  const currentHeightRef = useRef(collapsed);
  const collapsedRef = useRef(collapsed);
  const expandedRefHeight = useRef(expanded);
  const actionItemRef = useRef<PickerGridItem | null>(null);
  const [actionItem, setActionItem] = useState<PickerGridItem | null>(null);

  collapsedRef.current = collapsed;
  expandedRefHeight.current = expanded;

  useEffect(() => {
    const id = sheetHeight.addListener(({ value }) => { currentHeightRef.current = value; });
    return () => sheetHeight.removeListener(id);
  }, [sheetHeight]);

  useEffect(() => {
    if (visible) {
      expandedRef.current = false;
      sheetHeight.setValue(collapsed);
      currentHeightRef.current = collapsed;
    } else {
      setActionItem(null);
      actionItemRef.current = null;
    }
    // collapsed changes with rotation only; resetting on window size is fine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (actionItemRef.current) {
        actionItemRef.current = null;
        setActionItem(null);
      } else {
        onClose();
      }
      return true;
    });
    return () => subscription.remove();
  }, [visible, onClose]);

  const animateTo = (target: number, nextExpanded: boolean) => {
    expandedRef.current = nextExpanded;
    Animated.spring(sheetHeight, {
      toValue: target,
      useNativeDriver: false,
      speed: 22,
      bounciness: 3,
    }).start();
  };

  const settle = (gesture: PanResponderGestureState) => {
    const collapsedNow = collapsedRef.current;
    const expandedNow = expandedRefHeight.current;
    const wasExpanded = expandedRef.current;
    if (gesture.dy < -46 || gesture.vy < -0.35) {
      animateTo(expandedNow, true);
      return;
    }
    if (gesture.dy > 70 || gesture.vy > 0.45) {
      if (!wasExpanded && gesture.dy > 120) onClose();
      else animateTo(collapsedNow, false);
      return;
    }
    animateTo(wasExpanded ? expandedNow : collapsedNow, wasExpanded);
  };

  const settleRef = useRef(settle);
  settleRef.current = settle;

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_event: GestureResponderEvent, gesture) =>
      Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
    onPanResponderMove: (_event: GestureResponderEvent, gesture) => {
      const min = collapsedRef.current * 0.82;
      const max = expandedRefHeight.current;
      const next = Math.max(min, Math.min(max, collapsedRef.current + gesture.dy));
      sheetHeight.setValue(next);
    },
    onPanResponderRelease: (_event: GestureResponderEvent, gesture) => settleRef.current(gesture),
    onPanResponderTerminate: (_event: GestureResponderEvent, gesture) => settleRef.current(gesture),
  }), [sheetHeight]);

  const itemWidth = Math.floor((width - GRID_PADDING * 2 - GRID_GAP * 3) / 4);

  const actions = useMemo(() => {
    if (!actionItem || !getActions) return [];
    return getActions(actionItem);
  }, [actionItem, getActions]);

  if (!visible) return null;

  return (
    <View pointerEvents="box-none" style={styles.root} testID={testID}>
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel="Close picker"
      />
      {topOverlay ? (
        <Animated.View pointerEvents="box-none" style={[styles.topOverlay, { bottom: Animated.add(sheetHeight, keyboardOffset) }]}>
          {topOverlay}
        </Animated.View>
      ) : null}
      <Animated.View style={[styles.sheet, { height: sheetHeight, maxHeight: maxSheetHeight, bottom: keyboardOffset }]}>
        <View {...pan.panHandlers}>
          <View style={styles.handleArea} accessibilityLabel="Drag to resize">
            <View style={styles.handle} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabRow}
            keyboardShouldPersistTaps="handled"
            accessibilityRole="tablist"
          >
            {tabs.map((tab) => {
              const active = tab.key === activeTab;
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="tab"
                  accessibilityLabel={tab.accessibilityLabel ?? tab.label ?? tab.key}
                  accessibilityState={{ selected: active }}
                  onPress={() => onTabChange(tab.key)}
                  style={[styles.tab, tab.icon ? styles.iconTab : styles.textTab]}
                >
                  {tab.icon ? (
                    <Ionicons name={tab.icon} size={23} color={active ? '#FFFFFF' : 'rgba(255,255,255,0.62)'} />
                  ) : (
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>{tab.label}</Text>
                  )}
                  {active ? <View style={[styles.underline, tab.icon && styles.iconUnderline]} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
        {searchOpen ? (
          <View style={styles.searchWrap}>
            <Ionicons name="search-outline" size={17} color="rgba(255,255,255,0.6)" />
            <TextInput
              value={searchValue}
              onChangeText={onSearchChange}
              placeholder={searchPlaceholder}
              placeholderTextColor="rgba(255,255,255,0.45)"
              style={styles.searchInput}
              autoCorrect={false}
              returnKeyType="search"
              accessibilityLabel={searchPlaceholder}
            />
            {searchValue ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => onSearchChange('')}>
                <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.55)" />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {notice ? <Text style={styles.notice} accessibilityRole="alert">{notice}</Text> : null}
        <FlatList
          data={items}
          keyExtractor={(item) => item.key}
          numColumns={4}
          style={styles.grid}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[styles.gridContent, { paddingBottom: floatingAction ? 118 : 40 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={5}
          removeClippedSubviews
          ListEmptyComponent={<Text style={styles.empty}>{emptyMessage}</Text>}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: Boolean(item.selected) }}
              onPress={item.onPress}
              onLongPress={getActions ? () => {
                actionItemRef.current = item;
                setActionItem(item);
              } : undefined}
              delayLongPress={320}
              style={{ width: itemWidth, height: itemWidth, marginBottom: GRID_GAP + 2 }}
            >
              <View style={[styles.thumbFrame, item.selected && styles.thumbFrameSelected]}>
                <View style={styles.thumbInner}>{item.thumbnail}</View>
              </View>
            </Pressable>
          )}
        />
        {floatingAction ? (
          <View pointerEvents="box-none" style={styles.floatingWrap}>
            {floatingAction}
          </View>
        ) : null}
      </Animated.View>

      <Modal
        visible={actionItem !== null}
        transparent
        animationType="fade"
        onRequestClose={() => { actionItemRef.current = null; setActionItem(null); }}
      >
        <View style={styles.actionModal}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => { actionItemRef.current = null; setActionItem(null); }}
            accessibilityRole="button"
            accessibilityLabel="Close effect actions"
          />
          <View style={styles.actionSheet}>
            <Text style={styles.actionTitle} numberOfLines={1}>{actionItem?.label}</Text>
            {actions.map((action) => (
              <Pressable
                key={action.key}
                accessibilityRole="button"
                accessibilityLabel={action.label}
                onPress={() => {
                  actionItemRef.current = null;
                  setActionItem(null);
                  action.onPress();
                }}
                style={styles.actionButton}
              >
                {action.icon ? (
                  <Ionicons name={action.icon} size={21} color={action.destructive ? '#FF453A' : '#FFFFFF'} />
                ) : null}
                <Text style={[styles.actionLabel, action.destructive && styles.actionLabelDestructive]}>{action.label}</Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel"
              onPress={() => { actionItemRef.current = null; setActionItem(null); }}
              style={[styles.actionButton, styles.actionCancel]}
            >
              <Text style={styles.actionLabel}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 70, elevation: 70, justifyContent: 'flex-end' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    backgroundColor: 'rgba(22,22,25,0.93)',
    overflow: 'hidden',
  },
  handleArea: { height: 20, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 36, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.32)' },
  tabRow: { alignItems: 'stretch', paddingHorizontal: 8, minHeight: 44 },
  tab: { alignItems: 'center', justifyContent: 'center' },
  iconTab: { width: 48, height: 44 },
  textTab: { paddingHorizontal: 11, height: 44 },
  tabText: { color: 'rgba(255,255,255,0.62)', fontSize: 16, fontWeight: '500' },
  tabTextActive: { color: '#FFFFFF', fontWeight: '800' },
  underline: { position: 'absolute', bottom: 1, height: 2.5, borderRadius: 2, backgroundColor: '#FFFFFF', left: 8, right: 8 },
  iconUnderline: { left: 13, right: 13 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 4,
    marginBottom: 2,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  searchInput: { flex: 1, color: '#FFFFFF', fontSize: 14, paddingVertical: 0 },
  topOverlay: { position: 'absolute', left: 0, right: 0, zIndex: 71, elevation: 71, paddingHorizontal: 16, paddingBottom: 10 },
  notice: { color: '#FFB4AB', fontSize: 12, fontWeight: '600', paddingHorizontal: 14, paddingBottom: 4 },
  grid: { flex: 1 },
  gridRow: { paddingHorizontal: GRID_PADDING, gap: GRID_GAP },
  gridContent: { paddingTop: 8 },
  thumbFrame: {
    flex: 1,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: 'transparent',
    padding: 2,
  },
  thumbFrameSelected: { borderColor: '#FFFFFF' },
  thumbInner: { flex: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: '#2A2A2E' },
  empty: { color: 'rgba(255,255,255,0.6)', fontSize: 14, textAlign: 'center', paddingVertical: 28 },
  floatingWrap: { position: 'absolute', left: 0, right: 0, bottom: 16, alignItems: 'center', zIndex: 5 },
  actionModal: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  actionSheet: {
    backgroundColor: '#1B1B1F',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 14,
    paddingBottom: 24,
    paddingHorizontal: 12,
  },
  actionTitle: { color: 'rgba(255,255,255,0.65)', fontSize: 13, fontWeight: '700', textAlign: 'center', marginBottom: 8 },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    minHeight: 52,
    borderRadius: 12,
  },
  actionLabel: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  actionLabelDestructive: { color: '#FF453A' },
  actionCancel: { marginTop: 6, backgroundColor: 'rgba(255,255,255,0.08)' },
});
