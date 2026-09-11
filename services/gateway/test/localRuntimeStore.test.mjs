import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRuntimeStorePorts } from '../src/runtime/localRuntimeStore.mjs';

test('local interaction store replays the same payload and rejects a changed payload', async () => {
  const interactions = createLocalRuntimeStorePorts().interactions;
  const request = {
    endpoint: '/prod-api/customer-support-agent/v1/assistant/query',
    input: {
      request_id: 'request-local-idempotency',
      idempotency_key: 'idem-local-idempotency',
      message: 'same message',
      identity_scope: {
        tenant_id: 'local-tenant',
        merchant_id: 'local-merchant',
        person_id: 'local-person',
        scoped: true
      }
    }
  };

  const reservation = await interactions.reserve(request);
  assert.equal(reservation.reserved, true);
  await interactions.record({
    reservation,
    conversation: {
      ...request,
      input: request.input,
      answer: { reply: 'same answer', request_id: request.input.request_id },
      public_response: { ok: true, reply: 'same answer' },
      terminal_status: 'completed'
    },
    event: {}
  });

  const replay = await interactions.reserve(request);
  assert.equal(replay.replay, true);
  assert.deepEqual(replay.response, { ok: true, reply: 'same answer' });

  await assert.rejects(
    () => interactions.reserve({
      ...request,
      input: { ...request.input, message: 'changed message' }
    }),
    (error) => error?.code === 'local_interaction_duplicate' && error.statusCode === 409
  );
});
