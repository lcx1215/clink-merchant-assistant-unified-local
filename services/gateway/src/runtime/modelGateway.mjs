import { attachPortMethods, createPortDescriptor } from './ports.mjs';
import {
  abortReason,
  isRequestAbort,
  withOptionalAbortSignal
} from '../shared/abort.mjs';

export function createModelGatewayPort({
  config,
  providerPort
}) {
  const limiter = createModelLimiter(config.modelGateway);

  return attachPortMethods(
    createPortDescriptor({
      kind: 'model_gateway',
      name: 'model-gateway',
      version: 'gateway.v1',
      status: providerPort.status || 'ready',
      metadata: {
        provider_id: providerPort.metadata?.provider_id || providerPort.name || '',
        provider_slot: providerPort.metadata?.provider_slot || 'model_provider',
        live_external_systems: Boolean(providerPort.metadata?.live_external_systems),
        api_style: providerPort.metadata?.api_style || null,
        model: providerPort.metadata?.model || null,
        model_battery_contract: providerPort.metadata?.model_battery_contract || 'assistant.model_battery.v1',
        shared_instruction_builder: providerPort.metadata?.shared_instruction_builder || 'buildProviderInstructions',
        shared_input_builder: providerPort.metadata?.shared_input_builder || 'buildProviderInput',
        output_contract: providerPort.metadata?.output_contract || 'model.answer.v1',
        provider_role: providerPort.metadata?.provider_role || 'draft_user_facing_answer_only',
        safety_layer: providerPort.metadata?.safety_layer || 'backend_intent_identity_handoff_polisher'
      },
      capabilities: [
        'provider-routing',
        'startup-readiness',
        'structured-output-contract',
        'controlled-degraded-response',
        'concurrency-limit',
        'queue-limit',
        ...(providerPort.capabilities || [])
      ]
    }),
    {
      provider: providerPort,
      async ready() {
        if (typeof providerPort.ready !== 'function') {
          if (providerPort.status && providerPort.status !== 'ready') {
            const error = new Error(providerPort.status);
            error.code = providerPort.status;
            error.statusCode = 503;
            throw error;
          }
          return { ok: true, provider: providerPort.name };
        }
        return providerPort.ready();
      },
      async generateAnswer(query, context = {}) {
        const started = Date.now();
        const { signal, ...providerContext } = context;
        try {
          const { result, queuedMs } = await limiter.run(
            () => providerPort.generateAnswer(query, withOptionalAbortSignal({
              ...providerContext,
              model_gateway: {
                queued_ms: Date.now() - started
              }
            }, signal)),
            { signal }
          );
          return withGatewayResult(result, {
            config,
            providerPort,
            queuedMs,
            status: 'ok'
          });
        } catch (error) {
          if (isRequestAbort(error, signal)) {
            throw abortReason(signal);
          }
          if (isLimiterRejection(error)) {
            throw gatewayBackpressureError(error);
          }
          throw providerGatewayError(error);
        }
      },
      describeGateway() {
        return {
          schema_version: 'model.gateway.v1',
          provider: providerPort.name,
          status: providerPort.status || 'ready',
          max_concurrent: limiter.maxConcurrent,
          max_queue: limiter.maxQueue,
          queue_timeout_ms: limiter.queueTimeoutMs,
          structured_output: config.modelGateway.structuredOutput,
          model_provider_slot: {
            schema_version: 'model.provider_slot.v1',
            slot: providerPort.metadata?.provider_slot || 'model_provider',
            provider: providerPort.metadata?.provider_id || providerPort.name,
            adapter: providerPort.name,
            status: providerPort.status || 'ready',
            live_external_systems: Boolean(providerPort.metadata?.live_external_systems),
            api_style: providerPort.metadata?.api_style || null,
            model: providerPort.metadata?.model || null,
            model_battery_contract: providerPort.metadata?.model_battery_contract || 'assistant.model_battery.v1'
          }
        };
      }
    }
  );
}

function createModelLimiter(options = {}) {
  const maxConcurrent = Math.max(1, Number(options.maxConcurrent) || 1);
  const maxQueue = Math.max(0, Number(options.maxQueue) || 0);
  const queueTimeoutMs = Math.max(1, Number(options.queueTimeoutMs) || 1);
  let active = 0;
  const queue = [];

  async function run(task, { signal } = {}) {
    const queuedAt = Date.now();
    throwIfAborted(signal);
    if (active >= maxConcurrent) {
      if (queue.length >= maxQueue) {
        const error = new Error('model_gateway_queue_full');
        error.code = 'model_gateway_queue_full';
        throw error;
      }
      await waitForTurn({ queue, queueTimeoutMs, signal });
      if (signal?.aborted) {
        releaseNext();
        throw abortReason(signal);
      }
    }

    active += 1;
    try {
      const result = await task();
      return {
        result,
        queuedMs: Date.now() - queuedAt
      };
    } finally {
      active -= 1;
      releaseNext();
    }
  }

  function releaseNext() {
    const next = queue.shift();
    if (next) next.resolve();
  }

  return {
    run,
    maxConcurrent,
    maxQueue,
    queueTimeoutMs
  };
}

function waitForTurn({ queue, queueTimeoutMs, signal }) {
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', handleAbort);
    };
    const settle = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const removeFromQueue = () => {
      const index = queue.indexOf(item);
      if (index !== -1) queue.splice(index, 1);
    };
    const handleAbort = () => {
      removeFromQueue();
      settle(reject, abortReason(signal));
    };
    const item = {
      resolve: () => settle(resolve),
      reject: error => settle(reject, error)
    };
    const timer = setTimeout(() => {
      removeFromQueue();
      const error = new Error('model_gateway_queue_timeout');
      error.code = 'model_gateway_queue_timeout';
      settle(reject, error);
    }, queueTimeoutMs);
    signal?.addEventListener?.('abort', handleAbort, { once: true });
    queue.push(item);
  });
}

function throwIfAborted(signal) {
  if (signal?.aborted) throw abortReason(signal);
}

function withGatewayResult(answer, { config, providerPort, queuedMs, status, reason = '' }) {
  const providerTool = latestProviderTool(answer.tool_results || []);
  const fallback = status === 'fallback' || Boolean(providerTool?.fallback);
  return {
    ...answer,
    tool_results: [
      ...(answer.tool_results || []),
      {
        tool: 'model.gateway',
        status,
        provider: providerPort.name || config.model.provider,
        fallback,
        queued_ms: queuedMs,
        max_concurrent: config.modelGateway.maxConcurrent,
        max_queue: config.modelGateway.maxQueue,
        ...(reason ? { reason } : {})
      }
    ],
    model_gateway: {
      schema_version: 'model.gateway.v1',
      provider: providerPort.name || config.model.provider,
      fallback,
      queued_ms: queuedMs
    }
  };
}

function latestProviderTool(toolResults) {
  return [...toolResults].reverse().find(result => /^llm\./.test(result.tool || '')) || null;
}

function safeErrorCode(error) {
  if (error?.name === 'AbortError') return 'timeout';
  return String(error?.code || error?.message || 'model_gateway_error')
    .replace(/\s+/g, '_')
    .slice(0, 80);
}

function isLimiterRejection(error) {
  return ['model_gateway_queue_full', 'model_gateway_queue_timeout'].includes(error?.code);
}

function gatewayBackpressureError(error) {
  const code = safeErrorCode(error);
  const wrapped = new Error(code);
  wrapped.code = code;
  wrapped.statusCode = code === 'model_gateway_queue_full' ? 429 : 503;
  return wrapped;
}

function providerGatewayError(error) {
  const code = safeErrorCode(error);
  const wrapped = new Error(code);
  wrapped.code = code;
  wrapped.statusCode = Number(error?.statusCode) || 503;
  return wrapped;
}
