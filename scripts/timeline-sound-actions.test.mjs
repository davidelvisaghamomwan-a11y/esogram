import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const timeline = readFileSync('src/screens/TikTokStyleEditor/MultiTrackEditor.tsx', 'utf8');
const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');

test('selected soundtrack is rendered as its real waveform in a blue timeline lane', () => {
  assert.match(timeline, /musicWaveform\.map\(\(peak, index\)/);
  assert.match(timeline, /audioWaveformBar/);
  assert.match(timeline, /audioSelected: \{[^}]*backgroundColor: '#2867E8'/);
  assert.match(editor, /fetchAudiusWaveformPeaks\(music\.id\)/);
  assert.match(editor, /music=\{music\} musicWaveform=\{musicWaveform\}/);
});

test('selected soundtrack exposes the six timeline actions', () => {
  for (const action of ['adjust', 'replace', 'beats', 'volume', 'delete', 'fade']) {
    assert.ok(timeline.includes(`{ id: '${action}'`), `missing ${action} action`);
  }
  assert.match(timeline, /onPress=\{\(\) => onMusicControl\(action\.id\)\}/);
  assert.match(editor, /onAudio=\{openTimelineMusic\} onMusicControl=\{openTimelineMusicControl\}/);
  assert.match(editor, /if \(action === 'replace'\) \{ openTimelineMusic\(\); return; \}/);
  assert.match(editor, /if \(action === 'delete'\) \{ removeSound\(\); return; \}/);
  assert.match(editor, /if \(action === 'beats'\) \{[\s\S]*?openAutoCut\(\);/);
  assert.match(editor, /setSoundView\(action === 'adjust' \? 'trim' : action\)/);
});

test('timeline bottom toolbar is controlled by one mutually exclusive selection state', () => {
  assert.match(timeline, /useState<'clip' \| 'audio' \| null>\(null\)/);
  assert.match(timeline, /activeSelection === 'clip' \? <ScrollView/);
  assert.match(timeline, /activeSelection === 'audio' && music \? <ScrollView/);
  assert.match(timeline, /<FlatList horizontal data=\{tools\}/);
  assert.match(timeline, /onSelect=\{\(\) => \{ setActiveSelection\('clip'\); setEditNotice\(''\); onSelectClip\(clipIndex\); \}\}/);
  assert.match(timeline, /if \(music\) setActiveSelection\('audio'\)/);
  assert.match(timeline, /const collapseToolbar = useCallback\(\(\) => \{\s*setActiveSelection\(null\)/);
  assert.doesNotMatch(timeline, /editMode|musicSelected/);
  assert.equal((timeline.match(/musicActions\.map/g) ?? []).length, 1, 'audio controls have only one mount');
});

test('using an adjusted segment counts as an explicit soundtrack choice', () => {
  const trim = editor.slice(editor.indexOf('const useSoundTrim = useCallback'), editor.indexOf('const openVideoTool'));
  assert.match(trim, /pickerExplicitSelection\.current = true;\s*pickerSelectedMusicRef\.current = selected;/);
});
