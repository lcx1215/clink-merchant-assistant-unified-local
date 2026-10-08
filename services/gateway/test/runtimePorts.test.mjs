import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import { loadConfig } from '../src/config.mjs';
import { createDefaultRuntime } from '../src/runtime/defaultRuntime.mjs';
import { createAnthropicCompatibleModelPort } from '../src/runtime/modelProviders/anthropicCompatibleModel.mjs';
import {
  attachPortMethods,
  createPortDescriptor,
  describeRuntimeBundle,
  ensureRuntimeBundle
} from '../src/runtime/ports.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = packageRoot;
const legacyStorePattern = /sqlite|jsonl|local-jsonl-run/i;
const config = loadConfig({
  WORKSPACE_ROOT: workspaceRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_ENGINE: 'local'
});

test('default runtime exposes serializable adapter descriptors', () => {
  const runtime = createDefaultRuntime(config);
  const manifest = runtime.describe();

  assert.equal(manifest.schema_version, 'assistant.runtime.v1');
  assert.equal(manifest.runtime_bundle.schema_version, 'assistant.runtime_bundle.v1');
  assert.equal(manifest.runtime_bundle.status, 'ready');
  assert.equal(manifest.runtime_bundle.health.status, 'ready');
  assert.deepEqual(manifest.runtime_bundle.health.blocked_slots, []);
  assert.equal(manifest.runtime_bundle.orchestrator_entrypoint, 'createOrchestrator(config, runtime)');
  assert.equal(manifest.runtime_bundle.battery_slots.some((slot) => slot.slot === 'model' && slot.current_adapter === 'model-gateway'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.some((slot) => slot.slot === 'knowledge' && slot.current_adapter === 'local-json-knowledge'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.some((slot) => slot.slot === 'runs' && slot.current_adapter === 'local-memory-run-store'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.some((slot) => slot.slot === 'events' && slot.current_adapter === 'local-memory-event-store'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.some((slot) => slot.slot === 'conversations' && slot.current_adapter === 'local-memory-conversation-store'), true);
  assert.doesNotMatch(
    JSON.stringify(manifest.runtime_bundle),
    legacyStorePattern
  );
  assert.equal(manifest.runtime_bundle.battery_slots.some((slot) => slot.slot === 'conversations' && slot.current_adapter.includes('conversation-store')), true);
  assert.equal(manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'model').required_methods.includes('generateAnswer'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'knowledge').required_methods.includes('retrieve'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'conversations').required_methods.includes('recordTurn'), true);
  assert.equal(manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'conversations').required_methods.includes('insights'), true);
  assert.equal(manifest.runtime_bundle.invariants.some((item) => item.includes('Identity, tenant scope, secrets')), true);
  assert.equal(manifest.contract.public_api, 'versioned HTTP JSON API');
  assert.equal(manifest.contract.adapter_boundary, 'package-local runtime ports');
  assert.equal(manifest.contract.runtime_bundle.schema_version, 'assistant.runtime_bundle.v1');
  assert.equal(manifest.contract.live_external_systems, false);

  for (const key of ['model', 'knowledge', 'tools', 'contextCards', 'events', 'conversations', 'runs', 'interactions']) {
    assert.equal(typeof runtime[key], 'object');
    assert.equal(typeof manifest.runtime[key].kind, 'string');
    assert.equal(typeof manifest.runtime[key].name, 'string');
    assert.equal(Array.isArray(manifest.runtime[key].capabilities), true);
  }

  assert.equal(typeof runtime.model.generateAnswer, 'function');
  assert.equal(typeof runtime.knowledge.retrieve, 'function');
  assert.equal(typeof runtime.tools.loadBusinessContext, 'function');
  assert.equal(typeof runtime.tools.validateSupportInput, 'function');
  assert.equal(typeof runtime.contextCards.select, 'function');
  assert.equal(typeof runtime.events.record, 'function');
  assert.equal(typeof runtime.conversations.recordTurn, 'function');
  assert.equal(typeof runtime.conversations.insights, 'function');
  assert.equal(typeof runtime.interactions.reserve, 'function');
  assert.equal(typeof runtime.interactions.record, 'function');
  assert.equal(typeof runtime.interactions.release, 'function');
  assert.equal(typeof runtime.runs.create, 'function');
  assert.equal(manifest.runtime.knowledge.capabilities.includes('configured-knowledge-documents'), true);
  assert.equal(manifest.runtime.knowledge.capabilities.includes('local-documents'), true);
  assert.equal(manifest.runtime.tools.capabilities.includes('support-input-validation'), true);
  assert.equal(manifest.contract.execution_boundary.default_execution, 'blocked');
  assert.equal(manifest.contract.model_gateway.schema_version, 'model.gateway.v1');
  assert.equal(manifest.contract.model_battery_contract.schema_version, 'assistant.model_battery.v1');
  assert.equal(manifest.contract.model_battery_contract.shared_instruction_builder, 'buildProviderInstructions');
  assert.equal(manifest.contract.model_battery_contract.shared_input_builder, 'buildProviderInput');
  assert.equal(manifest.contract.model_battery_contract.output_contract, 'model.answer.v1');
  assert.equal(manifest.contract.supported_model_providers.includes('anthropic-compatible'), true);
  assert.doesNotMatch(JSON.stringify(manifest), /function|=>/);
});

test('runtime bundle reports invalid and custom battery slots without leaking metadata objects', () => {
  const required = {
    model: ['generateAnswer'],
    custom: ['execute']
  };
  const ports = {
    model: createPortDescriptor({
      kind: 'model',
      name: 'broken-model',
      metadata: {
        safe: 'yes',
        nested: { secret: 'hidden' },
        list: ['hidden']
      }
    }),
    custom: createPortDescriptor({
      kind: 'custom',
      name: 'custom-port',
      status: 'blocked'
    })
  };

  const description = describeRuntimeBundle(ports, required);
  assert.equal(description.status, 'invalid');
  assert.deepEqual(description.health.invalid_slots, ['model', 'custom']);
  assert.equal(description.battery_slots[1].replacement_scope, 'package-local runtime adapter');
  assert.equal(ports.model.metadata.safe, 'yes');
  assert.equal('nested' in ports.model.metadata, false);
  assert.equal('list' in ports.model.metadata, false);

  assert.throws(
    () => ensureRuntimeBundle(ports, required),
    error => (
      error.message === 'runtime_bundle_invalid:model,custom'
      && error.failures.length === 2
    )
  );
});

test('runtime bundle accepts model battery swap while preserving response envelope', async () => {
  const modelBattery = attachPortMethods(
    createPortDescriptor({
      kind: 'model',
      name: 'fixture-company-model-gateway',
      version: 'model.fixture.v1',
      capabilities: ['structured-output-contract', 'company-gateway'],
      metadata: {
        provider_id: 'company-model-gateway',
        provider_slot: 'model_provider',
        runtime_label: 'fixture company model gateway',
        model: 'company-support-model'
      }
    }),
    {
      async generateAnswer(query) {
        return {
          reply: `battery model answer:${query.message}`,
          intent: 'docs_qa',
          confidence: 0.92,
          needs_handoff: false,
          citations: [
            {
              source: 'fixture-company-kb',
              id: 'company-doc-1',
              title: 'Company Model Citation',
              url: 'https://docs.example.com/docs/company-model'
            }
          ],
          tool_results: [
            {
              tool: 'fixture.modelBattery',
              status: 'ok'
            }
          ],
          source: 'runtime:model:fixture-company-model-gateway',
          knowledge_base: 'FixtureKB'
        };
      }
    }
  );
  const knowledgeBattery = attachPortMethods(
    createPortDescriptor({
      kind: 'knowledge',
      name: 'fixture-company-kb',
      version: 'knowledge.fixture.v1',
      capabilities: ['citations']
    }),
    {
      async retrieve() {
        return [{
          id: 'company-doc-1',
          title: 'Company Model Citation',
          content: 'Company model gateway documentation.',
          source: 'fixture-company-kb',
          visibility: 'customer',
          url: 'https://docs.example.com/docs/company-model'
        }];
      }
    }
  );

  const runtime = createDefaultRuntime(config, {
    batteries: {
      model: modelBattery,
      knowledge: knowledgeBattery
    }
  });
  const manifest = runtime.describe();
  const orchestrator = createOrchestrator(config, runtime);
  const answer = await orchestrator.askAssistant({
    message: 'How do I use the company model gateway?',
    page_context: {
      title: 'Docs',
      product_area: 'Developers',
      visible_text: 'Company model gateway docs'
    }
  });

  const modelSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'model');
  assert.equal(modelSlot.current_adapter, 'fixture-company-model-gateway');
  assert.equal(modelSlot.methods_present, true);
  assert.equal(manifest.contract.model_provider, 'company-model-gateway');
  assert.equal(manifest.contract.model_provider_slot.adapter, 'fixture-company-model-gateway');
  assert.equal(answer.schema_version, 'assistant.response.v1');
  assert.equal(answer.reply, 'battery model answer:How do I use the company model gateway?');
  assert.equal(answer.has_reliable_answer, true);
  assert.equal(answer.evidence[0].source, 'fixture-company-kb');
  assert.equal(answer.assignment.schema_version, 'assistant.assignment.v1');
  assert.equal(answer.context_audit.schema_version, 'assistant.context_audit.v1');
});

test('runtime bundle accepts knowledge battery swap behind the same local model and query API', async () => {
  const knowledgeBattery = attachPortMethods(
    createPortDescriptor({
      kind: 'knowledge',
      name: 'fixture-company-qa-knowledge',
      version: 'knowledge.fixture.v1',
      capabilities: ['qa-records', 'citations']
    }),
    {
      async retrieve(input) {
        return [
          {
            id: 'qa-wallet-init',
            title: 'Wallet init QA record',
            content: `Intent ${input.intent}: use wallet init only from a controlled backend operator flow. Keep API keys and wallet secrets in server-side secret storage.`,
            visibility: 'customer',
            url: 'https://docs.example.com/api-reference/support_cli',
            source: 'fixture-company-qa'
          }
        ];
      }
    }
  );
  const modelBattery = attachPortMethods(
    createPortDescriptor({
      kind: 'model',
      name: 'fixture-grounded-model',
      version: 'model.fixture.v1',
      capabilities: ['grounded-answer']
    }),
    {
      async generateAnswer(query, context) {
        const doc = context.grounding.knowledge[0];
        return {
          reply: `服务端按知识处理，密钥不能发到聊天或前端执行：${query.message}`,
          intent: 'ignored-model-intent',
          confidence: 0.9,
          needs_handoff: false,
          citations: [{
            id: doc.id,
            title: doc.title,
            source: doc.source,
            url: doc.url
          }],
          tool_results: [],
          response_strategy: context.grounding.response_strategy,
          source: 'runtime:model:fixture',
          knowledge_base: 'Customer Support'
        };
      }
    }
  );

  const runtime = createDefaultRuntime(config, {
    batteries: {
      knowledge: knowledgeBattery,
      model: modelBattery
    }
  });
  const manifest = runtime.describe();
  const orchestrator = createOrchestrator(config, runtime);
  const answer = await orchestrator.askAssistant({
    message: 'provider-cli wallet init 怎么用？',
    page_context: {
      title: 'provider-cli',
      product_area: 'Developers',
      visible_text: 'wallet init'
    }
  });

  const knowledgeSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'knowledge');
  assert.equal(knowledgeSlot.current_adapter, 'fixture-company-qa-knowledge');
  assert.equal(knowledgeSlot.methods_present, true);
  assert.equal(answer.schema_version, 'assistant.response.v1');
  assert.equal(answer.intent, 'general_support');
  assert.equal(answer.evidence[0].source, 'fixture-company-qa');
  assert.match(answer.reply, /服务端|密钥|不能发到聊天或前端执行/);
  assert.equal(answer.assignment.schema_version, 'assistant.assignment.v1');
  assert.equal(answer.context_audit.schema_version, 'assistant.context_audit.v1');
});

test('default knowledge battery can include an additional QA knowledge source from config', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-extra-knowledge-'));
  const extraKnowledgePath = path.join(dir, 'extra-knowledge.json');
  fs.writeFileSync(extraKnowledgePath, `${JSON.stringify({
    version: 1,
    documents: [
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'extra-kb-shipping-policy',
        module: 'billing',
        intent: 'docs_qa',
        question_variants: ['external knowledge base shipping policy'],
        answer_template: 'External knowledge source says shipping policy questions must be routed to the account operations queue.',
        citations: [
          {
            id: 'extra_shipping_policy',
            title: 'External Shipping Policy',
            url: '/external-kb/shipping-policy'
          }
        ],
        safety_flags: ['external_knowledge_source']
      }
    ]
  }, null, 2)}\n`, 'utf8');

  const extraConfig = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local',
    ASSISTANT_KNOWLEDGE_ENABLED: 'true',
    KNOWLEDGE_ADDITIONAL_PATHS: extraKnowledgePath
  });
  const runtime = createDefaultRuntime(extraConfig);
  const docs = await runtime.knowledge.retrieve({
    intent: 'docs_qa',
    message: 'external knowledge base shipping policy',
    pageContext: {
      title: 'External KB',
      product_area: 'billing',
      visible_text: 'shipping policy'
    }
  });

  assert.equal(extraConfig.knowledgePaths.includes(extraKnowledgePath), true);
  assert.equal(docs[0].id, 'extra-kb-shipping-policy');
  assert.equal(docs[0].schema_version, 'assistant.qa_record.v1');
  assert.equal(docs[0].source_kind, 'qa_record');
  assert.equal(docs[0].source, path.basename(extraKnowledgePath));
});

test('local memory is the default runtime store and explicit DynamoDB configuration does not leak AWS credentials', () => {
  const endpointOnlyConfig = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local',
    DYNAMODB_ENDPOINT: 'http://127.0.0.1:8000'
  });
  const endpointOnlyRuntime = createDefaultRuntime(endpointOnlyConfig);
  const endpointOnlyManifest = endpointOnlyRuntime.describe();
  const endpointOnlyRunSlot = endpointOnlyManifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'runs');

  assert.equal(endpointOnlyRunSlot.current_adapter, 'local-memory-run-store');
  assert.equal(endpointOnlyRunSlot.status, 'ready');
  assert.equal('path' in endpointOnlyConfig.runStore, false);
  assert.doesNotMatch(
    JSON.stringify(endpointOnlyManifest.runtime_bundle),
    legacyStorePattern
  );

  const dynamoConfig = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local',
    ASSISTANT_RUNTIME_STORE: 'dynamodb',
    DYNAMODB_ENDPOINT: 'http://127.0.0.1:8000',
    DYNAMODB_RUNTIME_TABLE: 'assistant-runtime-test',
    DYNAMODB_RETENTION_DAYS: '30',
    AWS_ACCESS_KEY_ID: 'test-access-key',
    AWS_SECRET_ACCESS_KEY: 'test-secret-must-not-leak'
  });
  const runtime = createDefaultRuntime(dynamoConfig);
  const manifest = runtime.describe();
  const runSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'runs');
  const eventSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'events');
  const conversationSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'conversations');
  const serialized = JSON.stringify(manifest);

  assert.equal(dynamoConfig.dynamoDb.runtimeTable, 'assistant-runtime-test');
  assert.equal(dynamoConfig.runStore.dynamoDb.runtimeTable, 'assistant-runtime-test');
  assert.equal('customerSupportAgentGateway' in dynamoConfig, false);
  assert.equal(runSlot.current_adapter, 'dynamodb-run-store');
  assert.equal(eventSlot.current_adapter, 'dynamodb-event-store');
  assert.equal(conversationSlot.current_adapter, 'dynamodb-conversation-store');
  assert.doesNotMatch(serialized, /test-access-key|test-secret-must-not-leak|AWS_SECRET_ACCESS_KEY/);
});

test('production runtime does not expose local billing fixtures as account data', async () => {
  const runtime = createDefaultRuntime(loadConfig({
    NODE_ENV: 'production',
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local'
  }));

  const billing = await runtime.tools.loadBusinessContext({
    user: {
      email: 'customer@example.com'
    },
    authContext: {
      tenant_id: 'tenant_example',
      account_id: 'acct_demo',
      user_id: 'user_ops',
      scoped: true
    }
  });

  assert.equal(runtime.tools.name, 'optional-business-context-tools');
  assert.equal(runtime.tools.capabilities.includes('optional-host-data'), true);
  assert.equal(billing.source, 'not-connected');
  assert.equal(billing.account, null);
  assert.deepEqual(billing.records, []);
  assert.doesNotMatch(JSON.stringify(billing), /fixture_001|29|Pro Monthly/);
});

test('runtime bundle rejects battery swaps that do not implement required methods', () => {
  assert.throws(
    () => createDefaultRuntime(config, {
      batteries: {
        knowledge: createPortDescriptor({
          kind: 'knowledge',
          name: 'broken-knowledge-battery'
        })
      }
    }),
    /runtime_port_missing_method:retrieve/
  );
});

test('custom conversation persistence requires a matching interaction persistence adapter', () => {
  const conversations = {
    async recordTurn() {},
    async list() {},
    async get() {},
    async insights() {}
  };
  const interactions = {
    async reserve() {},
    async record() {},
    async release() {}
  };

  assert.throws(
    () => createDefaultRuntime(config, { batteries: { conversations } }),
    /runtime_interactions_required_with_custom_persistence/
  );

  const runtime = createDefaultRuntime(config, {
    batteries: { conversations, interactions }
  });
  assert.equal(runtime.conversations, conversations);
  assert.equal(runtime.interactions, interactions);
  assert.equal(
    runtime.describe().runtime_bundle.battery_slots.some(slot => slot.slot === 'interactions'),
    true
  );
});

test('orchestrator accepts a custom runtime without importing Node internals into callers', async () => {
  const customRuntime = {
    knowledge: {
      async retrieve() {
        return [{
          id: 'custom-doc',
          title: 'Custom Adapter Doc',
          content: 'Custom adapter evidence',
          visibility: 'customer',
          source: 'custom-knowledge-adapter',
          url: 'https://docs.example.com/docs/custom'
        }];
      }
    },
    tools: {
      async loadBusinessContext() {
        return {
          source: 'custom-tools',
          customer: { verified: false },
          transactions: [],
          invoices: [],
          subscriptions: []
        };
      },
      async validateSupportInput() {
        return [];
      }
    },
    model: {
      async generateAnswer(query) {
        return {
          reply: `custom:${query.message}`,
          intent: 'custom_runtime',
          confidence: 0.91,
          needs_handoff: false,
          citations: [
            {
              source: 'custom-knowledge-adapter',
              id: 'custom-doc',
              title: 'Custom Adapter Doc',
              url: 'https://docs.example.com/docs/custom'
            }
          ],
          tool_results: [
            {
              tool: 'custom.tool',
              status: 'ok'
            }
          ],
          source: 'runtime:model:custom'
        };
      }
    },
    contextCards: {
      async select() {
        return {
          schema_version: 'assistant.context_cards.v1',
          request_id: 'custom-cards',
          cards: [],
          page_context_used: {},
          source: 'custom'
        };
      }
    }
  };

  const orchestrator = createOrchestrator(config, customRuntime);
  const answer = await orchestrator.askAssistant({
    message: 'hello adapter',
    page_context: {
      title: 'Adapter Test',
      visible_text: 'custom adapter'
    }
  });

  assert.equal(answer.reply, 'custom:hello adapter');
  assert.equal(answer.intent, 'general_support');
  assert.equal(answer.mode, 'answer');
  assert.equal(answer.has_reliable_answer, true);
  assert.equal(answer.evidence[0].source, 'custom-knowledge-adapter');
  assert.equal(answer.source, 'runtime:model:custom');
});

test('openai-compatible runtime returns one controlled degraded answer when api key is not configured', async () => {
  const remoteConfig = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_BASE_URL: 'https://private-model.example.invalid/v1',
    LLM_API_STYLE: 'responses',
    LLM_MODEL: 'gpt-5.5',
    LLM_API_KEY: ''
  });
  const runtime = createDefaultRuntime(remoteConfig);
  const manifest = runtime.describe();
  const orchestrator = createOrchestrator(remoteConfig, runtime);

  const answer = await orchestrator.askAssistant({
    message: 'Webhook 验签失败怎么办？',
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_text: 'Webhook 401 SIGNATURE_INVALID'
    }
  });

  assert.equal(manifest.runtime.model.name, 'model-gateway');
  assert.equal(manifest.runtime.model.status, 'missing_api_key');
  assert.equal(manifest.contract.model_gateway.provider, 'openai-compatible-model');
  assert.equal(manifest.contract.live_external_systems, false);
  assert.match(answer.source, /\+degraded$/);
  const llmResult = answer.tool_results.find(result => result.tool === 'llm.openaiCompatible');
  const gatewayResult = answer.tool_results.find(result => result.tool === 'model.gateway');
  assert.equal(llmResult.status, 'skipped');
  assert.equal(llmResult.reason, 'missing_api_key');
  assert.equal(gatewayResult.status, 'ok');
  assert.match(answer.reply, /暂时无法生成可靠回答/);
  assert.doesNotMatch(answer.reply, /x-webhook-Timestamp|x-webhook-Signature|support_WEBHOOK_SIGNING_KEY/);
});

test('openai-compatible runtime accepts a privately injected model base URL', () => {
  const remoteConfig = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_BASE_URL: 'https://private-model.example.invalid/v1',
    LLM_MODEL: 'gpt-5.5',
    LLM_API_KEY: 'test-key-never-log-or-export'
  });

  assert.equal(remoteConfig.llm.baseUrl, 'https://private-model.example.invalid/v1');
  assert.equal(remoteConfig.llm.apiStyle, 'responses');
  assert.equal(remoteConfig.llm.model, 'gpt-5.5');
});

test('disabled model provider slot keeps contract stable but does not produce a reliable answer', async () => {
  const disabledConfig = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_MODEL_PROVIDER: 'disabled'
  });
  const runtime = createDefaultRuntime(disabledConfig);
  const manifest = runtime.describe();
  const orchestrator = createOrchestrator(disabledConfig, runtime);
  const answer = await orchestrator.askAssistant({
    message: 'Webhook 验签失败怎么办？',
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_text: 'Webhook 401 SIGNATURE_INVALID'
    }
  });

  assert.equal(manifest.contract.model_provider, 'disabled');
  assert.equal(manifest.contract.model_provider_slot.status, 'missing_model_provider');
  assert.equal(manifest.contract.model_gateway.model_provider_slot.provider, 'disabled');
  assert.equal(answer.has_reliable_answer, false);
  assert.equal('needs_handoff' in answer, false);
  assert.equal(answer.intent, 'general_support');
  assert.match(answer.reply, /暂时无法生成可靠回答|联系支持/i);
  assert.equal(answer.tool_results.find(result => result.tool === 'model.providerSlot').status, 'missing');
});

test('openai-compatible runtime calls responses endpoint and returns model answer', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const body = JSON.parse(options.body);
    calls.push({
      url,
      authorization: options.headers?.authorization,
      body
    });
    const citationId = firstPublicKnowledgeId(body);
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          output_text: JSON.stringify({
            reply: '模型回答：请先确认 Webhook signing secret、原始请求体和时间戳。',
            confidence: 0.88,
            needs_handoff: false,
            citation_ids: citationId ? [citationId] : [],
            handoff_reason: ''
          })
        };
      }
    };
  };

  try {
    const remoteConfig = loadConfig({
      WORKSPACE_ROOT: workspaceRoot,
      AGENT_PACKAGE_ROOT: packageRoot,
      AGENT_MODEL_PROVIDER: 'openai-compatible',
      LLM_BASE_URL: 'https://private-model.example.invalid/v1',
      LLM_API_STYLE: 'responses',
      LLM_MODEL: 'gpt-5.5',
      LLM_MAX_OUTPUT_TOKENS: '321',
      LLM_API_KEY: 'test-key-never-log-or-export'
    });
    const runtime = createDefaultRuntime(remoteConfig);
    const orchestrator = createOrchestrator(remoteConfig, runtime);
    const stripeMessageKey = ['sk', 'live', 'prompt_message_secret'].join('_');
    const stripeUrlKey = ['sk', 'test', 'prompt_url_secret'].join('_');
    const stripeVisibleKey = ['sk', 'live', 'prompt_secret'].join('_');
    const answer = await orchestrator.askAssistant({
      request_id: 'req_remote_test',
      auth_context: {
        tenant_id: 'tenant_example',
        account_id: 'acct_demo',
        user_id: 'user_ops',
        scoped: true,
        source: 'test-token-binding'
      },
      message: 'Webhook 验签失败怎么办？请联系 customer@example.com，密钥是 ' + stripeMessageKey + '。' + 'x'.repeat(5_000),
      page_context: {
        url: 'https://account.example.com/webhooks?token=' + stripeUrlKey,
        title: 'Developers / Webhooks',
        product_area: 'Developers',
        visible_text: 'Webhook 401 SIGNATURE_INVALID Bearer abc.def api_key=' + stripeVisibleKey
      },
      conversation: {
        session_id: 'sess_provider_context',
        last_intent: 'webhook_signature',
        unresolved_issue: 'Webhook 验签失败 server_secret_prompt'
      }
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://private-model.example.invalid/v1/responses');
    assert.equal(calls[0].authorization, 'Bearer test-key-never-log-or-export');
    assert.equal(calls[0].body.model, 'gpt-5.5');
    assert.equal(calls[0].body.store, false);
    assert.equal(calls[0].body.stream, true);
    assert.equal(calls[0].body.max_output_tokens, 321);
    assert.equal(typeof calls[0].body.instructions, 'string');
    assert.match(calls[0].body.instructions, /Answer the current question directly/);
    assert.doesNotMatch(calls[0].body.instructions, /assistant\.model_battery\.v1/);
    assert.equal(Array.isArray(calls[0].body.input), true);
    assert.equal(calls[0].body.input[0].role, 'user');
    assert.equal(calls[0].body.input[0].content[0].type, 'input_text');
    assert.match(calls[0].body.input[0].content[0].text, /Webhook/);
    const providerInput = JSON.parse(calls[0].body.input[0].content[0].text);
    assert.equal(providerInput.model_battery_contract.schema_version, 'assistant.model_battery.v1');
    assert.equal(providerInput.model_battery_contract.role, 'draft_user_facing_answer_only');
    assert.equal(providerInput.model_battery_contract.shared_builders.instructions, 'buildProviderInstructions');
    assert.equal(providerInput.model_battery_contract.shared_builders.input, 'buildProviderInput');
    assert.equal(providerInput.model_battery_contract.model_is_not_authority_for.includes('identity_scope'), true);
    assert.equal(providerInput.model_battery_contract.backend_guards.includes('customer_visible_answer_polishing'), true);
    assert.equal('session_id' in providerInput.conversation_context, false);
    assert.doesNotMatch(JSON.stringify(providerInput), /sess_provider_context/u);
    assert.equal(providerInput.conversation_context.last_intent, 'webhook_signature');
    assert.equal(providerInput.conversation_context.unresolved_issue, 'Webhook 验签失败 server_secret_[redacted]');
    assert.equal(providerInput.user_question.length <= 20_000, true);
    assert.equal(providerInput.user_question.length > 4_000, true);
    assert.equal(providerInput.user_question.endsWith('x'.repeat(100)), true);
    assert.match(providerInput.user_question, /\[redacted email\]/);
    assert.match(providerInput.user_question, /sk_live_\[redacted\]/);
    assert.match(providerInput.page_context.url, /token=\[redacted\]/);
    assert.match(providerInput.page_context.visible_text, /Bearer \[redacted\]/);
    assert.match(providerInput.page_context.visible_text, /api_key=\[redacted\]/);
    assert.equal(providerInput.runtime_assignment_hint.schema_version, 'assistant.assignment_hint.v1');
    assert.equal(providerInput.runtime_assignment_hint.route, 'general_support');
    assert.equal(providerInput.runtime_assignment_hint.response_boundary.includes('No queue, ticket, or human session is created'), true);
    assert.equal('owner_queue' in providerInput.runtime_assignment_hint, false);
    assert.equal('handoff_recommended' in providerInput.runtime_assignment_hint, false);
    assert.equal(providerInput.context_guarantee.schema_version, 'assistant.llm_context_guarantee.v1');
    assert.equal(providerInput.context_guarantee.source, 'agent_runtime');
    assert.equal(providerInput.context_guarantee.context_audit_schema, 'assistant.context_audit.v1');
    assert.equal(providerInput.context_guarantee.quality.label, 'thin');
    assert.equal(providerInput.context_guarantee.quality.missing_fields.includes('page_context.visible_section'), true);
    assert.equal(providerInput.context_guarantee.allowed_context_fields.includes('page_context.visible_text'), true);
    assert.equal(providerInput.context_guarantee.forbidden_context_fields.includes('api_keys'), true);
    assert.equal(providerInput.context_guarantee.model_must_use_citation_ids_only, false);
    assert.equal(providerInput.knowledge.every((item) => (
      !item.citation_allowed || Boolean(item.url)
    )), true);
    assert.equal(providerInput.context_guarantee.identity_boundary.scope_granularity, 'tenant_account_user');
    assert.equal(providerInput.context_guarantee.identity_boundary.tenant_id_present, true);
    assert.equal(providerInput.context_guarantee.identity_boundary.account_id_present, true);
    assert.equal(providerInput.context_guarantee.identity_boundary.user_id_present, true);
    assert.equal(providerInput.context_guarantee.identity_boundary.authorization_layer, 'backend_only');
    assert.equal(providerInput.context_guarantee.backend_owned_fields.includes('assistant.assignment.v1'), true);
    assert.equal(providerInput.context_guarantee.backend_owned_fields.includes('assistant.identity_scope.v2'), true);
    assert.equal(providerInput.support_policy.recommend_support_team, false);
    assert.equal(providerInput.support_policy.priority, null);
    assert.equal(providerInput.support_policy.type, 'not_required');
    assert.equal('handoff_policy' in providerInput, false);
    assert.equal('owner_queue' in providerInput.context_guarantee.assignment, false);
    assert.equal('handoff_recommended' in providerInput.context_guarantee.assignment, false);
    assert.equal(providerInput.knowledge_sources.active_sources.length > 0, true);
    assert.doesNotMatch(JSON.stringify(calls[0].body.input), /test-key-never-log-or-export/);
    assert.doesNotMatch(JSON.stringify(calls[0].body.input), /user_ops|acct_demo|tenant_example/);
    const serializedContext = JSON.stringify({
      user_question: providerInput.user_question,
      page_context: providerInput.page_context,
      conversation_context: providerInput.conversation_context,
      persisted_conversation: providerInput.persisted_conversation
    });
    for (const marker of [
      'customer@example.com',
      stripeMessageKey,
      stripeUrlKey,
      'abc.def',
      stripeVisibleKey,
      'server_secret_prompt'
    ]) {
      assert.equal(serializedContext.includes(marker), false, marker);
    }
    assert.equal(answer.source, 'runtime:model:openai-compatible');
    assert.match(answer.reply, /模型回答/);
    assert.equal(answer.tool_results.find(result => result.tool === 'llm.openaiCompatible').status, 'ok');
    assert.equal(answer.tool_results.find(result => result.tool === 'model.structuredOutput').status, 'ok');
    assert.equal(answer.tool_results.find(result => result.tool === 'model.gateway').fallback, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('configured OpenAI request variants each make one call with the agent-selected language', async () => {
  const originalFetch = globalThis.fetch;
  try {
    for (const requestVariant of ['default', 'messages']) {
      const calls = [];
      globalThis.fetch = async (url, options = {}) => {
        const body = JSON.parse(options.body);
        calls.push({
          url,
          body
        });
        const citationId = firstPublicKnowledgeId(body);
        return {
          ok: true,
          status: 200,
          headers: {
            get() {
              return 'application/json';
            }
          },
          async json() {
            return {
              output_text: JSON.stringify({
                reply: 'Use the Developers page to configure the webhook endpoint.',
                confidence: 0.9,
                needs_handoff: false,
                citation_ids: citationId ? [citationId] : []
              })
            };
          }
        };
      };

      const remoteConfig = loadConfig({
        WORKSPACE_ROOT: workspaceRoot,
        AGENT_PACKAGE_ROOT: packageRoot,
        AGENT_MODEL_PROVIDER: 'openai-compatible',
        LLM_BASE_URL: 'https://private-model.example.invalid/v1',
        LLM_API_STYLE: 'responses',
        LLM_REQUEST_VARIANT: requestVariant,
        LLM_MODEL: 'gpt-5.5',
        LLM_API_KEY: 'test-key-never-log-or-export'
      });
      const runtime = createDefaultRuntime(remoteConfig);
      const orchestrator = createOrchestrator(remoteConfig, runtime);
      const answer = await orchestrator.askAssistant({
        request_id: `req_variant_${requestVariant}`,
        message: '怎么通过 API 创建 webhook',
        page_context: {
          title: 'Developers / Webhooks',
          product_area: 'Developers',
          safe_metadata: {
            locale: 'en-US'
          }
        }
      });

      assert.equal(calls.length, 1, requestVariant);
      assert.equal(calls[0].url, 'https://private-model.example.invalid/v1/responses');
      const providerInputText = requestVariant === 'messages'
        ? calls[0].body.input[1].content[0].text
        : calls[0].body.input[0].content[0].text;
      const providerInput = JSON.parse(providerInputText);
      assert.equal(providerInput.response_language, 'en-US', requestVariant);
      assert.equal(providerInput.response_policy.model_must_follow_response_language, true);
      if (requestVariant === 'default') {
        assert.equal(typeof calls[0].body.instructions, 'string');
      }
      assert.equal(answer.model_status.degraded, false);
      assert.match(answer.reply, /^Use the Developers page/);
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('openai-compatible runtime rejects the removed minimal request variant', async () => {
  const config = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_BASE_URL: 'https://private-model.example.invalid/v1',
    LLM_API_STYLE: 'responses',
    LLM_REQUEST_VARIANT: 'minimal',
    LLM_MODEL: 'gpt-5.5',
    LLM_API_KEY: 'test-key-never-log-or-export'
  });
  const runtime = createDefaultRuntime(config);

  await assert.rejects(
    () => runtime.model.ready(),
    /invalid_model_request_variant/
  );
});

test('openai-compatible runtime does not retry alternate request bodies after protocol rejection', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({
      url,
      authorization: options.headers?.authorization,
      body: JSON.parse(options.body)
    });

    if (url.endsWith('/responses')) {
      return {
        ok: false,
        status: 400,
        async json() {
          return { error: { message: 'unsupported responses protocol' } };
        }
      };
    }

    return {
      ok: true,
      status: 200,
      async json() {
        return {
          output_text: JSON.stringify({
            reply: 'Responses minimal 回答：请检查签名密钥、原始请求体和时间戳。',
            confidence: 0.88,
            needs_handoff: false,
            citation_ids: ['webhook-signature'],
            handoff_reason: ''
          }),
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: 'Chat Completions 回答：请检查签名密钥、原始请求体和时间戳。',
                  confidence: 0.88,
                  needs_handoff: false,
                  citation_ids: ['webhook-signature'],
                  handoff_reason: ''
                })
              }
            }
          ]
        };
      }
    };
  };

  try {
    const remoteConfig = loadConfig({
      WORKSPACE_ROOT: workspaceRoot,
      AGENT_PACKAGE_ROOT: packageRoot,
      AGENT_MODEL_PROVIDER: 'openai-compatible',
      LLM_BASE_URL: 'https://private-model.example.invalid/v1',
      LLM_API_STYLE: 'responses',
      LLM_REQUEST_VARIANT: 'messages',
      LLM_MODEL: 'gpt-5.5',
      LLM_MAX_OUTPUT_TOKENS: '456',
      LLM_API_KEY: 'test-key-never-log-or-export'
    });
    const runtime = createDefaultRuntime(remoteConfig);
    const orchestrator = createOrchestrator(remoteConfig, runtime);
    const answer = await orchestrator.askAssistant({
      request_id: 'req_protocol_retry_test',
      message: 'Webhook 验签失败怎么办？',
      page_context: {
        title: 'Developers / Webhooks',
        product_area: 'Developers',
        visible_text: 'Webhook 401 SIGNATURE_INVALID'
      }
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://private-model.example.invalid/v1/responses');
    assert.equal(calls[0].body.store, false);
    assert.equal(calls[0].body.stream, true);
    assert.equal(calls[0].authorization, 'Bearer test-key-never-log-or-export');
    assert.equal(calls[0].body.model, 'gpt-5.5');
    assert.equal(Array.isArray(calls[0].body.input), true);
    assert.equal(calls[0].body.input.length, 2);
    assert.equal(calls[0].body.input[0].role, 'system');
    assert.equal(calls[0].body.input[1].role, 'user');
    const providerInput = JSON.parse(calls[0].body.input[1].content[0].text);
    assert.equal(providerInput.runtime_assignment_hint.route, 'general_support');
    assert.equal(Array.isArray(providerInput.knowledge_sources.active_sources), true);
    assert.equal(calls[0].body.max_output_tokens, 456);
    assert.doesNotMatch(JSON.stringify(calls[0].body), /test-key-never-log-or-export/);
    assert.match(answer.source, /\+degraded$/);
    assert.match(answer.reply, /暂时无法生成可靠回答/);
    const llmResult = answer.tool_results.find(result => result.tool === 'llm.openaiCompatible');
    const gatewayResult = answer.tool_results.find(result => result.tool === 'model.gateway');
    assert.equal(llmResult.status, 'error');
    assert.equal(llmResult.reason, 'llm_http_400');
    assert.equal(llmResult.api_style, 'responses');
    assert.equal(gatewayResult.fallback, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic-compatible runtime calls local proxy messages endpoint and returns model answer', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({
      url,
      anthropicVersion: options.headers?.['anthropic-version'],
      apiKey: options.headers?.['x-api-key'],
      body: JSON.parse(options.body)
    });
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          type: 'message',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                reply: 'Claude 回答：请检查 Webhook signing secret、原始请求体和时间戳。',
                confidence: 0.88,
                needs_handoff: false,
                citation_ids: ['webhook-signature'],
                handoff_reason: ''
              })
            }
          ]
        };
      }
    };
  };

  try {
    const remoteConfig = loadConfig({
      WORKSPACE_ROOT: workspaceRoot,
      AGENT_PACKAGE_ROOT: packageRoot,
      AGENT_MODEL_PROVIDER: 'anthropic-compatible',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:15721',
      ANTHROPIC_MODEL: 'claude-opus-4-8',
      ANTHROPIC_API_KEY: ''
    });
    const runtime = createDefaultRuntime(remoteConfig);
    const manifest = runtime.describe();
    const orchestrator = createOrchestrator(remoteConfig, runtime);
    const answer = await orchestrator.askAssistant({
      request_id: 'req_anthropic_test',
      message: 'Webhook 验签失败怎么办？',
      page_context: {
        title: 'Developers / Webhooks',
        product_area: 'Developers',
        visible_text: 'Webhook 401 SIGNATURE_INVALID'
      }
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'http://127.0.0.1:15721/v1/messages');
    assert.equal(calls[0].anthropicVersion, '2023-06-01');
    assert.equal(calls[0].apiKey, 'local-proxy');
    assert.equal(calls[0].body.model, 'claude-opus-4-8');
    assert.equal(typeof calls[0].body.system, 'string');
    assert.match(calls[0].body.system, /Answer the current question directly/);
    assert.doesNotMatch(calls[0].body.system, /assistant\.model_battery\.v1/);
    assert.equal(Array.isArray(calls[0].body.messages), true);
    assert.match(calls[0].body.messages[0].content, /Webhook/);
    const anthropicInput = JSON.parse(calls[0].body.messages[0].content);
    assert.equal(anthropicInput.model_battery_contract.schema_version, 'assistant.model_battery.v1');
    assert.equal(anthropicInput.model_battery_contract.role, 'draft_user_facing_answer_only');
    assert.equal(anthropicInput.model_battery_contract.shared_builders.output, 'model.answer.v1');
    assert.equal(anthropicInput.runtime_assignment_hint.schema_version, 'assistant.assignment_hint.v1');
    assert.equal('owner_queue' in anthropicInput.runtime_assignment_hint, false);
    assert.equal('handoff_recommended' in anthropicInput.runtime_assignment_hint, false);
    assert.equal(anthropicInput.context_guarantee.schema_version, 'assistant.llm_context_guarantee.v1');
    assert.equal(anthropicInput.context_guarantee.agent_context_contract, 'agent selects, sanitizes, retrieves, audits, and classifies; model drafts only from supplied context');
    assert.equal(anthropicInput.context_guarantee.context_audit_schema, 'assistant.context_audit.v1');
    assert.equal(anthropicInput.context_guarantee.allowed_context_fields.includes('page_context.safe_metadata'), true);
    assert.equal(anthropicInput.context_guarantee.forbidden_context_fields.includes('raw_webhook_bodies'), true);
    assert.equal(anthropicInput.context_guarantee.model_must_not_change_assignment, true);
    assert.equal(Array.isArray(anthropicInput.knowledge_sources.active_sources), true);
    assert.doesNotMatch(JSON.stringify(calls[0].body), /local-proxy/);
    assert.equal(manifest.contract.model_provider, 'anthropic-compatible');
    assert.equal(manifest.contract.live_external_systems, true);
    assert.equal(manifest.contract.llm_api_style, 'messages');
    assert.equal(manifest.contract.llm_model, 'claude-opus-4-8');
    assert.equal(answer.source, 'runtime:model:anthropic-compatible');
    assert.match(answer.reply, /Claude 回答/);
    const llmResult = answer.tool_results.find(result => result.tool === 'llm.anthropicCompatible');
    const gatewayResult = answer.tool_results.find(result => result.tool === 'model.gateway');
    assert.equal(llmResult.status, 'ok');
    assert.equal(llmResult.fallback, false);
    assert.equal(gatewayResult.fallback, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('anthropic-compatible runtime uses remote model for low-risk no-knowledge questions', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({
      url,
      body: JSON.parse(options.body)
    });
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          type: 'message',
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                reply: '你好，我是 Customer Support Assistant，可以帮你看当前页面下一步。',
                confidence: 0.86,
                needs_handoff: false,
                citation_ids: [],
                handoff_reason: ''
              })
            }
          ]
        };
      }
    };
  };

  try {
    const remoteConfig = loadConfig({
      WORKSPACE_ROOT: workspaceRoot,
      AGENT_PACKAGE_ROOT: packageRoot,
      AGENT_MODEL_PROVIDER: 'anthropic-compatible',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:15721',
      ANTHROPIC_MODEL: 'claude-opus-4-8',
      ANTHROPIC_API_KEY: ''
    });
    const port = createAnthropicCompatibleModelPort({
      config: remoteConfig
    });
    const grounding = {
        message: 'hi',
        user: {},
        pageContext: {},
        detection: {
          intent: 'general_support',
          confidence: 0.72
        },
        response_strategy: {
          answer_mode: 'open_answer',
          action_requested: false,
          effective_intent: 'general_support'
        },
        knowledge: [],
        billing: {
          source: 'local-fixture',
          customer: { verified: false },
          transactions: [],
          invoices: [],
          subscriptions: []
        },
        validation: [],
        handoff: false
      };
    const answer = await port.generateAnswer({
      request_id: 'req_anthropic_safe_general',
      message: 'hi',
      page_context: {
        title: '',
        product_area: '',
        visible_text: ''
      }
    }, {
      grounding
    });

    assert.equal(calls.length, 1);
    const providerInput = JSON.parse(calls[0].body.messages[0].content);
    assert.equal(providerInput.detected_intent, 'general_support');
    assert.equal(providerInput.knowledge.length, 0);
    assert.equal(providerInput.response_policy.safe_general_answer_allowed, true);
    assert.equal(providerInput.runtime_context.timezone, 'UTC');
    assert.equal('beijing_time' in providerInput.runtime_context, false);
    assert.equal(answer.source, 'runtime:model:anthropic-compatible');
    assert.equal(answer.needs_handoff, false);
    assert.equal(answer.citations.length, 0);
    assert.match(answer.reply, /Customer Support Assistant/);
    assert.equal(answer.tool_results.find(result => result.tool === 'llm.anthropicCompatible').fallback, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function firstPublicKnowledgeId(body = {}) {
  for (const item of Array.isArray(body.input) ? body.input : []) {
    for (const content of Array.isArray(item?.content) ? item.content : []) {
      if (typeof content?.text !== 'string') continue;
      try {
        const input = JSON.parse(content.text);
        const document = (input.knowledge || []).find((candidate) => (
          candidate.citation_allowed === true
          && candidate.url
          && candidate.id
        ));
        if (document) return String(document.id);
      } catch {
        // The system instruction is not provider input JSON.
      }
    }
  }
  return '';
}
