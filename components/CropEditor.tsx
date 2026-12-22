/**
 * CropEditor — full-screen crop step for one photo or video frame.
 *
 * The brief fixes the four ratios: 9:16, 4:5, 1:1 and Original. The crop frame
 * previews the part that will be kept and draws the rule-of-thirds grid.
 *
 * On native, "Done" also writes a real cropped file with
 * expo-image-manipulator (centred crop), so the editor and the upload get the
 * pixels, not only the ratio. If the platform refuses (web CORS, unsupported
 * source) the ratio is kept and the original file is used: the flow never
 * stops on a failed crop.
 */
import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CROP_RATIOS, type CropRatio, type PickerAsset } from '@/lib/mediaPickerData';
import { PICKER_BLUE, type PickerTokens } from '@/lib/mediaPickerTheme';
import { clearResumeSection, getResumeSection, hydrateResumeState, saveResumeSection } from '@/lib/resumeState';

type Props = {
  visible: boolean;
  asset: PickerAsset | null;
  ratio: CropRatio;
  tokens: PickerTokens;
  onCancel: () => void;
  /** The chosen ratio and, when it worked, the cropped file uri. */
  onDone: (ratio: CropRatio, uri?: string) => void;
  exportCrop?: boolean;
};

export function CropEditor({ visible, asset, ratio, tokens, onCancel, onDone, exportCrop = true }: Props) {
  const insets = useSafeAreaInsets();
  const [chosen, setChosen] = useState<CropRatio>(ratio);
  const [busy, setBusy] = useState(false);
  const cropTouched = useRef(false);

  // The crop sheet can be open when Android kills the process. Restore the
  // chosen ratio from the small resume JSON and keep saving it on each tap.
  useEffect(() => {
    if (!visible) return;
    let alive = true;
    void hydrateResumeState().then(() => {
      if (!alive || !asset) return;
      const saved = getResumeSection('crop');
      if (!cropTouched.current) {
        if (saved?.uri === asset.uri && CROP_RATIOS.some((item) => item.id === saved.shape)) {
          setChosen(saved.shape as CropRatio);
        } else {
          setChosen(ratio);
        }
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, [asset, ratio, visible]);
  useEffect(() => {
    if (!visible || !asset || /^data:/i.test(asset.uri)) return;
    saveResumeSection('crop', { uri: asset.uri, shape: chosen });
  }, [asset, chosen, visible]);

  const active = CROP_RATIOS.find((item) => item.id === chosen) ?? CROP_RATIOS[3];

  /**
   * Crops the centre of the file to the chosen ratio.
   *
   * The crop box is the largest rectangle of that ratio inside the file, so a
   * portrait 9:16 clip keeps the middle band of a landscape frame.
   */
  const crop = async (): Promise<string | undefined> => {
    if (!asset || asset.type !== 'image' || !active.ratio) return undefined;
    const fileRatio = asset.width && asset.height ? asset.width / asset.height : 1;
    if (!asset.width || !asset.height) return undefined;

    let cropWidth = asset.width;
    let cropHeight = Math.round(cropWidth / active.ratio);
    if (cropHeight > asset.height) {
      cropHeight = asset.height;
      cropWidth = Math.round(cropHeight * active.ratio);
    }
    if (fileRatio === active.ratio) return undefined;

    try {
      const mod = await import('expo-image-manipulator');
      const result = await mod.manipulateAsync(
        asset.uri,
        [
          {
            crop: {
              originX: Math.max(0, Math.round((asset.width - cropWidth) / 2)),
              originY: Math.max(0, Math.round((asset.height - cropHeight) / 2)),
              width: cropWidth,
              height: cropHeight,
            },
          },
        ],
        { compress: 0.9, format: mod.SaveFormat.JPEG }
      );
      return result.uri;
    } catch {
      // Web demo images are remote and have no CORS headers; keep the ratio.
      return undefined;
    }
  };

  const finish = async () => {
    setBusy(true);
    const uri = exportCrop ? await crop() : undefined;
    setBusy(false);
    clearResumeSection('crop');
    onDone(chosen, uri);
  };
  const cancel = () => {
    clearResumeSection('crop');
    onCancel();
  };

  const frameRatio = active.ratio ?? (asset && asset.width && asset.height ? asset.width / asset.height : 1);
  // The frame fills the width of the stage, up to 300 wide.
  const frameWidth = 300;
  const frameHeight = Math.min(460, frameWidth / frameRatio);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={cancel}>
      <View style={[styles.root, { backgroundColor: '#000000', paddingTop: insets.top + 8 }]}>
        <View style={styles.header}>
          <Pressable onPress={cancel} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Cancel crop">
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.title}>Crop</Text>
          <Pressable onPress={() => void finish()} style={styles.headerButton} accessibilityRole="button" accessibilityLabel="Apply crop">
            <Text style={[styles.done, { color: busy ? tokens.muted : PICKER_BLUE }]}>{busy ? 'Saving…' : 'Done'}</Text>
          </Pressable>
        </View>

        <View style={styles.stage}>
          {asset ? (
            <View style={{ width: frameWidth, height: frameHeight }}>
              <Image source={{ uri: asset.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              {/* Rule-of-thirds grid. */}
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <View style={[styles.gridLine, { left: '33.33%', top: 0, bottom: 0, width: StyleSheet.hairlineWidth }]} />
                <View style={[styles.gridLine, { left: '66.66%', top: 0, bottom: 0, width: StyleSheet.hairlineWidth }]} />
                <View style={[styles.gridLine, { top: '33.33%', left: 0, right: 0, height: StyleSheet.hairlineWidth }]} />
                <View style={[styles.gridLine, { top: '66.66%', left: 0, right: 0, height: StyleSheet.hairlineWidth }]} />
              </View>
              <View style={styles.frame} pointerEvents="none" />
            </View>
          ) : null}
        </View>

        <View style={[styles.ratios, { paddingBottom: insets.bottom + 16 }]}>
          {CROP_RATIOS.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => { cropTouched.current = true; setChosen(item.id); }}
              style={[styles.ratio, chosen === item.id ? styles.ratioActive : null]}
              accessibilityRole="button"
              accessibilityState={{ selected: chosen === item.id }}
              accessibilityLabel={`Crop ${item.label}`}>
              <Text style={[styles.ratioText, chosen === item.id ? styles.ratioTextActive : null]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  headerButton: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  done: { fontSize: 16, fontWeight: '700' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  gridLine: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.45)' },
  frame: { ...StyleSheet.absoluteFillObject, borderWidth: 1, borderColor: 'rgba(255,255,255,0.8)' },
  ratios: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingTop: 12 },
  ratio: {
    minWidth: 64,
    minHeight: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  ratioActive: { backgroundColor: '#FFFFFF' },
  ratioText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  ratioTextActive: { color: '#000000' },
});
