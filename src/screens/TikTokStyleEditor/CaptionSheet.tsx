import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { formatDuration } from '@/src/utils/format';
import { editorChromeColors as chrome } from '@/lib/theme';
import type { CaptionItem, CaptionStyleSettings } from './editorData';
import {
  CAPTION_BACKGROUNDS,
  CAPTION_COLORS,
  CAPTION_FONTS,
  CAPTION_LANGUAGES,
  captionLanguageLabel,
} from './captionModel';

type CaptionSheetStatus = 'idle' | 'generating' | 'ready' | 'error';

export type CaptionSheetProps = {
  captions: CaptionItem[];
  language: string;
  style: CaptionStyleSettings;
  status: CaptionSheetStatus;
  progress: number;
  error: string | null;
  notice: string | null;
  selectedId: string | null;
  editingId: string | null;
  busy?: boolean;
  onClose: () => void;
  onDone: () => void;
  onGenerate: (language?: string) => void;
  onSelectLine: (id: string) => void;
  onEditText: (id: string, text: string) => void;
  onEndEdit: () => void;
  onDeleteLine: (id: string) => void;
  onDeleteLines: (ids: string[]) => void;
  onSplitLine: (id: string) => void;
  onMergeNext: (id: string) => void;
  onLanguageChange: (code: string) => void;
  onStyleChange: (patch: Partial<CaptionStyleSettings>) => void;
  onRemoveFillers: () => void;
};

type SubPanel = 'list' | 'language' | 'style';

const BLUE = chrome.primary;
const PANEL = chrome.surfaceRaised;

export function CaptionSheet({
  captions, language, style, status, progress, error, notice, selectedId, editingId, busy,
  onClose, onDone, onGenerate, onSelectLine, onEditText, onEndEdit, onDeleteLine, onDeleteLines, onSplitLine, onMergeNext,
  onLanguageChange, onStyleChange, onRemoveFillers,
}: CaptionSheetProps) {
  const [panel, setPanel] = useState<SubPanel>('list');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const generating = status === 'generating';

  useEffect(() => {
    setBulkIds((current) => {
      const next = current.filter((id) => captions.some((item) => item.id === id));
      return next.length === current.length ? current : next;
    });
    if (bulkMode && captions.length === 0) setBulkMode(false);
  }, [bulkMode, captions]);

  const startBulkEdit = () => {
    onEndEdit();
    setBulkIds([]);
    setBulkMode(true);
  };

  const cancelBulkEdit = () => {
    setBulkIds([]);
    setBulkMode(false);
  };

  const toggleBulkLine = (id: string) => {
    setBulkIds((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  };

  const toggleAllLines = () => {
    setBulkIds((current) => (current.length === captions.length ? [] : captions.map((item) => item.id)));
  };

  const deleteBulkLines = () => {
    if (!bulkIds.length) return;
    const count = bulkIds.length;
    onDeleteLines(bulkIds);
    setBulkIds([]);
    if (count >= captions.length) setBulkMode(false);
  };

  const confirmClearAll = () => {
    if (!captions.length) return;
    Alert.alert('Clear all captions?', 'This deletes every caption line.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear all', style: 'destructive', onPress: () => {
        onDeleteLines(captions.map((item) => item.id));
        setBulkIds([]);
        setBulkMode(false);
      } },
    ], { cancelable: true });
  };

  const openLineMenu = (item: CaptionItem) => {
    Alert.alert(item.text || 'Caption line', undefined, [
      { text: 'Split at playhead', onPress: () => onSplitLine(item.id) },
      { text: 'Merge with next line', onPress: () => onMergeNext(item.id) },
      { text: 'Delete line', style: 'destructive', onPress: () => onDeleteLine(item.id) },
    ], { cancelable: true });
  };

  const pickLanguage = (code: string) => {
    onLanguageChange(code);
    setPanel('list');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
      <View style={styles.header}>
        {bulkMode ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Cancel bulk edit" hitSlop={10} onPress={cancelBulkEdit} style={styles.headerButton}>
            <Text style={styles.done}>Cancel</Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Close captions" hitSlop={10} onPress={onClose} style={styles.headerButton}>
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </Pressable>
        )}
        <Text style={styles.title}>{bulkMode ? 'Select captions' : 'Edit captions'}</Text>
        {bulkMode ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Delete selected captions, ${bulkIds.length}`}
            accessibilityState={{ disabled: bulkIds.length === 0 }} disabled={bulkIds.length === 0}
            hitSlop={10} onPress={deleteBulkLines} style={styles.headerButton}>
            <Text style={[styles.done, styles.deleteText, bulkIds.length === 0 && styles.disabled]}>
              Delete{bulkIds.length ? ` (${bulkIds.length})` : ''}
            </Text>
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" accessibilityLabel="Done editing captions" hitSlop={10} onPress={onDone} style={styles.headerButton}>
            <Text style={styles.done}>Done</Text>
          </Pressable>
        )}
      </View>

      {panel === 'language' ? (
        <ScrollView style={styles.body} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>Language</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to captions" onPress={() => setPanel('list')} style={styles.panelBack}>
              <Text style={styles.panelBackText}>Back</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>Generate captions again in the chosen language.</Text>
          {CAPTION_LANGUAGES.map((item) => {
            const selected = language === item.code;
            return (
              <Pressable key={item.code} accessibilityRole="button" accessibilityState={{ selected }}
                onPress={() => pickLanguage(item.code)} disabled={busy || generating}
                style={[styles.optionRow, selected && styles.optionRowSelected]}>
                <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{item.label}</Text>
                {selected ? <Ionicons name="checkmark" size={20} color={BLUE} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      ) : panel === 'style' ? (
        <ScrollView style={styles.body} contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
          <View style={styles.panelHead}>
            <Text style={styles.panelTitle}>Style</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to captions" onPress={() => setPanel('list')} style={styles.panelBack}>
              <Text style={styles.panelBackText}>Done</Text>
            </Pressable>
          </View>
          <Text style={styles.styleLabel}>Font</Text>
          <View style={styles.chipRow}>
            {CAPTION_FONTS.map((font) => {
              const selected = style.font === font.id;
              return <Pressable key={font.id} accessibilityRole="button" accessibilityState={{ selected }}
                onPress={() => onStyleChange({ font: font.id })} style={[styles.chip, selected && styles.chipSelected]}>
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{font.label}</Text>
              </Pressable>;
            })}
          </View>
          <Text style={styles.styleLabel}>Colour</Text>
          <View style={styles.swatchRow}>
            {CAPTION_COLORS.map((color) => {
              const selected = style.color === color;
              return <Pressable key={color} accessibilityRole="button" accessibilityLabel={`Caption colour ${color}`}
                accessibilityState={{ selected }} onPress={() => onStyleChange({ color })}
                style={[styles.swatch, { backgroundColor: color }, selected && styles.swatchSelected]} />;
            })}
          </View>
          <Text style={styles.styleLabel}>Background</Text>
          <View style={styles.swatchRow}>
            {CAPTION_BACKGROUNDS.map((background) => {
              const selected = style.background === background;
              return <Pressable key={background} accessibilityRole="button"
                accessibilityLabel={background === 'transparent' ? 'No background' : `Caption background ${background}`}
                accessibilityState={{ selected }} onPress={() => onStyleChange({ background })}
                style={[styles.swatch, { backgroundColor: background === 'transparent' ? '#3A3A3A' : background }, selected && styles.swatchSelected]}>
                {background === 'transparent' ? <Ionicons name="close" size={14} color="#AAAAAA" /> : null}
              </Pressable>;
            })}
          </View>
          <Text style={styles.styleLabel}>Size</Text>
          <View style={styles.chipRow}>
            {(['S', 'M', 'L'] as const).map((size) => {
              const selected = style.size === size;
              return <Pressable key={size} accessibilityRole="button" accessibilityState={{ selected }}
                onPress={() => onStyleChange({ size })} style={[styles.chip, selected && styles.chipSelected]}>
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{size === 'S' ? 'Small' : size === 'M' ? 'Medium' : 'Large'}</Text>
              </Pressable>;
            })}
          </View>
          <Text style={styles.styleLabel}>Position</Text>
          <View style={styles.chipRow}>
            {(['top', 'middle', 'bottom'] as const).map((position) => {
              const selected = style.position === position;
              return <Pressable key={position} accessibilityRole="button" accessibilityState={{ selected }}
                onPress={() => onStyleChange({ position })} style={[styles.chip, selected && styles.chipSelected]}>
                <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{position[0].toUpperCase() + position.slice(1)}</Text>
              </Pressable>;
            })}
          </View>
          <View style={styles.highlightRow}>
            <View style={styles.highlightText}>
              <Text style={styles.styleLabel}>Word highlight</Text>
              <Text style={styles.hint}>Colour the word while it is spoken.</Text>
            </View>
            <Pressable accessibilityRole="switch" accessibilityLabel="Word highlight" accessibilityState={{ checked: style.highlight }}
              onPress={() => onStyleChange({ highlight: !style.highlight })}
              style={[styles.toggle, style.highlight && styles.toggleOn]}>
              <View style={[styles.toggleKnob, style.highlight && styles.toggleKnobOn]} />
            </Pressable>
          </View>
          {style.highlight ? (
            <View style={styles.swatchRow}>
              {CAPTION_COLORS.map((color) => {
                const selected = style.highlightColor === color;
                return <Pressable key={`highlight-${color}`} accessibilityRole="button" accessibilityLabel={`Highlight colour ${color}`}
                  accessibilityState={{ selected }} onPress={() => onStyleChange({ highlightColor: color })}
                  style={[styles.swatch, { backgroundColor: color }, selected && styles.swatchSelected]} />;
              })}
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <View style={styles.body}>
          {captions.length === 0 ? (
            <ScrollView contentContainerStyle={styles.empty} keyboardShouldPersistTaps="handled">
              <Text style={styles.hint}>Reads the original sound and your voiceover. Pick the language, then generate.</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Caption language, ${captionLanguageLabel(language)}`}
                disabled={busy || generating} onPress={() => setPanel('language')} style={styles.languageButton}>
                <Ionicons name="globe-outline" size={19} color="#FFFFFF" />
                <Text style={styles.languageButtonText}>{captionLanguageLabel(language)}</Text>
                <Ionicons name="chevron-down" size={17} color="#AAAAAA" />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Generate captions" disabled={busy || generating}
                onPress={() => onGenerate(language)} style={[styles.generateButton, (busy || generating) && styles.disabled]}>
                <Ionicons name="sparkles" size={19} color="#FFFFFF" />
                <Text style={styles.generateText}>{generating ? `Generating captions ${progress}%` : 'Generate captions'}</Text>
              </Pressable>
              {generating ? <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.max(4, Math.min(100, progress))}%` }]} /></View> : null}
            </ScrollView>
          ) : (
            <>
              {generating ? (
                <View style={styles.progressWrap}>
                  <View style={styles.progressRow}>
                    <Text style={styles.progressText}>Generating captions</Text>
                    <Text style={styles.progressText}>{progress}%</Text>
                  </View>
                  <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.max(4, Math.min(100, progress))}%` }]} /></View>
                </View>
              ) : null}
              <ScrollView contentContainerStyle={styles.listContent} keyboardShouldPersistTaps="handled">
                {captions.map((item) => {
                  const selected = selectedId === item.id;
                  const editing = editingId === item.id;
                  const bulkChecked = bulkIds.includes(item.id);
                  return bulkMode ? (
                    <Pressable key={item.id} accessibilityRole="checkbox" accessibilityState={{ checked: bulkChecked }}
                      accessibilityLabel={`Select caption ${formatDuration(item.start)} ${item.text}`}
                      onPress={() => toggleBulkLine(item.id)} style={[styles.lineRow, bulkChecked && styles.lineSelected]}>
                      <Ionicons name={bulkChecked ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={bulkChecked ? BLUE : '#8E8E93'} />
                      <Text style={styles.time}>{formatDuration(item.start)}</Text>
                      <Text style={styles.lineText}>{item.text || 'Empty caption'}</Text>
                    </Pressable>
                  ) : editing ? (
                    <View key={item.id} style={[styles.lineRow, styles.lineSelected]}>
                      <Text style={styles.time}>{formatDuration(item.start)}</Text>
                      <TextInput
                        value={item.text}
                        onChangeText={(text) => onEditText(item.id, text)}
                        onBlur={onEndEdit}
                        autoFocus
                        multiline
                        maxLength={160}
                        selectTextOnFocus
                        placeholder="Caption text"
                        placeholderTextColor="#777777"
                        style={styles.lineInput}
                      />
                    </View>
                  ) : (
                    <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Caption ${formatDuration(item.start)} ${item.text}`}
                      accessibilityState={{ selected }} onPress={() => onSelectLine(item.id)} onLongPress={() => openLineMenu(item)}
                      delayLongPress={350} style={[styles.lineRow, selected && styles.lineSelected]}>
                      <Text style={styles.time}>{formatDuration(item.start)}</Text>
                      <Text style={styles.lineText}>{item.text || 'Empty caption'}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </>
          )}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        </View>
      )}

      {panel === 'list' && bulkMode && captions.length > 0 ? (
        <View style={styles.bulkFooter}>
          <Pressable accessibilityRole="button" accessibilityLabel={bulkIds.length === captions.length ? 'Clear selection' : 'Select all captions'}
            onPress={toggleAllLines} style={styles.bulkButton}>
            <Text style={styles.bulkButtonText}>{bulkIds.length === captions.length ? 'Clear selection' : 'Select all'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Clear all captions" onPress={confirmClearAll} style={[styles.bulkButton, styles.bulkDanger]}> 
            <Text style={[styles.bulkButtonText, styles.deleteText]}>Clear all captions</Text>
          </Pressable>
        </View>
      ) : null}

      {panel === 'list' && !bulkMode ? (
        <View style={styles.toolsRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Language" onPress={() => setPanel('language')} style={styles.tool}>
            <Ionicons name="globe-outline" size={24} color="#FFFFFF" />
            <Text style={styles.toolLabel}>Language</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Style" onPress={() => setPanel('style')} style={styles.tool}>
            <Ionicons name="sparkles-outline" size={24} color="#FFFFFF" />
            <Text style={styles.toolLabel}>Style</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Remove filler words" disabled={busy || generating || captions.length === 0}
            onPress={onRemoveFillers} style={[styles.tool, (busy || generating || captions.length === 0) && styles.disabled]}>
            <Ionicons name="brush-outline" size={24} color="#FFFFFF" />
            <Text style={styles.toolLabel}>Remove filler words</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Bulk edit captions" disabled={busy || generating || captions.length === 0}
            onPress={startBulkEdit} style={[styles.tool, (busy || generating || captions.length === 0) && styles.disabled]}>
            <Ionicons name="checkmark-done-outline" size={24} color="#FFFFFF" />
            <Text style={styles.toolLabel}>Bulk edit</Text>
          </Pressable>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#121212', borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  header: { height: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  headerButton: { minWidth: 58, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  done: { color: BLUE, fontSize: 17, fontWeight: '700' },
  body: { flex: 1, minHeight: 0 },
  listContent: { paddingHorizontal: 16, paddingBottom: 12, gap: 4 },
  empty: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 10, gap: 9 },
  hint: { color: '#A1A1AA', fontSize: 13, lineHeight: 18 },
  languageButton: { minHeight: 44, borderRadius: 14, backgroundColor: PANEL, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  languageButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', flex: 1 },
  generateButton: { minHeight: 46, borderRadius: 16, backgroundColor: '#FE2C55', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  generateText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  disabled: { opacity: 0.5 },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: '#2C2C2E', overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: BLUE },
  progressWrap: { paddingHorizontal: 16, paddingBottom: 8, gap: 6 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between' },
  progressText: { color: '#A1A1AA', fontSize: 12 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, minHeight: 46 },
  lineSelected: { backgroundColor: '#2F2F2F' },
  time: { color: '#8E8E93', fontSize: 14, fontVariant: ['tabular-nums'], minWidth: 40 },
  lineText: { color: '#FFFFFF', fontSize: 17, flex: 1, fontWeight: '500' },
  lineInput: { color: '#FFFFFF', fontSize: 17, flex: 1, padding: 0, maxHeight: 96, fontWeight: '500' },
  notice: { color: '#A1A1AA', fontSize: 13, paddingHorizontal: 16, paddingBottom: 6 },
  error: { color: '#FF6B6B', fontSize: 13, paddingHorizontal: 16, paddingBottom: 6 },
  toolsRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#2C2C2E' },
  tool: { flex: 1, minHeight: 68, borderRadius: 16, backgroundColor: PANEL, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, gap: 4 },
  toolLabel: { color: '#FFFFFF', fontSize: 10, lineHeight: 12, fontWeight: '600', textAlign: 'center' },
  bulkFooter: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#2C2C2E' },
  bulkButton: { flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: PANEL, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  bulkDanger: { backgroundColor: '#3A1F24' },
  bulkButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  deleteText: { color: '#FF6B6B' },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  panelTitle: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  panelBack: { minHeight: 40, minWidth: 54, alignItems: 'flex-end', justifyContent: 'center' },
  panelBackText: { color: BLUE, fontSize: 16, fontWeight: '700' },
  optionRow: { minHeight: 48, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  optionRowSelected: { backgroundColor: '#2F2F2F' },
  optionText: { color: '#FFFFFF', fontSize: 16 },
  optionTextSelected: { fontWeight: '700' },
  styleLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', marginTop: 10 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: 12, backgroundColor: PANEL, alignItems: 'center', justifyContent: 'center' },
  chipSelected: { backgroundColor: BLUE },
  chipText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: '#FFFFFF' },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  swatch: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: 'rgba(255,255,255,0.25)', alignItems: 'center', justifyContent: 'center' },
  swatchSelected: { borderWidth: 3, borderColor: BLUE },
  highlightRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 8 },
  highlightText: { flex: 1, gap: 2 },
  toggle: { width: 50, height: 30, borderRadius: 15, backgroundColor: '#3A3A3C', padding: 3, justifyContent: 'center' },
  toggleOn: { backgroundColor: BLUE },
  toggleKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
  toggleKnobOn: { alignSelf: 'flex-end' },
});
