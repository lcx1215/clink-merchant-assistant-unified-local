import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrateConversationMemory } from '../src/agent/conversationMemory.mjs';
import { buildProviderInput } from '../src/runtime/modelProviders/common.mjs';

const identityScope = {
  schema_version: 'assistant.identity_scope.v2',
  scoped: true,
  tenant_id: 'tenant-1',
  account_id: 'account-1',
  user_id: 'user-1'
};

test('hydrates every scoped turn without a fixed turn or aggregate text budget', async () => {
  const turns = Array.from({ length: 12 }, (_, index) => ({
    request_id: `request-${index}`,
    received_at: `2026-07-28T12:${String(index).padStart(2, '0')}:00.000Z`,
    question: `Question ${index} ${'q'.repeat(120)}`,
    answer: `Answer ${index} ${'a'.repeat(180)}`,
    intent: 'webhook_signature',
    page_context: { title: 'Webhooks', product_area: 'Developers' },
    knowledge: [{
      mount_id: 'product-documentation',
      canonical_id: `webhook-${index}`,
      document_id: `webhook-${index}`,
      title: `Webhook ${index}`
    }]
  }));
  const query = {
    identity_scope: identityScope,
    conversation: { conversation_id: 'session-1' }
  };
  const runtime = {
    conversations: {
      async get(input) {
        assert.equal(input.conversation_id, 'session-1');
        assert.deepEqual(input.auth_context, identityScope);
        return { turns };
      }
    }
  };

  const hydrated = await hydrateConversationMemory(query, runtime);

  assert.equal(hydrated.conversation_memory.status, 'loaded');
  assert.equal(hydrated.conversation_memory.turns.length, 12);
  assert.equal(hydrated.conversation_memory.turns[0].question.startsWith('Question 0'), true);
  assert.equal(hydrated.conversation_memory.turns.at(-1).question.startsWith('Question 11'), true);
  assert.equal(hydrated.conversation_memory.text.length > 1_000, true);
  assert.deepEqual(hydrated.conversation_memory.turns.at(-1).knowledge_refs, [{
    mount_id: 'product-documentation',
    canonical_id: 'webhook-11',
    document_id: 'webhook-11',
    title: 'Webhook 11'
  }]);
  assert.equal(hydrated.conversation.last_intent, undefined);
  assert.match(hydrated.conversation.last_answer_summary, /^Answer 11/);
  assert.equal(hydrated.conversation_memory.text.includes('主题:webhook_signature'), false);
});

test('does not read persisted conversation without a trusted scope or session id', async () => {
  let reads = 0;
  const runtime = {
    conversations: {
      async get() {
        reads += 1;
        return { turns: [] };
      }
    }
  };

  const unscoped = await hydrateConversationMemory({
    identity_scope: { scoped: false },
    conversation: { conversation_id: 'session-1' }
  }, runtime);
  const missingSession = await hydrateConversationMemory({
    identity_scope: identityScope,
    conversation: {}
  }, runtime);

  assert.equal(reads, 0);
  assert.equal(unscoped.conversation_memory.status, 'skipped');
  assert.equal(missingSession.conversation_memory.status, 'skipped');
});

test('degrades to an empty memory when the conversation store is unavailable', async () => {
  const hydrated = await hydrateConversationMemory({
    identity_scope: identityScope,
    conversation: { session_id: 'session-1' }
  }, {
    conversations: {
      async get() {
        throw new Error('dynamodb unavailable');
      }
    }
  });

  assert.equal(hydrated.conversation_memory.status, 'unavailable');
  assert.deepEqual(hydrated.conversation_memory.turns, []);
  assert.equal(hydrated.conversation_memory.text, '');
});

test('sends full hydrated history and prior knowledge references to the model provider', () => {
  const providerInput = JSON.parse(buildProviderInput({
    config: {
      assistant: { product: 'Customer Support' },
      modelGateway: { structuredOutput: false }
    },
    query: {
      message: '没听懂',
      page_context: {},
      conversation: {},
      conversation_memory: {
        status: 'loaded',
        conversation_id: 'session-1',
        turns: Array.from({ length: 24 }, (_, index) => ({
          request_id: `request-${index}`,
          question: 'q'.repeat(240),
          answer: 'a'.repeat(320),
          knowledge_refs: [{
            mount_id: 'product-documentation',
            canonical_id: `document-${index}`,
            document_id: `document-${index}`,
            title: `Document ${index}`
          }]
        })),
        text: 'h'.repeat(4_000)
      }
    },
    grounding: {
      detection: { intent: 'conversation_clarification', confidence: 0.86 },
      response_strategy: { answer_mode: 'clarification' },
      intent_profile: {
        schema_version: 'assistant.intent_profile.v1',
        domain: 'webhook',
        goal: 'clarify',
        state: 'validation_failure',
        scope: 'session',
        risk: 'routine'
      },
      knowledge: [],
      billing: {}
    }
  }));

  assert.equal(providerInput.persisted_conversation.compact_history.length, 4_000);
  assert.equal('turns' in providerInput.persisted_conversation, false);
  assert.equal(providerInput.persisted_conversation.conversation_id, 'session-1');
  assert.equal(providerInput.persisted_conversation.prior_knowledge_refs.length, 24);
  assert.deepEqual(providerInput.persisted_conversation.prior_knowledge_refs.at(-1), {
    turn_index: 23,
    request_id: 'request-23',
    mount_id: 'product-documentation',
    canonical_id: 'document-23',
    document_id: 'document-23',
    title: 'Document 23'
  });
  assert.deepEqual(providerInput.intent_profile, {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'webhook',
    goal: 'clarify',
    state: 'validation_failure',
    scope: 'session',
    risk: 'routine'
  });
  assert.equal(providerInput.answer_focus.schema_version, 'assistant.answer_focus.v1');
  assert.equal(providerInput.answer_focus.current_question, '没听懂');
  assert.equal(providerInput.answer_focus.latest_turns.length, 20);
  assert.equal(providerInput.answer_focus.latest_turns[0].request_id, 'request-4');
  assert.equal(providerInput.answer_focus.latest_turns.at(-1).request_id, 'request-23');
  assert.equal(providerInput.answer_focus.prior_document_refs.length, 24);
  assert.equal(providerInput.answer_focus.prior_document_refs.at(-1).document_id, 'document-23');
  assert.equal(providerInput.output.length, 'adaptive_to_question');
  assert.equal('max_paragraphs' in providerInput.output, false);
});

test('final answer focus keeps all Skills mounted while prioritizing current branches and evidence', () => {
  const providerInput = JSON.parse(buildProviderInput({
    config: {
      assistant: { product: 'Customer Support' },
      modelGateway: { structuredOutput: true }
    },
    query: {
      message: 'Webhook 回调成功后为什么还要轮询？退款状态又应该怎么确认？',
      page_context: {
        title: 'Developers / Webhooks',
        product_area: 'Developers',
        visible_section: 'Webhook'
      },
      conversation: {
        unresolved_issue: '支付结果还没有进入终态'
      },
      conversation_memory: {
        status: 'loaded',
        conversation_id: 'session-focus',
        turns: [{
          request_id: 'request-before',
          question: 'Webhook 返回 200 是不是支付成功？',
          answer: 'HTTP 接收成功和支付终态是两个状态。',
          intent: 'general_support',
          page_context: { title: 'Webhooks' },
          knowledge_refs: [{
            mount_id: 'product-documentation',
            canonical_id: 'webhook-status',
            document_id: 'webhook-status',
            title: 'Webhook status'
          }]
        }, {
          request_id: 'request-latest',
          question: '那退款呢？',
          answer: '退款同样需要确认最终状态。',
          intent: 'general_support',
          page_context: { title: 'Refunds' },
          knowledge_refs: [{
            mount_id: 'product-documentation',
            canonical_id: 'webhook-status',
            document_id: 'webhook-status',
            title: 'Webhook status'
          }]
        }],
        text: '完整历史'
      }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.9 },
      response_strategy: {
        answer_mode: 'knowledge_explanation',
        knowledge_specificity: 'high'
      },
      intent_profile: {
        schema_version: 'assistant.intent_profile.v1',
        domain: 'payment',
        goal: 'explain',
        state: 'async_completion',
        scope: 'general',
        risk: 'routine'
      },
      skills: [{
        id: 'support-workflows',
        workflow: [{ id: 'understand_integration_request' }],
        branches: [{
          id: 'webhook-api',
          when_any: ['webhook', '回调', '轮询'],
          workflow: [{ id: 'separate_webhook_and_api_evidence' }]
        }, {
          id: 'onboarding-checkout',
          when_any: ['checkout'],
          workflow: [{ id: 'sequence_checkout_dependencies' }]
        }]
      }, {
        id: 'support-guidance',
        workflow: [{ id: 'understand_payment_request' }],
        branches: [{
          id: 'payment-refund-async',
          when_any: ['payment', 'refund', '退款', '轮询'],
          workflow: [{ id: 'separate_async_completion' }]
        }, {
          id: 'risk-3ds',
          when_any: ['risk', '3ds'],
          workflow: [{ id: 'separate_risk_and_3ds_states' }]
        }]
      }],
      knowledge: [{
        id: 'skill-webhook-workflow',
        document_id: 'skill-webhook-workflow',
        mount_id: 'support-workflows',
        canonical_id: 'skill-webhook-workflow',
        title: 'Webhook workflow',
        content: 'Use the webhook workflow to decide which evidence should be checked.',
        source: 'support_workflows'
      }, {
        id: 'webhook-final-state',
        document_id: 'webhook-final-state',
        mount_id: 'product-documentation',
        canonical_id: 'webhook-final-state',
        title: 'Webhook and final state',
        content: 'Webhook delivery and final payment state are separate evidence layers.',
        url: 'https://docs.example.com/webhooks/final-state'
      }],
      billing: {}
    }
  }));

  assert.equal(providerInput.answer_focus.placement, 'final_attention_map_after_full_context');
  assert.equal(providerInput.answer_focus.skill_focus.mount_mode, 'all_skills_active');
  assert.equal(providerInput.answer_focus.skill_focus.skills.length, 2);
  assert.equal(
    providerInput.answer_focus.skill_focus.skills[0].branches
      .find((branch) => branch.id === 'webhook-api').attention,
    'high'
  );
  assert.equal(
    providerInput.answer_focus.skill_focus.skills[0].branches
      .find((branch) => branch.id === 'onboarding-checkout').attention,
    'available'
  );
  assert.equal(
    providerInput.answer_focus.skill_focus.skills[1].branches
      .find((branch) => branch.id === 'payment-refund-async').attention,
    'high'
  );
  assert.equal(providerInput.answer_focus.top_knowledge.length, 2);
  assert.equal(providerInput.answer_focus.top_knowledge[0].id, 'webhook-final-state');
  assert.equal(providerInput.answer_focus.top_knowledge[0].attention, 'primary_fact');
  assert.equal(providerInput.answer_focus.top_knowledge[1].id, 'skill-webhook-workflow');
  assert.equal(providerInput.answer_focus.top_knowledge[1].attention, 'supporting_workflow');
  assert.match(providerInput.answer_focus.top_knowledge[0].content, /final payment state/);
  assert.equal(providerInput.answer_focus.prior_document_refs.length, 1);
  assert.equal(providerInput.answer_focus.response_depth.mode, 'detailed');

  const fields = Object.keys(providerInput);
  assert.equal(
    fields.indexOf('answer_focus') > fields.indexOf('full_knowledge_context'),
    true
  );
  assert.equal(fields.at(-2), 'answer_focus');
  assert.equal(fields.at(-1), 'output');
});

test('answer focus keeps simple greetings brief without blocking general model answering', () => {
  const providerInput = JSON.parse(buildProviderInput({
    config: {
      assistant: { product: 'Customer Support' },
      modelGateway: { structuredOutput: false }
    },
    query: {
      message: '早',
      page_context: {},
      conversation: {},
      conversation_memory: {
        status: 'loaded',
        conversation_id: 'session-greeting',
        turns: [],
        text: ''
      }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.9 },
      response_strategy: { answer_mode: 'open_answer' },
      intent_profile: {
        schema_version: 'assistant.intent_profile.v1',
        domain: 'general',
        goal: 'answer',
        state: 'open',
        scope: 'general',
        risk: 'routine'
      },
      knowledge: [],
      skills: [],
      billing: {}
    }
  }));

  assert.equal(providerInput.response_policy.safe_general_answer_allowed, true);
  assert.equal(providerInput.answer_focus.response_depth.mode, 'brief');
});

test('answer focus treats multi-status concept questions as detailed answers', () => {
  const providerInput = JSON.parse(buildProviderInput({
    config: {
      assistant: { product: 'Customer Support' },
      modelGateway: { structuredOutput: true }
    },
    query: {
      message: '订阅里的 Incomplete、Trialing、Active、Past Due 和 Canceled 分别是什么意思？',
      page_context: {},
      conversation: {},
      conversation_memory: {
        status: 'loaded',
        conversation_id: 'session-subscription-status',
        turns: [],
        text: ''
      }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.9 },
      response_strategy: { answer_mode: 'knowledge_explanation' },
      intent_profile: {
        schema_version: 'assistant.intent_profile.v1',
        domain: 'subscription',
        goal: 'explain',
        state: 'open',
        scope: 'general',
        risk: 'routine'
      },
      knowledge: [],
      skills: [],
      billing: {}
    }
  }));

  assert.equal(providerInput.answer_focus.response_depth.mode, 'detailed');
  assert.match(providerInput.answer_focus.response_depth.directive, /complete answer/);
});
