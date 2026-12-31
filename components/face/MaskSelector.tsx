/**
 * Horizontal scrollable mask selector.
 * Shows mask thumbnails, tap to select, tap again to deselect.
 */
import React from 'react';
import { StyleSheet, ScrollView, Pressable, View, Text, Image } from 'react-native';
import { AR_MASKS, type ARMask } from '@/lib/masks';
import { useTheme } from '@/lib/theme';

interface MaskSelectorProps {
  selectedMask: ARMask | null;
  onSelect: (mask: ARMask | null) => void;
}

export function MaskSelector({ selectedMask, onSelect }: MaskSelectorProps) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.textMuted }]}>
        AR Masks {selectedMask ? `· ${selectedMask.name}` : ''}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scroll}>
        {/* No mask option */}
        <Pressable
          onPress={() => onSelect(null)}
          style={[
            styles.maskThumb,
            {
              borderColor: selectedMask === null ? '#00FF00' : theme.border,
              backgroundColor: selectedMask === null ? 'rgba(0,255,0,0.1)' : theme.surface,
            },
          ]}>
          <Text style={[styles.noMask, { color: theme.text }]}>✕</Text>
          <Text style={[styles.maskName, { color: theme.textMuted }]}>None</Text>
        </Pressable>

        {/* Mask options */}
        {AR_MASKS.map((mask) => {
          const isSelected = selectedMask?.id === mask.id;
          return (
            <Pressable
              key={mask.id}
              onPress={() => onSelect(isSelected ? null : mask)}
              style={[
                styles.maskThumb,
                {
                  borderColor: isSelected ? '#00FF00' : theme.border,
                  backgroundColor: isSelected ? 'rgba(0,255,0,0.1)' : theme.surface,
                },
              ]}>
              <Image
                source={mask.source}
                style={styles.maskImage}
                resizeMode="contain"
              />
              <Text
                numberOfLines={1}
                style={[styles.maskName, { color: theme.text }]}>
                {mask.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
    paddingHorizontal: 16,
  },
  scroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  maskThumb: {
    width: 64,
    height: 80,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
  },
  maskImage: {
    width: 40,
    height: 40,
  },
  noMask: {
    fontSize: 24,
  },
  maskName: {
    fontSize: 9,
    marginTop: 4,
    textAlign: 'center',
  },
});