const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const source = fs.readFileSync('lib/storyPhotoMessage.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', js)(mod, mod.exports);
const { sendStoryPhotoMessage } = mod.exports;

async function main() {
  const calls = [];
  const deps = {
    supportsBlocks: async () => true,
    prepare: async (uri) => { calls.push(['prepare', uri]); return 'prepared.jpg'; },
    openThread: async (id) => { calls.push(['thread', id]); return 'thread'; },
    upload: async (uri) => { calls.push(['upload', uri]); return { key: 'message/owner/photo.jpg' }; },
    send: async (...args) => { calls.push(['send', ...args]); return { id: 'saved' }; },
  };
  const input = { uri: 'file:///photo.png', recipientId: 'recipient', requestId: 'request-123' };
  await assert.rejects(() => sendStoryPhotoMessage(input, { ...deps, supportsBlocks: async () => false }));
  assert.equal(calls.length, 0, 'an older server cannot receive the attachment');
  assert.equal(await sendStoryPhotoMessage(input, deps), 'thread');
  assert.deepEqual(calls, [
    ['prepare', input.uri], ['thread', 'recipient'], ['upload', 'prepared.jpg'],
    ['send', 'thread', 'message/owner/photo.jpg', 'request-123'],
  ]);
  calls.length = 0;
  await assert.rejects(() => sendStoryPhotoMessage({ ...input, recipientId: '' }, deps));
  assert.equal(calls.length, 0);
  await assert.rejects(() => sendStoryPhotoMessage(input, { ...deps, openThread: async () => null }));
  assert.equal(calls.some((call) => call[0] === 'upload'), false);
  calls.length = 0;
  await assert.rejects(() => sendStoryPhotoMessage(input, { ...deps, send: async () => null }));
  assert.equal(calls.filter((call) => call[0] === 'upload').length, 1);
  console.log('Private story photo message checks passed');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
