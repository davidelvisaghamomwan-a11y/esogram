/**
 * Beauty retouching controls.
 * Sliders for skin smoothing, whitening, eye enlargement, face slimming.
 */
import React from 'react';
import { StyleSheet, View, Text, Pressable } from 'react-native';
import { useTheme } from '@/lib/theme';

interface BeautyParams {
  skinSmoothness: number;
  whitening: number;
  eyeEnlargement: number;
  faceSlimming: number;
}

interface BeautyControlsProps {
  value: BeautyParams;
  onChange: (value: BeautyParams) => void;
}

const BEAUTY_CONTROLS: { key: keyof BeautyParams; label: string; icon: string }[] = [
  { key: 'skinSmoothness', label: 'Smooth', icon: '✨' },
  { key: 'whitening', label: 'Brighten', icon: '💡' },
  { key: 'eyeEnlargement', label: 'Eyes', icon: '👁️' },
  { key: 'faceSlimming', label: 'Slim', icon: '💫' },
];

export function BeautyControls({ value, onChange }: BeautyControlsProps) {
  const theme = useTheme();

  const updateValue = (key: keyof BeautyParams, newValue: number) => {
    onChange({ ...value, [key]: newValue });
  };

  const resetAll = () => {
    onChange({
      skinSmoothness: 0,
      whitening: 0,
      eyeEnlargement: 0,
      faceSlimming: 0,
    });
  };

  const hasAnyValue = Object.values(value).some((v) => v > 0);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: theme.textMuted }]}>
          Beauty Retouch
        </Text>
        {hasAnyValue && (
          <Pressable onPress={resetAll} style={styles.resetButton}>
            <Text style={[styles.resetText, { color: '#007AFF' }]}>Reset</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.controls}>
        {BEAUTY_CONTROLS.map(({ key, label, icon }) => (
          <View key={key} style={styles.controlRow}>
            <View style={styles.controlHeader}>
              <Text style={styles.icon}>{icon}</Text>
              <Text style={[styles.controlLabel, { color: theme.text }]}>
                {label}
              </Text>
              <Text style={[styles.controlValue, { color: theme.textMuted }]}>
                {Math.round(value[key] * 100)}%
              </Text>
            </View>
            <View style={styles.sliderContainer}>
              <View style={[styles.sliderTrack, { backgroundColor: theme.border }]}>
                <View
                  style={[
                    styles.sliderFill,
                    {
                      width: `${value[key] * 100}%`,
                      backgroundColor: '#007AFF',
                    },
                  ]}
                />
              </View>
              <View
                style={[
                  styles.sliderThumb,
                  {
                    left: `${value[key] * 100}%`,
                    backgroundColor: '#007AFF',
                  },
                ]}
              />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 16,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
  },
  resetButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '500',
  },
  controls: {
    gap: 12,
  },
  controlRow: {
    gap: 6,
  },
  controlHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  icon: {
    fontSize: 14,
  },
  controlLabel: {
    fontSize: 13,
    fontWeight: '500',
    flex: 1,
  },
  controlValue: {
    fontSize: 12,
    fontWeight: '600',
  },
  sliderContainer: {
    height: 24,
    justifyContent: 'center',
  },
  sliderTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
    borderRadius: 2,
  },
  sliderThumb: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
    marginLeft: -8,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});