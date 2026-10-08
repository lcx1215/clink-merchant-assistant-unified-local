import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createSseWriter } from '../src/http/sseWriter.mjs';

test('SSE writer serializes writes and waits for drain when backpressure is enabled', async () => {
  const res = new EventEmitter();
  res.destroyed = false;
  res.writableEnded = false;
  const writes = [];
  let calls = 0;
  res.write = (value) => {
    writes.push(value);
    calls += 1;
    return calls !== 1;
  };
  const backpressure = [];
  const writer = createSseWriter({
    backpressureEnabled: true,
    onBackpressure() {
      backpressure.push('wait');
    },
    requestId: 'req-backpressure',
    res
  });

  const start = writer.writeEvent('start', { request_id: 'req-backpressure' });
  const done = writer.writeEvent('done', { request_id: 'req-backpressure' });
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(writes.length, 1);
  assert.equal(backpressure.length, 1);
  res.emit('drain');
  await Promise.all([start, done]);

  assert.equal(writes.length, 2);
  assert.match(writes[0], /^event: start/m);
  assert.match(writes[1], /^event: done/m);
  writer.close();
});

test('SSE writer aborts a pending delta drain', async () => {
  const res = new EventEmitter();
  res.destroyed = false;
  res.writableEnded = false;
  res.write = () => false;
  const controller = new AbortController();
  const writer = createSseWriter({
    backpressureEnabled: true,
    flushDelayMs: 5,
    maxLength: 4,
    requestId: 'req-abort-drain',
    res,
    signal: controller.signal
  });

  const pending = writer.pushDelta('abcdef');
  controller.abort(Object.assign(new Error('client disconnected'), {
    code: 'client_disconnected'
  }));

  await assert.rejects(
    () => pending,
    error => error?.code === 'client_disconnected'
  );
  writer.close();
});
