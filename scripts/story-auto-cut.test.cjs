const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');
const { ALL_FORMATS, BlobSource, Input } = require('mediabunny');

function load(file) {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id === '../storyDuration') return load('lib/storyDuration.ts');
    return require(id);
  }, module, module.exports);
  return module.exports;
}

test('Story applies duration per item without modifying the Post timeline', () => {
  const { storyClip, storyCutNotice } = load('lib/media/storyCut.ts');
  const post = [
    { type: 'photo', sourceDuration: 3, start: 0, end: 3 },
    { type: 'video', sourceDuration: 72, start: 0, end: 72 },
    { type: 'video', sourceDuration: 12, start: 0, end: 12 },
  ];
  assert.deepEqual(post.map(storyClip).map(({ end }) => end), [15, 60, 12]);
  assert.deepEqual(post.map(({ end }) => end), [3, 72, 12]);
  assert.equal(storyCutNotice('video', 72), 'Trimmed to 1:00 for Story');
  assert.equal(storyCutNotice('photo', 3), '15s');
});

test('exported Story upload bytes stop at 60 seconds while the Post source keeps all 72', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'esogram-story-cut-'));
  try {
    const source = path.join(folder, 'original.mp4');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=96x64:r=25',
      '-f', 'lavfi', '-i', 'sine=sample_rate=48000', '-t', '72', '-c:v', 'libx264', '-bf', '0', '-g', '25',
      '-c:a', 'aac', '-movflags', '+faststart', source]);
    const original = fs.readFileSync(source);
    const url = URL.createObjectURL(new Blob([original], { type: 'video/mp4' }));
    try {
      const { exportStoryCut } = load('lib/media/exportStoryCut.web.ts');
      const story = await exportStoryCut(url, 60);
      try {
        const input = new Input({ source: new BlobSource(await (await fetch(story.uri)).blob()), formats: ALL_FORMATS });
        try {
          const video = await input.getPrimaryVideoTrack();
          assert.ok(video);
          assert.ok(await input.getPrimaryAudioTrack());
          assert.equal(await video.computeDuration(), 60);
          assert.equal(story.durationSec, 60);
        } finally { input.dispose(); }
      } finally { story.release(); }
      const post = new Input({ source: new BlobSource(await (await fetch(url)).blob()), formats: ALL_FORMATS });
      try { assert.equal(await (await post.getPrimaryVideoTrack()).computeDuration(), 72); }
      finally { post.dispose(); }
      assert.deepEqual(fs.readFileSync(source), original);
    } finally { URL.revokeObjectURL(url); }
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
