import test from 'node:test';
import assert from 'node:assert/strict';
import { createLocalRuntimeStorePorts } from '../src/runtime/localRuntimeStore.mjs';

test('local interaction store replays the same payload and rejects a changed payload', async () => {
  const interactions = createLocalRuntimeStorePorts().interactions;
  const request = {
    endpoint: '/v1/assistant/query',
    input: {
      request_id: 'request-local-idempotency',
      idempotency_key: 'idem-local-idempotency',
      message: 'same message',
      identity_scope: {
        tenant_id: 'local-tenant',
        account_id: 'local-account',
        user_id: 'local-user',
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

test('local interaction store requires the active reservation owner to record a keyed turn', async () => {
  const interactions = createLocalRuntimeStorePorts().interactions;
  const request = {
    endpoint: '/v1/assistant/query',
    input: {
      request_id: 'request-local-reservation-owner',
      idempotency_key: 'idem-local-reservation-owner',
      message: 'reservation ownership fixture'
    }
  };
  const reservation = await interactions.reserve(request);
  const record = activeReservation => interactions.record({
    reservation: activeReservation,
    conversation: {
      ...request,
      public_response: { ok: true, reply: 'committed once' },
      answer: { request_id: request.input.request_id, reply: 'committed once' }
    }
  });

  await assert.rejects(
    () => interactions.record({ conversation: request }),
    error => error?.code === 'local_interaction_reservation_required'
  );
  await assert.rejects(
    () => record({ ...reservation, token: 'stale-token' }),
    error => error?.code === 'local_interaction_reservation_required'
  );
  assert.equal((await interactions.reserve(request)).in_progress, true);

  await record(reservation);
  const replay = await interactions.reserve(request);
  assert.equal(replay.replay, true);
  assert.deepEqual(replay.response, { ok: true, reply: 'committed once' });
});

test('local interaction response cache is bounded by entry and total bytes', async () => {
  const interactions = createLocalRuntimeStorePorts().interactions;
  const largeResponse = { reply: 'x'.repeat(250 * 1024) };
  const requests = [];
  for (let index = 0; index < 40; index += 1) {
    const request = {
      endpoint: '/v1/assistant/query',
      input: {
        request_id: `request-cache-${index}`,
        idempotency_key: `cache-${index}`,
        message: 'bounded cache fixture'
      }
    };
    requests.push(request);
    const reservation = await interactions.reserve(request);
    await interactions.record({
      reservation,
      conversation: {
        ...request,
        public_response: largeResponse,
        answer: { request_id: request.input.request_id, reply: 'bounded' }
      }
    });
  }

  const evicted = await interactions.reserve(requests[0]);
  assert.equal(evicted.replay, undefined);
  await interactions.release({ reservation: evicted });

  const oversizedRequest = {
    endpoint: '/v1/assistant/query',
    input: { request_id: 'request-too-large', idempotency_key: 'too-large', message: 'oversized' }
  };
  const reservation = await interactions.reserve(oversizedRequest);
  await assert.rejects(
    () => interactions.record({
      reservation,
      conversation: {
        ...oversizedRequest,
        public_response: { reply: 'x'.repeat(256 * 1024) },
        answer: { request_id: oversizedRequest.input.request_id, reply: 'oversized' }
      }
    }),
    error => error.code === 'interaction_response_too_large' && error.statusCode === 413
  );
  await interactions.release({ reservation });
});

test('local run idempotency and retrieval are isolated by exact identity scope', async () => {
  const runs = createLocalRuntimeStorePorts().runs;
  const firstScope = {
    tenant_id: 'tenant-a', account_id: 'account-a', user_id: 'user-a', scoped: true
  };
  const otherScope = {
    tenant_id: 'tenant-a', account_id: 'account-a', user_id: 'user-b', scoped: true
  };
  const request = {
    idempotency_key: 'same-key',
    request_id: 'request-local-run',
    message: 'Contact alice.customer@example.com',
    auth_context: firstScope
  };
  const first = await runs.create(request);
  const replay = await runs.create(request);
  const other = await runs.create({ ...request, auth_context: otherScope });

  assert.equal(replay.reused, true);
  assert.equal(other.reused, false);
  assert.equal(await runs.get(first.run.id, { auth_context: otherScope }), null);
  assert.ok(await runs.get(first.run.id, { auth_context: firstScope }));
  assert.doesNotMatch(JSON.stringify(first.run.input), /alice\.customer@example\.com/u);
  assert.equal(first.run.execution_context.request_id, 'request-local-run');

  let executedInput;
  await runs.execute(first.run, {
    async askAssistant(input) {
      executedInput = input;
      return { reply: 'Scoped run completed.' };
    }
  });
  assert.deepEqual(executedInput.auth_context, first.run.identity_scope);
  assert.deepEqual(executedInput.identity_scope, first.run.identity_scope);
  assert.equal(executedInput.request_id, 'request-local-run');
  assert.equal(first.run.input.auth_context, '[redacted]');
  assert.equal(first.run.input.request_id, '[redacted]');
});

test('local run idempotency also isolates callers within the same identity scope', async () => {
  const runs = createLocalRuntimeStorePorts().runs;
  const identity = {
    tenant_id: 'tenant-caller', account_id: 'account-caller', user_id: 'user-caller', scoped: true
  };
  const request = {
    idempotency_key: 'shared-caller-key',
    auth_context: identity,
    message: 'caller-specific request'
  };
  const firstCaller = await runs.create({ ...request, caller: 'gateway-a' });
  const firstReplay = await runs.create({ ...request, caller: 'gateway-a' });
  const secondCaller = await runs.create({ ...request, caller: 'gateway-b' });

  assert.equal(firstReplay.reused, true);
  assert.equal(firstReplay.run.id, firstCaller.run.id);
  assert.equal(secondCaller.reused, false);
  assert.notEqual(secondCaller.run.id, firstCaller.run.id);
});

test('local run execution claims queued runs once and never replays completed work', async () => {
  const runs = createLocalRuntimeStorePorts().runs;
  const { run } = await runs.create({ message: 'execute once' });
  let calls = 0;
  let markStarted;
  let finishExecution;
  const started = new Promise(resolve => { markStarted = resolve; });
  const gate = new Promise(resolve => { finishExecution = resolve; });
  const firstExecution = runs.execute(run, {
    async askAssistant() {
      calls += 1;
      markStarted();
      await gate;
      return { reply: 'single execution result' };
    }
  });

  await started;
  const concurrentReplay = await runs.execute(run, {
    async askAssistant() {
      calls += 1;
      return { reply: 'must not execute twice' };
    }
  });
  assert.equal(concurrentReplay.status, 'running');
  finishExecution();

  const completed = await firstExecution;
  const completedReplay = await runs.execute(run, {
    async askAssistant() {
      calls += 1;
      return { reply: 'completed work must not rerun' };
    }
  });
  assert.equal(completed.status, 'succeeded');
  assert.equal(completedReplay.status, 'succeeded');
  assert.equal(calls, 1);
});

test('local process maps evict oldest runs and interaction reservations at capacity', async () => {
  const { runs, interactions } = createLocalRuntimeStorePorts();
  const scope = {
    tenant_id: 'tenant-a', account_id: 'account-a', user_id: 'user-a', scoped: true
  };
  const requestFor = index => ({
    endpoint: '/v1/assistant/query',
    input: { idempotency_key: `interaction-${index}`, message: `question ${index}`, identity_scope: scope }
  });

  for (let index = 0; index <= 20_000; index += 1) {
    await runs.create({ message: `run ${index}`, auth_context: scope });
    await interactions.reserve(requestFor(index));
  }

  assert.equal((await runs.configure()).runs, 20_000);
  const firstReservation = await interactions.reserve(requestFor(0));
  assert.equal(firstReservation.reserved, true);
});

test('local runtime enforces per-record and aggregate byte budgets', async () => {
  const { runs, events } = createLocalRuntimeStorePorts();
  const scope = {
    tenant_id: 'tenant-bytes', account_id: 'account-bytes', user_id: 'user-bytes', scoped: true
  };
  const tooLargeInput = Object.fromEntries(
    Array.from({ length: 40 }, (_, index) => [`field_${index}`, 'x'.repeat(4_000)])
  );
  await assert.rejects(
    () => runs.create({ ...tooLargeInput, auth_context: scope }),
    error => error.code === 'local_record_too_large' && error.statusCode === 413
  );

  const runPayload = Object.fromEntries(
    Array.from({ length: 24 }, (_, index) => [`field_${index}`, 'x'.repeat(4_000)])
  );
  let oldestRunId = '';
  let newestRun = null;
  for (let index = 0; index < 180; index += 1) {
    const created = await runs.create({ ...runPayload, marker: index, auth_context: scope });
    oldestRunId ||= created.run.id;
    newestRun = created.run;
  }
  assert.ok((await runs.configure()).runs < 180);
  assert.equal(await runs.get(oldestRunId, { auth_context: scope }), null);
  assert.ok(await runs.get(newestRun.id, { auth_context: scope }));

  const payload = Object.fromEntries(
    Array.from({ length: 60 }, (_, index) => [`field_${index}`, 'y'.repeat(500)])
  );
  for (let batch = 0; batch < 24; batch += 1) {
    await events.record({
      auth_context: scope,
      events: Array.from({ length: 25 }, (_, offset) => ({
        event_type: `event-${batch * 25 + offset}`,
        payload
      }))
    });
  }
  const recentEvents = await events.list({ auth_context: scope, limit: 100 });
  assert.equal(recentEvents.events.some(event => event.event_type === 'event-0'), false);
  assert.equal(recentEvents.events.some(event => event.event_type === 'event-599'), true);
});

test('local conversation store paginates the complete filtered collection', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    account_id: 'local-account',
    user_id: 'local-user',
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

test('local conversation persistence uses the same non-empty question alias and safe route id', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    account_id: 'local-account',
    user_id: 'local-user',
    scoped: true
  };
  await conversations.recordTurn({
    input: {
      request_id: 'bad request id / 1',
      message: '   ',
      question: '  first valid alias  ',
      quick_question: 'third alias',
      identity_scope: scope
    },
    answer: { reply: 'answer' }
  });
  await conversations.recordTurn({
    input: {
      request_id: 'request-quick-question',
      quick_question: '  quick question only  ',
      identity_scope: scope
    },
    answer: { reply: 'answer' }
  });

  const listed = await conversations.list({ auth_context: scope });
  assert.equal(listed.conversations.length, 2);
  assert.deepEqual(listed.conversations.map(item => item.title).sort(), [
    'first valid alias',
    'quick question only'
  ]);
  assert.ok(listed.conversations.every(item => /^[a-z0-9][a-z0-9._:-]{0,179}$/iu.test(item.conversation_id)));
});

test('local conversation pages are bounded and persist redacted customer text', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    account_id: 'local-account',
    user_id: 'local-user',
    scoped: true
  };
  for (let index = 0; index < 3; index += 1) {
    await conversations.recordTurn({
      received_at: `2026-09-13T00:0${index}:00.000Z`,
      input: {
        conversation_id: 'paged-conversation',
        request_id: `page-${index}`,
        message: index === 0
          ? 'Email alice.customer@example.com, card 4242 4242 4242 4242'
          : `question ${index}`,
        identity_scope: scope
      },
      answer: {
        reply: index === 0
          ? 'Reply to alice.customer@example.com about card 4242 4242 4242 4242'
          : `answer ${index}`
      }
    });
  }

  const first = await conversations.get({
    conversation_id: 'paged-conversation',
    auth_context: scope,
    exact_identity_scope: true,
    page_direction: 'forward',
    limit: 2
  });
  const second = await conversations.get({
    conversation_id: 'paged-conversation',
    auth_context: scope,
    exact_identity_scope: true,
    page_direction: 'forward',
    limit: 2,
    cursor: first.pagination.next_cursor
  });

  assert.equal(first.turns.length, 2);
  assert.equal(first.pagination.has_more, true);
  assert.equal(second.turns.length, 1);
  assert.equal(second.pagination.has_more, false);
  assert.doesNotMatch(JSON.stringify(first), /alice\.customer@example\.com|4242 4242 4242 4242/u);
});

test('local conversation store evicts oldest turns at the per-scope capacity', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    account_id: 'local-account',
    user_id: 'local-user',
    scoped: true
  };
  for (let index = 0; index <= 2_000; index += 1) {
    await conversations.recordTurn({
      received_at: new Date(Date.UTC(2026, 0, 1, 0, index, 0)).toISOString(),
      input: {
        conversation_id: 'bounded-conversation',
        request_id: `bounded-${index}`,
        message: `question ${index}`,
        identity_scope: scope
      },
      answer: { reply: 'answer' }
    });
  }

  const insights = await conversations.insights({ auth_context: scope });
  const detail = await conversations.get({
    conversation_id: 'bounded-conversation',
    auth_context: scope,
    exact_identity_scope: true,
    limit: 100
  });
  const defaultDetail = await conversations.get({
    conversation_id: 'bounded-conversation',
    auth_context: scope,
    exact_identity_scope: true
  });
  assert.equal(insights.totals.turns, 2_000);
  assert.equal(detail.turns.length, 100);
  assert.equal(detail.turns.at(-1).question, 'question 2000');
  assert.equal(defaultDetail.turns.length, 50);
  assert.equal(defaultDetail.turns.at(-1).question, 'question 2000');
});

test('local conversation search matches a middle turn, not only the latest summary', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    account_id: 'local-account',
    user_id: 'local-user',
    scoped: true
  };
  for (const [index, question] of [
    'first question',
    'needle from the middle turn',
    'latest unrelated question'
  ].entries()) {
    await conversations.recordTurn({
      received_at: `2026-09-12T00:0${index}:00.000Z`,
      input: {
        request_id: `request-middle-search-${index}`,
        conversation_id: 'conversation-middle-search',
        message: question,
        identity_scope: scope
      },
      answer: {
        request_id: `request-middle-search-${index}`,
        reply: `answer ${index}`,
        intent: 'general_support'
      }
    });
  }

  const result = await conversations.list({ auth_context: scope, q: 'needle from the middle' });
  assert.equal(result.conversations.length, 1);
  assert.equal(result.conversations[0].conversation_id, 'conversation-middle-search');
  assert.equal(result.conversations[0].title, 'latest unrelated question');
  assert.equal(result.conversations[0].question, 'latest unrelated question');
});

test('local conversation persistence retains only sanitized page context fields', async () => {
  const conversations = createLocalRuntimeStorePorts().conversations;
  const scope = {
    tenant_id: 'local-tenant',
    account_id: 'local-account',
    user_id: 'local-user',
    scoped: true
  };
  await conversations.recordTurn({
    input: {
      request_id: 'request-safe-page-context',
      conversation_id: 'conversation-safe-page-context',
      message: 'How can I get support?',
      identity_scope: scope,
      page_context: {
        title: 'Cookie: session=local_page_secret_12345',
        product_area: 'Support',
        visible_section: 'Billing',
        entity_id: 'cus_live_89421',
        visible_text: 'Do not persist this page text',
        safe_metadata: { token: 'page_token_secret_12345' }
      }
    },
    answer: { request_id: 'request-safe-page-context', reply: 'Support can help.' }
  });

  const detail = await conversations.get({
    conversation_id: 'conversation-safe-page-context',
    auth_context: scope,
    exact_identity_scope: true
  });
  const stored = detail.turns[0].page_context;
  assert.equal(stored.title, 'Cookie: [redacted]');
  assert.equal(stored.product_area, 'Support');
  assert.equal(stored.visible_section, 'Billing');
  assert.equal('entity_id' in stored, false);
  assert.equal('visible_text' in stored, false);
  assert.doesNotMatch(JSON.stringify(stored), /local_page_secret_12345|89421|page_token_secret_12345/);
});
