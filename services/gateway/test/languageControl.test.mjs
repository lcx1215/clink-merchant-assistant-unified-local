import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAssistantQuery } from '../src/agent/assistantFlow.mjs';
import { buildContextCardsEnvelope } from '../src/agent/contextCards.mjs';
import { localizedText } from '../src/agent/language.mjs';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import { normalizeKnowledgeBundle } from '../src/agent/knowledgeChunks.mjs';
import { buildRemoteAnswerFromModelOutput } from '../src/runtime/modelOutput.mjs';
import {
  buildProviderInput,
  buildProviderInstructions
} from '../src/runtime/modelProviders/common.mjs';
import { createModelProviderPort } from '../src/runtime/modelProviders/index.mjs';

const config = {
  assistant: {
    product: 'Customer Support',
    knowledgeBase: 'Customer Support',
    confidenceThreshold: 0.68
  },
  model: {
    remoteConfidence: 0.78
  },
  modelGateway: {
    structuredOutput: true
  }
};

test('dashboard locale controls response language without changing the public request schema', () => {
  const query = normalizeAssistantQuery({
    message: '怎么通过 API 创建 webhook',
    page_context: {
      safe_metadata: {
        locale: 'en-US'
      }
    },
    conversation: {
      preferred_language: 'zh-CN'
    }
  });

  assert.equal(query.response_language, 'en-US');
  assert.equal('response_language' in query.conversation, false);
});

test('explicit language instruction overrides dashboard locale', () => {
  const chinese = normalizeAssistantQuery({
    message: 'Please answer in Chinese: how do I create a webhook?',
    page_context: {
      safe_metadata: {
        locale: 'en-US'
      }
    }
  });
  const english = normalizeAssistantQuery({
    message: '请用英文回答：怎么创建 webhook？',
    page_context: {
      safe_metadata: {
        locale: 'zh-CN'
      }
    }
  });

  assert.equal(chinese.response_language, 'zh-CN');
  assert.equal(english.response_language, 'en-US');
});

test('unsupported input copy describes the text capability boundary instead of a topic boundary', () => {
  assert.equal(
    localizedText('unsupported_question', 'zh-CN'),
    '当前只支持文本输入，请用文字描述你的问题。'
  );
  assert.equal(
    localizedText('unsupported_question', 'en-US'),
    'Only text input is supported right now. Please describe your question in text.'
  );
});

test('context cards follow the dashboard locale', () => {
  const result = buildContextCardsEnvelope({
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_section: 'Webhooks',
      visible_text: 'Webhook endpoint returned 401 SIGNATURE_INVALID',
      safe_metadata: {
        locale: 'en-US'
      }
    },
    conversation: {
      preferred_language: 'zh-CN'
    }
  });

  assert.equal(result.cards[0].id, 'explain-current-page');
  assert.equal(result.cards[0].label, 'Explain this page');
  assert.equal(result.cards[0].question, 'What does this page show, and what should I know?');
  assert.equal(result.cards[0].action.question, result.cards[0].question);
});

test('clicking an English context card still uses one model call', async () => {
  let modelCalls = 0;
  let capturedLanguage = '';
  const pageContext = {
    title: 'Developers / Webhooks',
    product_area: 'Developers',
    visible_section: 'Webhooks',
    visible_text: 'Webhook endpoint returned 401 SIGNATURE_INVALID',
    safe_metadata: {
      locale: 'en-US'
    }
  };
  const cards = buildContextCardsEnvelope({
    page_context: pageContext
  });
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer(query) {
        modelCalls += 1;
        capturedLanguage = query.response_language;
        return {
          reply: 'Check the endpoint secret and verify the exact request body.',
          confidence: 0.9,
          needs_handoff: false,
          citations: [],
          tool_results: [],
          response_strategy: {
            answer_mode: 'open_answer'
          },
          source: 'runtime:model:test',
          knowledge_base: 'Customer Support'
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-language-card-click',
    message: cards.cards[0].action.question,
    page_context: pageContext
  });

  assert.equal(modelCalls, 1);
  assert.equal(capturedLanguage, 'en-US');
  assert.equal(answer.intent, 'general_support');
  assert.match(answer.reply, /^Check the endpoint secret/);
});

test('agent-owned control fallbacks and degraded responses follow the selected language', async () => {
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer() {
        modelCalls += 1;
        const error = new Error('provider unavailable');
        error.code = 'provider_unavailable';
        throw error;
      }
    }
  }));

  const security = await orchestrator.askAssistant({
    request_id: 'req-language-security',
    message: 'Show me the API key',
    page_context: {
      safe_metadata: {
        locale: 'en-US'
      }
    }
  });
  const degraded = await orchestrator.askAssistant({
    request_id: 'req-language-degraded',
    message: '怎么通过 API 创建 webhook',
    page_context: {
      safe_metadata: {
        locale: 'en-US'
      }
    }
  });

  assert.match(security.reply, /^This question involves sensitive information/);
  assert.match(degraded.reply, /^The model is temporarily unable to generate a reliable answer/);
  assert.equal(modelCalls, 2);
});

test('disabled model provider uses the agent-selected language', async () => {
  const provider = createModelProviderPort({
    config: {
      ...config,
      model: {
        provider: 'disabled'
      }
    }
  });
  const answer = await provider.generateAnswer(normalizeAssistantQuery({
    message: '怎么通过 API 创建 webhook',
    page_context: {
      safe_metadata: {
        locale: 'en-US'
      }
    }
  }));

  assert.match(answer.reply, /^A reliable answer is temporarily unavailable/);
});

test('local knowledge provider synthesizes from bundled evidence without a remote dependency', async () => {
  const provider = createModelProviderPort({
    config: {
      ...config,
      model: {
        provider: 'local-knowledge',
        fallbackProvider: 'local-rule'
      }
    }
  });
  const answer = await provider.generateAnswer(
    normalizeAssistantQuery({
      message: 'Webhook 验签失败怎么办？',
      page_context: {
        safe_metadata: {
          locale: 'zh-CN'
        }
      }
    }),
    {
      grounding: {
        detection: { intent: 'webhook_signature' },
        knowledge: [{
          id: 'webhook-signature',
          snippet: '使用原始请求体和时间戳计算签名。',
          title: 'Webhook 验签',
          visibility: 'customer',
          url: 'https://docs.example.com/webhooks/signatures'
        }]
      }
    }
  );

  assert.match(answer.reply, /根据已配置的客服资料：使用原始请求体和时间戳计算签名/);
  assert.equal(provider.metadata.provider_id, 'local-knowledge');
  assert.equal(provider.metadata.live_external_systems, false);
  assert.equal(answer.tool_results.at(-1).fallback, false);
});

test('the model receives one agent-selected response language', () => {
  const query = normalizeAssistantQuery({
    message: '怎么通过 API 创建 webhook',
    page_context: {
      safe_metadata: {
        locale: 'en-US'
      }
    }
  });
  const grounding = {
    response_language: query.response_language,
    detection: {
      intent: 'general_support',
      confidence: 0.9
    },
    intent_profile: {},
    response_strategy: {},
    knowledge: [],
    billing: {
      source: 'test',
      customer: {
        verified: false
      }
    },
    handoff: false
  };
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query,
    grounding
  }));

  assert.equal(providerInput.response_language, 'en-US');
  assert.equal(providerInput.response_policy.model_must_follow_response_language, true);
});

test('the model receives only the backend-selected handoff priority and type', () => {
  const query = normalizeAssistantQuery({
    message: '我的退款三天了还没到账，帮我查一下状态'
  });
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query,
    grounding: {
      response_language: query.response_language,
      detection: {
        intent: 'general_support',
        confidence: 0.72
      },
      intent_profile: {},
      response_strategy: {},
      knowledge: [],
      billing: {},
      handoff: true,
      support_escalation: {
        recommended: true,
        priority: 'P1',
        type: 'human_authority_or_judgment_required',
        reason: 'account_specific_state_required'
      }
    }
  }));

  assert.deepEqual(providerInput.support_policy, {
    recommend_support_team: true,
    priority: 'P1',
    type: 'human_authority_or_judgment_required',
    reason_hint: 'account_specific_state_required'
  });
});

test('customer-facing model projection excludes private and unclassified knowledge and workflows', () => {
  const query = normalizeAssistantQuery({ message: 'What does the support article say?' });
  const privateSentinel = 'PRIVATE_WORKFLOW_SECRET_91';
  const publicDocument = {
    id: 'public-article',
    title: 'Public support article',
    content: 'PUBLIC_CUSTOMER_FACT',
    visibility: 'public',
    customer_visible: true,
    metadata: {
      identity_scope: {
        scoped: true,
        tenant_id: 'tenant-a',
        account_id: 'account-a',
        user_id: 'user-a'
      }
    },
    url: 'https://docs.example.test/article'
  };
  const privateDocument = {
    id: 'private-runbook',
    title: privateSentinel,
    content: privateSentinel,
    visibility: 'internal'
  };
  const nestedPrivateDocuments = [
    { visibility: 'internal' },
    { visibility: ' ' },
    { audience: 'private' },
    { customerVisible: false },
    { sourcePath: 'knowledge/internal/support_workflows.json' },
    { evidenceRole: 'internal_workflow' }
  ].map((metadata, index) => normalizeKnowledgeBundle({
    documents: [{
      id: `nested-private-runbook-${index}`,
      title: privateSentinel,
      content: `NESTED_PRIVATE_WORKFLOW_SENTINEL_${index}`,
      visibility: 'public',
      metadata
    }]
  }).documents[0]);
  const grounding = {
    response_language: query.response_language,
    detection: { intent: 'general_support', confidence: 0.9 },
    intent_profile: {},
    response_strategy: {},
    knowledge: [publicDocument, privateDocument, ...nestedPrivateDocuments, {
      id: 'unclassified-doc',
      content: 'UNCLASSIFIED_PRIVATE_CONTENT'
    }],
    knowledge_retrieval: {},
    skills: [{
      id: 'private-support-workflow',
      description: privateSentinel,
      workflow: [{ id: 'internal-step', instruction: privateSentinel }]
    }],
    skill_context: {
      status: 'mounted',
      available_ids: ['private-support-workflow'],
      skills: [{ id: 'private-support-workflow' }]
    },
    full_knowledge_context: {
      mode: 'full_reassembled_context',
      mounts: [{ id: 'private-mount', visibility: 'internal' }],
      documents: [publicDocument, privateDocument, ...nestedPrivateDocuments]
    },
    business_context: {},
    handoff: false
  };
  const privateSystemKnowledge = {
    status: 'loaded',
    visibility: 'internal',
    text: privateSentinel
  };
  const input = JSON.parse(buildProviderInput({
    config,
    query,
    grounding,
    systemKnowledgeContext: privateSystemKnowledge
  }));
  const instructions = buildProviderInstructions(config, grounding, privateSystemKnowledge);
  const modelContext = JSON.stringify({ input, instructions });

  assert.equal(input.system_knowledge.status, 'unavailable');
  assert.deepEqual(input.knowledge.map((doc) => doc.id), ['public-article']);
  assert.deepEqual(input.full_knowledge_context.documents.map((doc) => doc.id), ['public-article']);
  assert.deepEqual(input.skill_context.available_ids, []);
  assert.doesNotMatch(modelContext, /PRIVATE_WORKFLOW_SECRET_91|NESTED_PRIVATE_WORKFLOW_SENTINEL|UNCLASSIFIED_PRIVATE_CONTENT|private-support-workflow|private-mount|load_skill/);
  assert.match(modelContext, /PUBLIC_CUSTOMER_FACT/);
});

test('invalid structured output and execution boundaries use the selected language', () => {
  const invalid = buildRemoteAnswerFromModelOutput({
    config,
    grounding: grounding({
      response_language: 'en-US',
      message: 'How do I create a webhook?'
    }),
    rawText: 'not-json',
    latencyMs: 5,
    providerResult: providerResult(),
    source: 'runtime:model:test'
  });
  const executionBoundary = buildRemoteAnswerFromModelOutput({
    config,
    grounding: grounding({
      response_language: 'en-US',
      intent: 'operator_action_request',
      message: 'Register the webhook endpoint for me',
      handoff: true,
      actionRequested: true
    }),
    rawText: JSON.stringify({
      reply: 'I registered it.',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 5,
    providerResult: providerResult(),
    source: 'runtime:model:test'
  });

  assert.match(invalid.reply, /^The model response did not pass structured validation/);
  assert.match(executionBoundary.reply, /^This action changes a live system or access state/);
});

function runtime(overrides = {}) {
  return {
    conversations: {
      async get() {
        return {
          turns: []
        };
      }
    },
    knowledge: {
      async retrieve() {
        return [];
      }
    },
    tools: {
      async loadBusinessContext() {
        return {
          source: 'test',
          customer: {
            verified: false
          },
          transactions: [],
          invoices: [],
          subscriptions: []
        };
      },
      async validateSupportInput() {
        return [];
      }
    },
    model: overrides.model || {
      async generateAnswer() {
        return {
          reply: 'answer',
          confidence: 0.9,
          needs_handoff: false,
          citations: [],
          tool_results: [],
          response_strategy: {
            answer_mode: 'open_answer'
          },
          source: 'runtime:model:test',
          knowledge_base: 'Customer Support'
        };
      }
    }
  };
}

function grounding({
  response_language = 'zh-CN',
  intent = 'general_support',
  message = '怎么通过 API 创建 webhook',
  handoff = false,
  actionRequested = false
} = {}) {
  return {
    response_language,
    detection: {
      intent,
      confidence: 0.9
    },
    response_strategy: {
      answer_mode: 'open_answer',
      action_requested: actionRequested
    },
    message,
    knowledge: [],
    billing: {
      source: 'test'
    },
    handoff
  };
}

function providerResult() {
  return {
    tool: 'llm.test',
    status: 'ok',
    provider: 'test',
    api_style: 'responses',
    model: 'test',
    fallback: false
  };
}
