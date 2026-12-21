import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legacyReelHandoff } from '../src/navigation/legacyReelHandoff.ts';

const blank = {
  video: null, duration: 15, trim: { start: 0, end: 0 }, clips: [], speed: 1,
  texts: [], stickers: [], audio: null, cover: null, effect: null,
  mix: { originalVolume: 20, musicVolume: 90 },
};
const create = { media: [], caption: '', audience: 'Everyone', music: null, reelCover: null };

test('empty handoff reopens the picker; several newly picked videos reach the same editor intact', () => {
  assert.equal(legacyReelHandoff(blank, create), null);
  const draft = legacyReelHandoff(blank, { ...create, media: [
    { type: 'video', uri: 'file:///first.mp4', duration: 9, width: 1080, height: 1920 },
    { type: 'video', uri: 'file:///second.mp4', duration: 12, width: 720, height: 1280 },
  ] });
  assert.deepEqual(draft.clips.map(({uri, start, end}) => [uri, start, end]),
    [['file:///first.mp4', 0, 9], ['file:///second.mp4', 0, 12]]);
  assert.equal(draft.videoVolume, 1);
});

test('carries a split legacy timeline, audio mix, cover, text and audience into the shared draft', () => {
  const draft = legacyReelHandoff({
    ...blank, video: 'file:///reel.mp4', speed: 2, duration: 20,
    clips: [{id: 'part-1', start: 4, end: 8}, {id: 'part-2', start: 12, end: 17}],
    cover: 'file:///cover.jpg', audio: { id: 'song', title: 'Song', artist: 'Artist', url: 'https://example.com/song.mp3' },
    texts: [{id: 'message', text: 'Hello', font: 'strong', color: '#FFF', style: 'box',
      x: 0.5, y: 0.6, size: 22, rotation: 90, start: 0, end: 2}],
  }, { ...create, caption: 'Draft caption', audience: 'Close friends' });
  assert.deepEqual(draft.clips.map(({ start, end }) => [start, end]), [[4, 8], [12, 17]]);
  assert.equal(draft.speed, 2);
  assert.equal(draft.audience, 'CLOSE_FRIENDS');
  assert.equal(draft.caption, 'Draft caption');
  assert.equal(draft.cover.uri, 'file:///cover.jpg');
  assert.equal(draft.music.id, 'song');
  assert.equal(draft.videoVolume, 0.2);
  assert.equal(draft.texts[0].rotation, Math.PI / 2);
  assert.equal(draft.texts[0].font, 'Bold');
});
