import assert from 'node:assert/strict';
import test from 'node:test';
import { feedHeaderConnector, feedHeaderNames } from '../lib/feedHeader.ts';

test('author, collaborators and tagged people keep their order without duplicate handles', () => {
  assert.deepEqual(feedHeaderNames('Author', ['collaborator', 'AUTHOR'], ['Collaborator', 'another', '']), ['Author', 'collaborator', 'another']);
  assert.deepEqual(feedHeaderNames('Author'), ['Author']);
});

test('connector follows the UI language and falls back to English', () => {
  assert.equal(feedHeaderConnector('en'), 'and');
  assert.equal(feedHeaderConnector('es'), 'y');
  assert.equal(feedHeaderConnector('fr'), 'et');
  assert.equal(feedHeaderConnector('de'), 'und');
  assert.equal(feedHeaderConnector('pt'), 'e');
  assert.equal(feedHeaderConnector('ar'), 'و');
  assert.equal(feedHeaderConnector('other'), 'and');
});
