#!/usr/bin/env node
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOrchestrator } from '../services/gateway/src/agent/orchestrator.mjs';
import {
  advanceRunContext,
  assertRunIoBudget,
  createRunContext,
  logRunContextStep,
  recordRunIo
} from '../services/gateway/src/agent/runContext.mjs';
import { loadConfig } from '../services/gateway/src/config.mjs';
import { createDefaultRuntime } from '../services/gateway/src/runtime/defaultRuntime.mjs';
import {
  attachPortMethods,
  createPortDescriptor
} from '../services/gateway/src/runtime/ports.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(scriptDir, '..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const EXPECTED_STEPS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
const EXPECTED_IO = Object.freeze({
  conversation_reads: 1,
  knowledge_reads: 1,
  model_calls: 1,
  knowledge_tool_calls: 0,
  completion_writes: 1,
  orchestrator_reentries: 0,
  interaction_reservations: 1,
  tool_reads: 2,
  replay_reads: 0
});
const CASES = Object.freeze([
  {
    id: 'hello',
    locale: 'en-US',
    message: 'hello'
  },
  {
    id: 'assistant-identity',
    locale: 'en-US',
    message: 'who are you'
  },
  {
    id: 'developer-concept',
    locale: 'zh-CN',
    message: '开发者是什么'
  },
  {
    id: 'current-time',
    locale: 'zh-CN',
    message: '几点了'
  },
  {
    id: 'current-page-next-step',
    locale: 'zh-CN',
    message: '当前页面下一步做什么？',
    pageContext: developersPageContext()
  },
  {
    id: 'refund-api-fields',
    locale: 'zh-CN',
    message: 'POST /refund 的 refundMerchantOrderId 和 idempotency 怎么传？',
    pageContext: developersPageContext()
  },
  {
    id: 'subscription-lifecycle-stability',
    locale: 'zh-CN',
    message: '订阅首订、续费、取消和升级的完整生命周期是什么？',
    repetitions: 2
  },
  {
    id: 'webhook-event-map-stability',
    locale: 'zh-CN',
    message: '支付、退款、拒付和订阅分别会发送哪些 Webhook？',
    repetitions: 2
  },
  {
    id: 'payment-method-control-stability',
    locale: 'zh-CN',
    message: '创建支付时能否指定、排序或禁用支付方式？',
    repetitions: 2
  }
]);

await main();

async function main() {
  const config = loadConfig({
    ...process.env,
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    RUN_CONTEXT_STRICT_IO_BUDGET: 'true'
  });
  if (!config.llm.apiKey) {
    throw smokeError('missing_model_api_key');
  }

  const actualIo = createActualIoCounters();
  const baseRuntime = createDefaultRuntime(config, {
    batteries: createSafeBatteries(actualIo)
  });
  const runtime = withCountedLivePorts(baseRuntime, actualIo);
  const orchestrator = createOrchestrator(config, runtime);

  const readinessStarted = Date.now();
  await runtime.model.ready();
  console.log(JSON.stringify({
    event: 'assistant_model_smoke_readiness',
    status: 'ready',
    provider: runtime.model.metadata?.provider_id || runtime.model.name,
    model: runtime.model.metadata?.model || config.llm.model,
    latency_ms: Date.now() - readinessStarted
  }));

  const results = [];
  for (const scenario of CASES) {
    const repetitions = Math.max(1, Number(scenario.repetitions) || 1);
    for (let attempt = 1; attempt <= repetitions; attempt += 1) {
      results.push(await runCase({
        scenario: repetitions === 1
          ? scenario
          : {
              ...scenario,
              id: `${scenario.id}-${attempt}`
            },
        config,
        runtime,
        orchestrator,
        actualIo
      }));
    }
  }

  console.log(JSON.stringify({
    event: 'assistant_model_smoke_report',
    status: 'pass',
    total: results.length,
    passed: results.length,
    model: config.llm.model,
    cases: results.map((result) => ({
      id: result.id,
      locale: result.locale,
      latency_ms: result.latency_ms
    }))
  }));
}

async function runCase({
  scenario,
  config,
  runtime,
  orchestrator,
  actualIo
}) {
  const requestId = `model-smoke-${scenario.id}`;
  const started = Date.now();
  const beforeIo = { ...actualIo };
  const stepLogs = [];
  const emitStep = (context, status = 'ok') => {
    const entry = logRunContextStep(context, {
      status,
      logger: (line) => console.log(line)
    });
    stepLogs.push(entry);
    return context;
  };
  const input = {
    request_id: requestId,
    idempotency_key: `model-smoke-${scenario.id}-v1`,
    caller: 'real-model-smoke',
    message: scenario.message,
    identity_scope: {
      schema_version: 'assistant.identity_scope.v1',
      scoped: true,
      tenant_id: 'smoke-tenant',
      merchant_id: 'smoke-merchant',
      person_id: 'smoke-person',
      source: 'real-model-smoke'
    },
    conversation: {
      conversation_id: `model-smoke-conversation-${scenario.id}`
    },
    page_context: {
      ...(scenario.pageContext || {}),
      safe_metadata: {
        ...(scenario.pageContext?.safe_metadata || {}),
        locale: scenario.locale
      }
    },
    metadata: {
      locale: scenario.locale
    }
  };

  let runContext = emitStep(createRunContext({ requestId }));
  runContext = emitStep(advanceRunContext(runContext, 'authorized'));
  const reservation = await runtime.interactions.reserve({
    endpoint: '/prod-api/customer-support-agent/v1/assistant/query',
    input
  });
  assert.equal(reservation?.reserved, true, `${scenario.id}: interaction was not reserved`);
  runContext = recordRunIo(runContext, 'interaction_reservations');
  runContext = emitStep(advanceRunContext(runContext, 'reserved'));

  const answer = await orchestrator.askAssistant(input, {
    runContext,
    onRunStep(context) {
      emitStep(context);
    }
  });
  runContext = recordRunIo(answer.run_context, 'completion_writes');
  assertRunIoBudget(runContext, { strict: true });
  await runtime.interactions.record({
    conversation: {
      endpoint: '/prod-api/customer-support-agent/v1/assistant/query',
      input,
      answer: {
        ...answer,
        run_context: runContext
      },
      terminal_status: 'completed',
      http_status: 200
    },
    reservation
  });
  runContext = emitStep(advanceRunContext(runContext, 'completed'));

  const actualDelta = ioDelta(beforeIo, actualIo);
  assert.deepEqual(stepLogs.map((entry) => entry.step), EXPECTED_STEPS, `${scenario.id}: invalid step order`);
  assert.ok(
    runContext.io.model_calls >= 1 && runContext.io.model_calls <= 7,
    `${scenario.id}: invalid model call count`
  );
  assert.ok(
    runContext.io.knowledge_tool_calls >= 0 && runContext.io.knowledge_tool_calls <= 8,
    `${scenario.id}: invalid knowledge tool call count`
  );
  assert.deepEqual({
    ...runContext.io,
    model_calls: EXPECTED_IO.model_calls,
    knowledge_tool_calls: EXPECTED_IO.knowledge_tool_calls
  }, EXPECTED_IO, `${scenario.id}: invalid RunContext I/O`);
  assert.deepEqual(actualDelta, {
    conversation_reads: 1,
    knowledge_reads: 1,
    model_calls: 1,
    completion_writes: 1,
    interaction_reservations: 1,
    billing_reads: 1,
    validation_reads: 1
  }, `${scenario.id}: hidden or repeated port I/O`);
  assert.equal(answer.intent, 'general_support', `${scenario.id}: unexpected control intent`);
  assert.equal(answer.model_status?.degraded, false, `${scenario.id}: model response degraded`);
  assert.ok(String(answer.reply || '').trim(), `${scenario.id}: empty reply`);
  assertReplyLanguage(answer.reply, scenario.locale, scenario.id);

  const result = {
    id: scenario.id,
    locale: scenario.locale,
    latency_ms: Date.now() - started,
    reply_preview: replyPreview(answer.reply),
    io: runContext.io
  };
  console.log(JSON.stringify({
    event: 'assistant_model_smoke_case',
    status: 'pass',
    ...result
  }));
  return result;
}

function createSafeBatteries(actualIo) {
  const conversations = attachPortMethods(
    createPortDescriptor({
      kind: 'conversation_store',
      name: 'counted-smoke-conversations',
      capabilities: ['single-read', 'no-external-io']
    }),
    {
      async get() {
        actualIo.conversation_reads += 1;
        return { turns: [] };
      },
      async recordTurn() {},
      async list() {
        return [];
      },
      async insights() {
        return {};
      }
    }
  );
  const tools = attachPortMethods(
    createPortDescriptor({
      kind: 'tool',
      name: 'counted-smoke-tools',
      capabilities: ['read-only', 'no-account-data', 'no-external-io']
    }),
    {
      async loadBillingContext() {
        actualIo.billing_reads += 1;
        return {
          source: 'real-model-smoke-no-account-data',
          customer: { id: null, verified: false },
          subscriptions: [],
          transactions: [],
          invoices: [],
          refund_eligibility: {
            eligible: 'unknown',
            reason: 'No account data is used by the real-model smoke test.'
          }
        };
      },
      async validateClinkSupportInput() {
        actualIo.validation_reads += 1;
        return [];
      }
    }
  );
  const events = attachPortMethods(
    createPortDescriptor({
      kind: 'event_store',
      name: 'smoke-events',
      capabilities: ['no-external-io']
    }),
    {
      async record() {},
      async list() {
        return [];
      }
    }
  );
  const runs = attachPortMethods(
    createPortDescriptor({
      kind: 'run_store',
      name: 'smoke-runs',
      capabilities: ['no-external-io']
    }),
    {
      async configure() {},
      async create() {},
      async get() {
        return null;
      },
      async execute() {},
      async fail() {}
    }
  );
  const interactions = attachPortMethods(
    createPortDescriptor({
      kind: 'interaction_store',
      name: 'counted-smoke-interactions',
      capabilities: ['idempotency', 'no-external-io']
    }),
    {
      async reserve() {
        actualIo.interaction_reservations += 1;
        return {
          reserved: true,
          replay: false,
          in_progress: false,
          reservation_key: 'real-model-smoke'
        };
      },
      async record() {
        actualIo.completion_writes += 1;
      },
      async release() {}
    }
  );
  return {
    conversations,
    tools,
    events,
    runs,
    interactions
  };
}

function withCountedLivePorts(runtime, actualIo) {
  return {
    ...runtime,
    knowledge: {
      ...runtime.knowledge,
      async retrieve(input) {
        actualIo.knowledge_reads += 1;
        return runtime.knowledge.retrieve(input);
      }
    },
    model: {
      ...runtime.model,
      async ready() {
        return runtime.model.ready();
      },
      async generateAnswer(query, context) {
        actualIo.model_calls += 1;
        return runtime.model.generateAnswer(query, context);
      }
    }
  };
}

function createActualIoCounters() {
  return {
    conversation_reads: 0,
    knowledge_reads: 0,
    model_calls: 0,
    completion_writes: 0,
    interaction_reservations: 0,
    billing_reads: 0,
    validation_reads: 0
  };
}

function ioDelta(before, after) {
  return Object.fromEntries(
    Object.keys(after).map((key) => [key, Number(after[key]) - Number(before[key] || 0)])
  );
}

function assertReplyLanguage(reply, locale, caseId) {
  const text = String(reply || '');
  if (locale === 'en-US') {
    assert.equal(/[\u3400-\u9fff]/u.test(text), false, `${caseId}: English reply contains Chinese text`);
    return;
  }
  assert.equal(/[\u3400-\u9fff]/u.test(text), true, `${caseId}: Chinese reply contains no Chinese text`);
}

function replyPreview(reply) {
  return String(reply || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function developersPageContext() {
  return {
    url: 'https://dashboard.clinkbill.dev/developers',
    title: 'Developers - Clink',
    product_area: 'Developers',
    visible_section: 'API Keys and Webhooks',
    visible_text: 'API Keys, Webhooks, Skill Marketplace, Developer Documentation, Checkout Session'
  };
}

function smokeError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
