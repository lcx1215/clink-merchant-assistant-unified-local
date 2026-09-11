import test from 'node:test';
import assert from 'node:assert/strict';
import { createModelGatewayPort } from '../src/runtime/modelGateway.mjs';

test('model gateway rejects queue overflow instead of hiding it as local fallback', async () => {
  const providerPort = {
    name: 'slow-test-provider',
    status: 'ready',
    capabilities: ['test-provider'],
    metadata: {
      provider_id: 'slow-test',
      provider_slot: 'model_provider',
      live_external_systems: true,
      api_style: 'test',
      model: 'slow-test-model'
    },
    async generateAnswer() {
      await new Promise(resolve => setTimeout(resolve, 30));
      return {
        reply: 'ok',
        intent: 'test',
        confidence: 1,
        needs_handoff: false,
        citations: [{ id: 'doc', title: 'Doc', source: 'test' }],
        tool_results: [],
        source: 'runtime:model:test',
        knowledge_base: 'test'
      };
    }
  };
  const gateway = createModelGatewayPort({
    config: {
      model: { provider: 'slow-test' },
      modelGateway: {
        maxConcurrent: 1,
        maxQueue: 0,
        queueTimeoutMs: 100,
        structuredOutput: true
      }
    },
    providerPort
  });

  const first = gateway.generateAnswer({ message: 'first' });
  await assert.rejects(
    () => gateway.generateAnswer({ message: 'second' }),
    error => error.code === 'model_gateway_queue_full' && error.statusCode === 429
  );
  await first;
});

test('model gateway preserves model battery contract metadata from provider slot', () => {
  const providerPort = {
    name: 'fixture-provider',
    status: 'ready',
    capabilities: ['fixture'],
    metadata: {
      provider_id: 'fixture-provider',
      provider_slot: 'model_provider',
      live_external_systems: true,
      api_style: 'messages',
      model: 'fixture-model',
      model_battery_contract: 'assistant.model_battery.v1',
      shared_instruction_builder: 'buildProviderInstructions',
      shared_input_builder: 'buildProviderInput',
      output_contract: 'model.answer.v1',
      provider_role: 'draft_user_facing_answer_only'
    },
    async generateAnswer() {
      throw new Error('not_used');
    }
  };
  const gateway = createModelGatewayPort({
    config: {
      model: { provider: 'fixture-provider' },
      modelGateway: {
        maxConcurrent: 1,
        maxQueue: 0,
        queueTimeoutMs: 100,
        structuredOutput: true
      }
    },
    providerPort
  });
  const descriptor = gateway.describeGateway();

  assert.equal(gateway.metadata.model_battery_contract, 'assistant.model_battery.v1');
  assert.equal(gateway.metadata.shared_instruction_builder, 'buildProviderInstructions');
  assert.equal(gateway.metadata.shared_input_builder, 'buildProviderInput');
  assert.equal(gateway.metadata.output_contract, 'model.answer.v1');
  assert.equal(descriptor.model_provider_slot.model_battery_contract, 'assistant.model_battery.v1');
});

test('model gateway exposes the provider startup readiness port', async () => {
  let readyCalls = 0;
  const gateway = createModelGatewayPort({
    config: {
      model: { provider: 'fixture-provider' },
      modelGateway: {
        maxConcurrent: 1,
        maxQueue: 0,
        queueTimeoutMs: 100,
        structuredOutput: true
      }
    },
    providerPort: {
      name: 'fixture-provider',
      status: 'ready',
      capabilities: [],
      metadata: {},
      async ready() {
        readyCalls += 1;
        return { ok: true };
      },
      async generateAnswer() {
        throw new Error('not_used');
      }
    }
  });

  assert.deepEqual(await gateway.ready(), { ok: true });
  assert.equal(readyCalls, 1);
});

test('model gateway rejects queue timeout without running local fallback', async () => {
  let releaseProvider;
  const providerGate = new Promise(resolve => {
    releaseProvider = resolve;
  });
  const gateway = createModelGatewayPort({
    config: {
      model: { provider: 'slow-test' },
      modelGateway: {
        maxConcurrent: 1,
        maxQueue: 1,
        queueTimeoutMs: 10,
        structuredOutput: true
      }
    },
    providerPort: {
      name: 'slow-test-provider',
      status: 'ready',
      capabilities: [],
      metadata: {},
      async generateAnswer() {
        await providerGate;
        return {
          reply: 'ok',
          tool_results: []
        };
      }
    }
  });

  const active = gateway.generateAnswer({ message: 'active' });
  await assert.rejects(
    () => gateway.generateAnswer({ message: 'queued' }),
    error => (
      error.code === 'model_gateway_queue_timeout'
      && error.statusCode === 503
    )
  );
  releaseProvider();
  await active;
});

test('model gateway removes a cancelled queued request before it reaches the provider', async () => {
  let providerCalls = 0;
  let releaseActive;
  let activeStarted;
  const activeStartedPromise = new Promise(resolve => {
    activeStarted = resolve;
  });
  const activeGate = new Promise(resolve => {
    releaseActive = resolve;
  });
  const gateway = createModelGatewayPort({
    config: {
      model: { provider: 'slow-test' },
      modelGateway: {
        maxConcurrent: 1,
        maxQueue: 1,
        queueTimeoutMs: 200,
        structuredOutput: true
      }
    },
    providerPort: {
      name: 'slow-test-provider',
      status: 'ready',
      capabilities: [],
      metadata: {},
      async generateAnswer() {
        providerCalls += 1;
        if (providerCalls === 1) {
          activeStarted();
          await activeGate;
        }
        return {
          reply: 'ok',
          tool_results: []
        };
      }
    }
  });
  const controller = new AbortController();
  const active = gateway.generateAnswer({ message: 'active' });

  try {
    await activeStartedPromise;
    const cancelled = gateway.generateAnswer(
      { message: 'cancelled while queued' },
      { signal: controller.signal }
    );
    await new Promise(resolve => setImmediate(resolve));
    controller.abort(Object.assign(new Error('client disconnected'), {
      code: 'client_disconnected'
    }));
    const replacementOutcome = gateway.generateAnswer({ message: 'replacement' }).then(
      value => ({ value }),
      error => ({ error })
    );

    await assert.rejects(
      () => cancelled,
      error => error?.code === 'client_disconnected'
    );
    assert.equal(providerCalls, 1);

    releaseActive();
    const [, replacement] = await Promise.all([active, replacementOutcome]);
    assert.equal(replacement.error, undefined);
    assert.equal(providerCalls, 2);
  } finally {
    releaseActive();
    await active.catch(() => null);
  }
});
