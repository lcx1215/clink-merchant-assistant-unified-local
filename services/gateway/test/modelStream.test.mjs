import test from 'node:test';
import assert from 'node:assert/strict';
import { createStructuredReplyDeltaExtractor } from '../src/runtime/modelStream.mjs';

test('structured reply delta extractor decodes split JSON escapes without leaking metadata', async () => {
  const deltas = [];
  const extractor = createStructuredReplyDeltaExtractor((delta) => {
    deltas.push(delta);
  });

  await extractor.push('{"reply":"第一行\\');
  await extractor.push('n第二行 \\uD83D');
  await extractor.push('\\uDE00","confidence":0.9');
  await extractor.push(',"needs_handoff":false}');

  assert.deepEqual(deltas, ['第一行', '\n第二行 ', '😀']);
  assert.equal(deltas.join(''), '第一行\n第二行 😀');
  assert.doesNotMatch(deltas.join(''), /confidence|needs_handoff/);
});

test('structured reply extractor decodes simple and BMP escapes and exposes emitted reply', async () => {
  const deltas = [];
  const extractor = createStructuredReplyDeltaExtractor(delta => {
    deltas.push(delta);
  });

  await extractor.push('{"reply":"A\\tB\\u4F60');
  await extractor.push('好"}');

  assert.deepEqual(deltas, ['A\tB你', '好']);
  assert.equal(extractor.reply(), 'A\tB你好');
});

test('structured reply extractor stops safely at unsupported or incomplete escapes', async () => {
  const unsupported = createStructuredReplyDeltaExtractor();
  await unsupported.push('{"reply":"safe\\qhidden"}');
  assert.equal(unsupported.reply(), 'safe');

  const incomplete = createStructuredReplyDeltaExtractor();
  await incomplete.push('{"reply":"safe\\u12');
  assert.equal(incomplete.reply(), 'safe');
  await incomplete.push('34"}');
  assert.equal(incomplete.reply(), 'safe\u1234');
});
