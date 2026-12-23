import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const raw = readFileSync('lib/editorMusicRule.ts', 'utf8');
const js = ts.transpileModule(raw, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function('require', 'exports', 'module', js)(() => ({}), mod.exports, mod);
const { originalSoundName, soundPillLabel, musicMixLevels, trackToMusic, chooseAutoCutMusic } = mod.exports;

const track = (id, title = `Song ${id}`) => ({
  id, title, artist: `Artist ${id}`, durationSec: 90, mood: 'Trending',
  previewUrl: `https://x/${id}`, artworkUrl: null,
});
const music = (id) => trackToMusic(track(id), 10);

test('no added music: original video sound plays and the pill shows the media name', () => {
  assert.equal(originalSoundName('/cache/KYLIZ_BLUE%20SONG.mp4', null), 'KYLIZ_BLUE SONG');
  assert.equal(originalSoundName('/cache/x.mov', 'KYLIZ_BLUE_REEL.mov'), 'KYLIZ_BLUE_REEL');
  assert.equal(soundPillLabel(null, 'KYLIZ_BLUE_REEL'), 'KYLIZ_BLUE_REEL');
  assert.equal(soundPillLabel(null, null), 'Add music');
  const levels = musicMixLevels({ music: null, musicMuted: false, musicVolume: 0.5, originalLevel: 1, originalAvailable: true });
  assert.equal(levels.addedMusicActive, false);
  assert.equal(levels.originalLevel, 1);
});

test('added music plays one song only: original video sound is muted', () => {
  const levels = musicMixLevels({ music: music('one'), musicMuted: false, musicVolume: 0.5, originalLevel: 1, originalAvailable: true });
  assert.equal(levels.addedMusicActive, true);
  assert.equal(levels.originalLevel, 0);
  assert.equal(soundPillLabel(music('one'), 'KYLIZ_BLUE_REEL'), 'Song one - Artist one');
});

test('muted or absent added music returns to original sound', () => {
  const muted = musicMixLevels({ music: music('one'), musicMuted: true, musicVolume: 0, originalLevel: 1, originalAvailable: true });
  assert.equal(muted.addedMusicActive, false);
  assert.equal(muted.originalLevel, 1);
  const removed = musicMixLevels({ music: null, musicMuted: false, musicVolume: 0.5, originalLevel: 1, originalAvailable: true });
  assert.equal(removed.addedMusicActive, false);
  assert.equal(removed.originalLevel, 1);
});

test('AutoCut preset picks real catalogue music, original preset returns null', () => {
  const rows = [track('a'), track('b'), track('c')];
  assert.equal(chooseAutoCutMusic('original', rows, {}, {}, 15), null);
  assert.equal(chooseAutoCutMusic('beat_15s', rows, {}, {}, 15).id, 'a');
  assert.equal(chooseAutoCutMusic('fast_punch', rows, {}, {}, 15).id, 'b');
  assert.equal(chooseAutoCutMusic('slow_cinematic', rows, {}, {}, 30).id, 'c');
  assert.equal(chooseAutoCutMusic('beat_15s', [], { r1: track('r1') }, {}, 15).id, 'r1');
  assert.equal(chooseAutoCutMusic('beat_15s', [], {}, {}, 15), null);
});

test('editor wiring: video keeps original sound until template, AutoCut or manual song', () => {
  assert.match(editor, /import \{ chooseAutoCutMusic, musicMixLevels, originalSoundName, soundPillLabel, type MusicOwner \} from '@\/lib\/editorMusicRule';/);
  const autoBlock = editor.slice(editor.indexOf('// Automatic first song for a new edit'), editor.indexOf('// Keep the saved music clip matched'));
  assert.match(autoBlock, /if \(picked\.some\(\(item\) => item\.type === 'video'\)\) return;/, 'video is not auto-filled with a catalogue song');
  assert.match(editor, /const \{ addedMusicActive \} = musicMixLevels\(\{ music, musicMuted, musicVolume, originalLevel, originalAvailable: originalVideoAvailable \}\);/);
  assert.match(editor, /const videoVolume = originalVideoAvailable && !addedMusicActive \? originalLevel : 0;/, 'final export uses the same one-song levels');
  assert.match(editor, /const originalPreviewLevel = originalAudioAvailable && !addedMusicActive \? originalLevel : 0;/, 'preview mutes original while added music plays');
  assert.match(editor, /useState\(1\);\s*\n\s*const templateLookupAudioRef/s, 'original video sound starts at full volume');
});

test('editor wiring: pill, template, AutoCut and X all follow the music rule', () => {
  assert.match(editor, /\{soundPillLabel\(music, originalSound\)\}/, 'pill shows original name or selected song name');
  assert.match(editor, /\{music \|\| clip\.type === 'video' \? \(/, 'original video pill keeps the X button');
  assert.match(editor, /const originalSound = clip\?\.type === 'video'\s*\n\s*\? originalSoundName\(/, 'original name comes from the current video file');

  const templateBlock = editor.slice(editor.indexOf('const applyTemplate ='), editor.indexOf('useEffect(() => {\n    const initial = initialAudio?.template'));
  assert.match(templateBlock, /if \(!choice\) \{\s*\n\s*nextMusic = null;/, 'No-template returns to original sound, not template music');
  assert.match(templateBlock, /nextOwner = 'template';/, 'template music is marked as template-owned');
  assert.match(templateBlock, /committedMusicOwnerRef\.current = nextOwner;\s*\n\s*musicOwnerRef\.current = nextOwner;/, 'template music replaces the old song');

  const autoCutBlock = editor.slice(editor.indexOf('const applyAutoCut ='), editor.indexOf('const openAutoCut ='));
  assert.match(autoCutBlock, /const nextMusic = chooseAutoCutMusic\(preset, library\.tracks, library\.recentTracks, library\.savedTracks, duration\);/, 'AutoCut picks its own music');
  assert.match(autoCutBlock, /if \(nextMusic && preset !== 'original'\)/, 'AutoCut changes music when a cut preset is applied');
  assert.match(autoCutBlock, /setMusic\(nextMusic\);/, 'AutoCut music becomes the active song');
  assert.match(autoCutBlock, /const resetAutoCut = useCallback[\s\S]*?if \(musicOwnerRef\.current === 'autocut'\)[\s\S]*?setMusic\(null\);/, 'removing AutoCut returns to original sound');

  const removeBlock = editor.slice(editor.indexOf('const removeSound = useCallback'), editor.indexOf('const toggleMusicMuted'));
  assert.match(removeBlock, /musicOwnerRef\.current = 'original';/, 'X marks original sound as active');
  assert.match(removeBlock, /setMusic\(null\);/, 'X removes added or template music');

  const applySoundBlock = editor.slice(editor.indexOf('const applySound = useCallback'), editor.indexOf('// Automatic first song for a new edit'));
  assert.ok((applySoundBlock.match(/musicOwnerRef\.current = 'manual';/g) || []).length >= 2, 'manual music sheet picks are marked manual');
});

test('editor wiring: final post uses preview music choice and original volume default', () => {
  assert.match(editor, /const defaultMusicLevel = originalAudioAvailable \? 0\.5 : 0\.4;/);
  assert.match(editor, /const musicLevel = chosenMusicLevel \?\? defaultMusicLevel;/);
  assert.match(editor, /music: usingOriginalAudio \? null : music,/, 'no added music posts as original video sound');
  assert.match(editor, /musicVolume,\n\s*musicMuted,\n\s*videoVolume: voiceover && !keepOriginalSound \? 0 : videoVolume,/, 'reel mix sends the preview video/music volumes');
});
