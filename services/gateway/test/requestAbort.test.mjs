import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createRequestAbortContext } from '../src/http/requestAbort.mjs';

test('request abort context cancels once for an interrupted response', () => {
  const req = new EventEmitter();
  req.aborted = false;
  const res = new EventEmitter();
  res.writableEnded = false;
  const reasons = [];
  const lifecycle = createRequestAbortContext({
    enabled: true,
    req,
    res,
    onAbort(reason) {
      reasons.push(reason);
    }
  });

  res.emit('close');
  req.aborted = true;
  req.emit('aborted');

  assert.equal(lifecycle.signal.aborted, true);
  assert.equal(lifecycle.signal.reason.code, 'client_disconnected');
  assert.deepEqual(reasons.map(reason => reason.code), ['client_disconnected']);
  lifecycle.close();
});

test('request abort context ignores normal response close and disabled mode', () => {
  const req = new EventEmitter();
  req.aborted = false;
  const res = new EventEmitter();
  res.writableEnded = true;
  const enabled = createRequestAbortContext({
    enabled: true,
    req,
    res
  });
  res.emit('close');
  assert.equal(enabled.signal.aborted, false);
  enabled.close();

  const disabled = createRequestAbortContext({
    enabled: false,
    req: new EventEmitter(),
    res: new EventEmitter()
  });
  assert.equal(disabled.signal, undefined);
  disabled.close();
});
