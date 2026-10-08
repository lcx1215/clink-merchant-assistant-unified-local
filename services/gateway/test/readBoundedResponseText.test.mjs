import test from 'node:test';
import assert from 'node:assert/strict';
import { readBoundedResponseText } from '../src/http/readBoundedResponseText.mjs';

test('bounded response reader returns UTF-8 text within its byte budget', async () => {
  const response = new Response('答复');
  assert.equal(await readBoundedResponseText(response, Buffer.byteLength('答复')), '答复');
});

test('bounded response reader rejects oversized streamed bodies', async () => {
  await assert.rejects(
    () => readBoundedResponseText(new Response('x'.repeat(33)), 32),
    { code: 'response_body_too_large' }
  );
});

test('bounded response reader rejects declared oversize before consuming the body', async () => {
  let cancelled = false;
  const body = new ReadableStream({
    pull(controller) {
      controller.enqueue(new Uint8Array(8));
    },
    cancel() {
      cancelled = true;
    }
  });
  const response = new Response(body, {
    headers: { 'content-length': '33' }
  });

  await assert.rejects(
    () => readBoundedResponseText(response, 32),
    { code: 'response_body_too_large' }
  );
  assert.equal(cancelled, true);
});
