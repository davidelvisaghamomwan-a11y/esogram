/** Home tab with the Esogram logo, the + Create button (top-left) and the Create sheet. */
import { Ionicons } from '@expo/vector-icons';
import {
  BottomSheetBackdrop,
  BottomSheetModal,
  BottomSheetView,
  type BottomSheetBackdropProps,
} from '@gorhom/bottom-sheet';
import { useCallback, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MainTabScreenProps } from '../navigation/types';
import { colors, radius, TOUCH } from '../theme';
import type { CreateMode } from '../types/create';

type SheetOption = {
  mode: CreateMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  opensCamera: boolean;
};

const CREATE_OPTIONS: SheetOption[] = [
  { mode: 'reel', label: 'Reel', icon: 'film-outline', opensCamera: false },
  { mode: 'post', label: 'Post', icon: 'image-outline', opensCamera: false },
  { mode: 'story', label: 'Story', icon: 'add-circle-outline', opensCamera: true },
  { mode: 'live', label: 'Live', icon: 'radio-outline', opensCamera: true },
  { mode: 'edits-pro', label: 'Edits Pro', icon: 'cut-outline', opensCamera: false },
];

export default function HomeScreen({ navigation }: MainTabScreenProps<'Home'>) {
  const insets = useSafeAreaInsets();
  const sheetRef = useRef<BottomSheetModal>(null);

  const openCreate = useCallback(() => {
    sheetRef.current?.present();
  }, []);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop {...props} appearsOnIndex={0} disappearsOnIndex={-1} pressBehavior="close" />
    ),
    []
  );

  const pickMode = (option: SheetOption) => {
    sheetRef.current?.dismiss();
    if (option.opensCamera) {
      navigation.navigate('Camera', { mode: option.mode });
    } else {
      navigation.navigate('GalleryPicker', { mode: option.mode });
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.plusButton}
          onPress={openCreate}
          accessibilityRole="button"
          accessibilityLabel="Create">
          <Ionicons name="add" size={30} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.logo}>Esogram</Text>
      </View>

      <View style={styles.empty}>
        <Ionicons name="sparkles-outline" size={40} color={colors.secondary} />
        <Text style={styles.emptyTitle}>Your feed is ready</Text>
        <Text style={styles.emptyText}>Tap + to make a Reel, Post, Story or a Live video.</Text>
      </View>

      <BottomSheetModal
        ref={sheetRef}
        snapPoints={['42%']}
        backdropComponent={renderBackdrop}
        backgroundStyle={styles.sheetBg}
        handleIndicatorStyle={styles.sheetHandle}>
        <BottomSheetView style={styles.sheetContent}>
          <Text style={styles.sheetTitle}>Create</Text>
          <View style={styles.optionsRow}>
            {CREATE_OPTIONS.map((option) => (
              <TouchableOpacity
                key={option.mode}
                style={styles.option}
                onPress={() => pickMode(option)}
                accessibilityRole="button"
                accessibilityLabel={option.label}>
                <View
                  style={[
                    styles.optionIcon,
                    option.mode === 'edits-pro' ? styles.optionIconPro : null,
                  ]}>
                  <Ionicons
                    name={option.icon}
                    size={24}
                    color={option.mode === 'edits-pro' ? colors.firstDraft : colors.text}
                  />
                </View>
                <Text
                  style={[
                    styles.optionLabel,
                    option.mode === 'edits-pro' ? { color: colors.firstDraft } : null,
                  ]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </BottomSheetView>
      </BottomSheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    height: 56,
    gap: 4,
  },
  plusButton: {
    width: TOUCH,
    height: TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: TOUCH / 2,
  },
  logo: {
    color: colors.text,
    fontSize: 28,
    fontWeight: '800',
    fontStyle: 'italic',
    letterSpacing: -0.8,
  },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  emptyText: {
    color: colors.secondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  sheetBg: {
    backgroundColor: colors.sheet,
  },
  sheetHandle: {
    backgroundColor: '#444444',
    width: 40,
  },
  sheetContent: {
    flex: 1,
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  sheetTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 16,
  },
  optionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 18,
  },
  option: {
    width: '33.33%',
    alignItems: 'center',
    gap: 8,
  },
  optionIcon: {
    width: 60,
    height: 60,
    borderRadius: radius.md,
    backgroundColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionIconPro: {
    borderWidth: 1,
    borderColor: colors.firstDraft,
  },
  optionLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
});
