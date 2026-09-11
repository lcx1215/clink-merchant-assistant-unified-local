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

test('local conversation store paginates the complete filtered collection', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    merchant_id: 'local-merchant',
    person_id: 'local-person',
    scoped: true
  };

  for (const [index, receivedAt] of [
    '2026-09-11T00:00:00.000Z',
    '2026-09-11T00:01:00.000Z',
    '2026-09-11T00:02:00.000Z'
  ].entries()) {
    await conversations.recordTurn({
      received_at: receivedAt,
      input: {
        request_id: `request-conversation-${index}`,
        conversation_id: `conversation-${index}`,
        message: `question ${index}`,
        identity_scope: scope
      },
      answer: {
        request_id: `request-conversation-${index}`,
        reply: `answer ${index}`,
        intent: 'general_support'
      }
    });
  }

  const first = await conversations.list({
    auth_context: scope,
    limit: 2
  });
  assert.deepEqual(
    first.conversations.map((item) => item.conversation_id),
    ['conversation-2', 'conversation-1']
  );
  assert.equal(first.pagination.total_available, 3);
  assert.equal(first.pagination.has_more, true);
  assert.ok(first.pagination.next_cursor);

  const second = await conversations.list({
    auth_context: scope,
    limit: 2,
    cursor: first.pagination.next_cursor
  });
  assert.deepEqual(
    second.conversations.map((item) => item.conversation_id),
    ['conversation-0']
  );
  assert.equal(second.pagination.total_available, 3);
  assert.equal(second.pagination.has_more, false);
  assert.equal(second.pagination.next_cursor, null);
});
