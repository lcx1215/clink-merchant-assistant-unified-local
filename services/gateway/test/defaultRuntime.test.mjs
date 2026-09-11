import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import { createDefaultRuntime } from '../src/runtime/defaultRuntime.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const config = loadConfig({
  WORKSPACE_ROOT: packageRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_MODEL_PROVIDER: 'openai-compatible',
  LLM_API_KEY: '',
  ASSISTANT_KNOWLEDGE_ENABLED: 'false',
  ASSISTANT_KNOWLEDGE_MODE: 'disabled'
});

test('default runtime exposes separate grounding, model, persistence, and card ports', () => {
  const runtime = createDefaultRuntime(config);

  assert.equal(typeof runtime.grounding.assemble, 'function');
  assert.equal(typeof runtime.systemKnowledge.ready, 'function');
  assert.equal(typeof runtime.systemKnowledge.current, 'function');
  assert.equal(typeof runtime.knowledge.warmup, 'function');
  assert.equal(typeof runtime.knowledge.retrieve, 'function');
  assert.equal(typeof runtime.model.generateAnswer, 'function');
  assert.equal(typeof runtime.conversations.get, 'function');
  assert.equal(typeof runtime.interactions.reserve, 'function');
  assert.equal(typeof runtime.interactions.record, 'function');
  assert.equal(typeof runtime.contextCards.select, 'function');
});

test('default runtime warmup keeps knowledge mounts disabled in the local profile', async () => {
  const runtime = createDefaultRuntime(config);
  const result = await runtime.knowledge.warmup();

  assert.equal(result.ok, true);
  assert.equal(result.source_count, 0);
  assert.equal(result.mounted_skill_count, 0);
  assert.equal(result.indexed_document_count, 0);
  assert.equal(result.system_knowledge_status, 'disabled');
  assert.equal(result.system_knowledge_bytes, 0);
  assert.equal(result.system_knowledge_sha256, '');
  assert.equal(result.full_knowledge_document_count, 0);
  assert.equal(runtime.systemKnowledge.current().status, 'disabled');

  const retrieved = await runtime.knowledge.retrieve({
    message: 'Create Checkout Session'
  });
  assert.equal(Object.hasOwn(retrieved, 'system_knowledge_context'), false);
});

test('default model port returns one generic degraded answer without business templates', async () => {
  const runtime = createDefaultRuntime(config);
  const answer = await runtime.model.generateAnswer({
    request_id: 'default-runtime-degraded',
    message: 'Webhook 验签失败怎么办？',
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers'
    }
  }, {
    grounding: {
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
        source: 'account-data-not-connected',
        customer: { verified: false }
      }
    }
  });

  assert.equal(answer.intent, 'general_support');
  assert.match(answer.source, /\+degraded$/);
  assert.match(answer.reply, /暂时无法生成可靠回答/);
  assert.equal(answer.tool_results.filter(item => item.tool === 'llm.openaiCompatible').length, 1);
  assert.doesNotMatch(answer.reply, /先按三步排查|refundMerchantOrderId|Incoming 表示/);
});

test('default context cards preserve concrete questions under general support control intent', async () => {
  const runtime = createDefaultRuntime(config);
  const result = await runtime.contextCards.select({
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_section: 'Webhooks',
      visible_text: 'Webhook endpoint returned 401 SIGNATURE_INVALID'
    }
  });

  assert.equal(result.cards[0].id, 'webhook-signature');
  assert.equal(result.cards[0].intent, 'general_support');
  assert.equal(result.cards[0].question, 'Webhook 验签失败怎么办？');
  assert.equal(result.cards[0].action.question, result.cards[0].question);
});
