import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DEFAULT_CAMERA_PREFERENCES,
  getCameraPreferences,
  setCameraPreferences,
  type CameraPreferences,
  type CameraTimer,
} from '@/lib/cameraPrefs';
import { goBack } from '@/utils/navigation';

export default function CameraSettingsScreen() {
  const insets = useSafeAreaInsets();
  const [prefs, setPrefs] = useState<CameraPreferences>(DEFAULT_CAMERA_PREFERENCES);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    void getCameraPreferences().then((value) => {
      if (active) {
        setPrefs(value);
        setReady(true);
      }
    });
    return () => { active = false; };
  }, []);

  const update = (patch: Partial<CameraPreferences>) => {
    setPrefs((current) => ({ ...current, ...patch }));
    void setCameraPreferences(patch);
  };

  const cycleTimer = () => {
    const next: CameraTimer = prefs.timer === 0 ? 3 : prefs.timer === 3 ? 10 : 0;
    update({ timer: next });
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => goBack('/create-flow/gallery?mode=story')} hitSlop={12} accessibilityLabel="Back">
          <Ionicons name="chevron-back" size={27} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.headerTitle}>Camera settings</Text>
        <View style={{ width: 27 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + 32 }}>
        <Text style={styles.intro}>Choose how the camera opens and how your capture tools behave.</Text>

        <Text style={styles.section}>CAMERA</Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.copy}>
              <Text style={styles.label}>Start in</Text>
              <Text style={styles.hint}>Choose the mode shown when the camera opens</Text>
            </View>
            <View style={styles.segment}>
              {(['photo', 'video'] as const).map((mode) => (
                <Pressable
                  key={mode}
                  disabled={!ready}
                  onPress={() => update({ defaultMode: mode })}
                  style={[styles.segmentButton, prefs.defaultMode === mode && styles.segmentActive]}>
                  <Text style={[styles.segmentText, prefs.defaultMode === mode && styles.segmentTextActive]}>
                    {mode === 'photo' ? 'Photo' : 'Video'}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <SettingSwitch title="Grid lines" hint="Show a 3 × 3 guide while framing a shot" value={prefs.grid} disabled={!ready} onChange={(grid) => update({ grid })} />
          <View style={styles.row}>
            <View style={styles.copy}>
              <Text style={styles.label}>Photo timer</Text>
              <Text style={styles.hint}>Delay before taking a photo</Text>
            </View>
            <Pressable disabled={!ready} onPress={cycleTimer} style={styles.valueButton}>
              <Text style={styles.valueText}>{prefs.timer === 0 ? 'Off' : prefs.timer + ' sec'}</Text>
              <Ionicons name="chevron-forward" size={17} color="#A8A8AD" />
            </Pressable>
          </View>
          <SettingSwitch title="Mirror front camera" hint="Keep selfie previews mirrored" value={prefs.mirrorFrontCamera} disabled={!ready} onChange={(mirrorFrontCamera) => update({ mirrorFrontCamera })} />
        </View>

        <Text style={styles.section}>CAPTURE TOOLS</Text>
        <View style={styles.card}>
          <SettingSwitch title="Soft selfie light" hint="Add a subtle preview light when using the front camera" value={prefs.beauty} disabled={!ready} onChange={(beauty) => update({ beauty })} />
          <SettingSwitch title="Portrait preview" hint="Add a soft edge vignette to the preview" value={prefs.portrait} disabled={!ready} onChange={(portrait) => update({ portrait })} />
          <SettingSwitch title="Dual camera preview" hint="Show the front camera in a small overlay while using the rear camera" value={prefs.dual} disabled={!ready} onChange={(dual) => update({ dual })} />
        </View>

        <Pressable
          onPress={() => {
            setPrefs(DEFAULT_CAMERA_PREFERENCES);
            void setCameraPreferences(DEFAULT_CAMERA_PREFERENCES);
          }}
          disabled={!ready}
          style={styles.reset}>
          <Text style={styles.resetText}>Reset camera settings</Text>
        </Pressable>
        <Text style={styles.footnote}>Your preferences are saved on this device and will be restored the next time you open Esogram.</Text>
      </ScrollView>
    </View>
  );
}

function SettingSwitch({ title, hint, value, disabled, onChange }: {
  title: string; hint: string; value: boolean; disabled?: boolean; onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <Text style={styles.label}>{title}</Text>
        <Text style={styles.hint}>{hint}</Text>
      </View>
      <Switch value={value} disabled={disabled} onValueChange={onChange} trackColor={{ false: '#39393D', true: '#3797F0' }} thumbColor="#FFFFFF" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  header: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  headerTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  intro: { color: '#A8A8AD', fontSize: 13, lineHeight: 19, marginTop: 16, marginBottom: 24 },
  section: { color: '#A8A8AD', fontSize: 12, fontWeight: '700', letterSpacing: 0.8, marginBottom: 9, marginTop: 8 },
  card: { backgroundColor: '#171719', borderRadius: 13, paddingHorizontal: 14, marginBottom: 22 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#343438' },
  copy: { flex: 1 },
  label: { color: '#FFFFFF', fontSize: 15, fontWeight: '500' },
  hint: { color: '#A8A8AD', fontSize: 12, lineHeight: 17, marginTop: 3 },
  segment: { flexDirection: 'row', backgroundColor: '#303034', padding: 3, borderRadius: 9 },
  segmentButton: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 7 },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { color: '#E5E5E7', fontSize: 12, fontWeight: '600' },
  segmentTextActive: { color: '#111111' },
  valueButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingLeft: 8 },
  valueText: { color: '#3797F0', fontSize: 14, fontWeight: '600' },
  reset: { alignItems: 'center', paddingVertical: 16 },
  resetText: { color: '#3797F0', fontSize: 14, fontWeight: '600' },
  footnote: { color: '#77777D', fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 4 },
});
