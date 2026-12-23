import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abortable } from '../lib/abortable.ts';

test('resume deadline releases the caller even when the provider never responds', async () => {
  const controller = new AbortController();
  const pending = abortable(new Promise(() => {}), controller.signal);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});

test('an aborted request cannot publish a late result', async () => {
  let finish;
  const controller = new AbortController();
  const pending = abortable(new Promise((resolve) => { finish = resolve; }), controller.signal);
  controller.abort();
  finish('late result');
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(await abortable(Promise.resolve('ready'), new AbortController().signal), 'ready');
});
