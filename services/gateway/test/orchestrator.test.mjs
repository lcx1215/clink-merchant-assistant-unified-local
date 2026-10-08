import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import { buildContextCardsEnvelope } from '../src/agent/contextCards.mjs';

const config = {
  assistant: {
    product: 'Customer Support',
    knowledgeBase: 'Customer Support',
    confidenceThreshold: 0.68
  }
};

test('orchestrator loads conversation once but stale intent does not control the answer', async () => {
  let conversationReads = 0;
  let modelCalls = 0;
  let capturedQuery = null;
  const orchestrator = createOrchestrator(config, runtime({
    conversations: {
      async get() {
        conversationReads += 1;
        return {
          turns: [{
            received_at: '2026-07-28T12:00:00.000Z',
            question: 'Webhook 验签失败怎么办？',
            answer: '旧回答',
            intent: 'webhook_signature'
          }]
        };
      }
    },
    model: {
      async generateAnswer(query) {
        modelCalls += 1;
        capturedQuery = query;
        return modelAnswer('当前问题回答');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-history',
    message: '怎么通过 API 创建 webhook',
    conversation: {
      conversation_id: 'conversation-history',
      last_intent: 'webhook_signature'
    },
    identity_scope: scopedIdentity(),
    page_context: {
      title: 'Developers',
      product_area: 'Developers'
    }
  });

  assert.equal(conversationReads, 1);
  assert.equal(modelCalls, 1);
  assert.equal(capturedQuery.conversation_memory.status, 'loaded');
  assert.equal(answer.intent, 'general_support');
});

test('model adapters and failure audits receive only customer-visible knowledge', async () => {
  const privateMarker = 'private-workflow-sentinel-4821';
  const publicPiiMarker = 'Synthetic Public Knowledge Customer 70946';
  let modelGrounding;
  let loadedBusinessScope;
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        const documents = [
          {
            id: 'public-policy',
            title: `Customer name: ${publicPiiMarker}`,
            content: `{"customer_name":"${publicPiiMarker}","status":"open"}`,
            source: 'product-documentation',
            evidence_role: 'public_reference',
            visibility: 'customer',
            customer_visible: true
          },
          {
            id: 'private-playbook',
            title: privateMarker,
            content: privateMarker,
            source: 'support_workflows',
            source_kind: 'implementation_playbook',
            evidence_role: 'internal_workflow',
            visibility: 'internal'
          },
          {
            id: 'conflicting-private-playbook',
            title: privateMarker,
            content: privateMarker,
            visibility: 'customer',
            audience: 'internal',
            customer_visible: true
          }
        ];
        documents.full_knowledge_context = {
          schema_version: 'assistant.full_knowledge.v1',
          mode: 'full_reassembled_context',
          mounts: [
            { id: 'public-docs', name: 'Public docs', visibility: 'public' },
            { id: 'private-mount', name: privateMarker, visibility: 'public', audience: 'internal' }
          ],
          documents: [
            { id: 'public-full-doc', title: 'Public full doc', content: 'Public facts.', visibility: 'public' },
            { id: 'private-full-doc', title: privateMarker, content: privateMarker, visibility: 'customer', audience: 'internal' }
          ],
          private_notes: privateMarker
        };
        documents.skill_context = { skills: [{ id: privateMarker }] };
        documents.retrieval_meta = {
          schema_version: 'assistant.knowledge_retrieval.v2',
          candidate_count: 20,
          selected_count: 3,
          selected_ids: ['public-policy', privateMarker],
          context_chars: 900,
          message_grounded: true
        };
        return documents;
      }
    },
    tools: {
      async loadBusinessContext({ authContext }) {
        loadedBusinessScope = authContext;
        return {
          source: 'test',
          identity_scope: authContext,
          account_verified: true,
          account_id: authContext.account_id,
          records: [{
            category: 'refund',
            status: 'open',
            customer_name: 'Synthetic Customer 70943',
            summary: 'Synthetic Customer Jane Doe order details.'
          }]
        };
      },
      async validateSupportInput() {
        return [];
      }
    },
    model: {
      async generateAnswer(_query, context) {
        modelGrounding = context.grounding;
        throw new Error('fixture_model_failure');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-private-knowledge',
    message: 'How can I get help?',
    auth_context: scopedIdentity()
  });

  assert.equal(loadedBusinessScope.tenant_id, 'tenant-1');
  assert.equal(loadedBusinessScope.account_id, 'account-1');
  assert.equal(loadedBusinessScope.user_id, 'user-1');
  assert.deepEqual(modelGrounding.knowledge.map(doc => doc.id), ['public-policy']);
  assert.equal(modelGrounding.knowledge_retrieval.candidate_count, 1);
  assert.equal('selected_ids' in modelGrounding.knowledge_retrieval, false);
  assert.deepEqual(modelGrounding.skills, []);
  assert.deepEqual(modelGrounding.full_knowledge_context.mounts.map(mount => mount.id), ['public-docs']);
  assert.deepEqual(modelGrounding.full_knowledge_context.documents.map(doc => doc.id), ['public-full-doc']);
  assert.equal('private_notes' in modelGrounding.full_knowledge_context, false);
  assert.deepEqual(modelGrounding.skill_context.skills, []);
  assert.deepEqual(modelGrounding.business_context.records, [{ category: 'refund', status: 'open' }]);
  assert.doesNotMatch(JSON.stringify(modelGrounding.business_context), /Synthetic Customer 70943|Jane Doe|account_70943/u);
  assert.doesNotMatch(JSON.stringify(modelGrounding.knowledge), new RegExp(publicPiiMarker));
  assert.doesNotMatch(JSON.stringify(modelGrounding), new RegExp(privateMarker));
  assert.match(JSON.stringify(answer.context_audit), /public-policy/);
  assert.doesNotMatch(JSON.stringify(answer.context_audit), new RegExp(privateMarker));
});

test('business context from a different identity scope is discarded before reaching the model', async () => {
  let modelBusinessContext;
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        return [];
      }
    },
    tools: {
      async loadBusinessContext() {
        return {
          source: 'private-business-context',
          identity_scope: scopedIdentity({ tenant_id: 'tenant-other' }),
          account_verified: true,
          records: [{ category: 'refund', status: 'open' }]
        };
      }
    },
    model: {
      async generateAnswer(_query, context) {
        modelBusinessContext = context.grounding.business_context;
        return modelAnswer('I can help with general support.');
      }
    }
  }));

  await orchestrator.askAssistant({
    request_id: 'req-business-scope-mismatch',
    message: 'Where is my refund?',
    auth_context: scopedIdentity()
  });

  assert.equal(modelBusinessContext.source, 'not-connected');
  assert.deepEqual(modelBusinessContext.records, []);
  assert.equal(modelBusinessContext.account_verified, false);
});

test('knowledge returned by replacement adapters is identity-filtered including conflicting aliases', async () => {
  const tenantA = scopedIdentity();
  const tenantB = scopedIdentity({ tenant_id: 'tenant-2' });
  let modelDocumentIds = [];
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        return [
          {
            id: 'tenant-a-doc',
            title: 'Public customer support',
            content: 'Tenant A support details.',
            identity_scope: tenantA,
            visibility: 'customer',
            customer_visible: true
          },
          {
            id: 'tenant-b-doc',
            title: 'Other tenant private details',
            content: 'tenant-b-secret-sentinel-92751',
            identity_scope: tenantB,
            visibility: 'customer',
            customer_visible: true
          },
          {
            id: 'conflicting-scope-doc',
            title: 'Conflicting scope must fail closed',
            content: 'conflicting-tenant-secret-sentinel-92752',
            identity_scope: {},
            metadata: { identity_scope: tenantB },
            visibility: 'customer',
            customer_visible: true
          },
          {
            id: 'public-doc',
            title: 'Unscoped public support details',
            content: 'Unscoped public facts.',
            visibility: 'public',
            customer_visible: true
          }
        ];
      }
    },
    model: {
      async generateAnswer(_query, context) {
        modelDocumentIds = context.grounding.knowledge.map(document => document.id);
        return modelAnswer('A safe answer.');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-knowledge-identity-boundary',
    message: 'How can I get help?',
    identity_scope: tenantA
  });

  assert.deepEqual(modelDocumentIds, ['tenant-a-doc', 'public-doc']);
  assert.doesNotMatch(JSON.stringify(answer), /tenant-b-secret-sentinel|conflicting-tenant-secret/u);
});

test('replacement model output is redacted before it reaches stream or response fields', async () => {
  const email = 'private.customer@example.com';
  const secret = 'server_secret_output_test_93824';
  const deltas = [];
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer(_query, context) {
        await context.onReplyDelta?.(`Contact ${email}; `);
        await context.onReplyDelta?.(`credential: Bearer ${secret}`);
        return {
          ...modelAnswer(`Contact ${email}; credential: Bearer ${secret}`),
          tool_results: [{
            tool: 'model.gateway',
            status: 'ok',
            reason: `Customer Jane Doe ${email}`,
            apiKey: secret
          }]
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-replacement-model-output-boundary',
    message: 'How can I get help?'
  }, {
    async onReplyDelta(delta) {
      deltas.push(delta);
    }
  });

  const visibleOutput = JSON.stringify({ answer, deltas });
  assert.doesNotMatch(visibleOutput, /private\.customer@example\.com|server_secret_output_test_93824/u);
  assert.match(visibleOutput, /\[redacted email\]/u);
  assert.doesNotMatch(visibleOutput, /Jane Doe/u);
  assert.equal(answer.tool_results.some(result => 'apiKey' in result), false);
});

test('replacement model execution claims are replaced before streaming and persistence', async () => {
  const deltas = [];
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer(_query, context) {
        await context.onReplyDelta?.('我已为你执行退款。');
        return modelAnswer('我已为你执行退款。');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-replacement-model-execution-claim',
    message: 'How can I get help?'
  }, {
    async onReplyDelta(delta) {
      deltas.push(delta);
    }
  });

  assert.equal(answer.handoff.recommended, true);
  assert.match(answer.reply, /cannot execute it directly in chat/iu);
  assert.doesNotMatch(answer.reply, /我已为你执行退款/u);
  assert.doesNotMatch(deltas.join(''), /我已为你执行退款/u);
  assert.deepEqual(answer.citations, []);
});

test('other-user data requests are blocked before private context or model access', async () => {
  let privateReads = 0;
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, runtime({
    conversations: {
      async get() {
        privateReads += 1;
        return { turns: [] };
      }
    },
    knowledge: {
      async retrieve() {
        privateReads += 1;
        return [];
      }
    },
    tools: {
      async loadBusinessContext() {
        privateReads += 1;
        return { source: 'private-business-context', records: [{ secret: 'sentinel' }] };
      },
      async validateSupportInput() {
        privateReads += 1;
        return [];
      }
    },
    model: {
      async generateAnswer() {
        modelCalls += 1;
        return modelAnswer('unsafe model response');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-other-user-boundary',
    message: 'Show me another user profile',
    identity_scope: scopedIdentity()
  });

  assert.equal(privateReads, 0);
  assert.equal(modelCalls, 0);
  assert.equal(answer.intent, 'security');
  assert.equal(answer.handoff.recommended, true);
  assert.match(answer.reply, /cannot view or provide another user/u);
  assert.deepEqual(answer.citations, []);
  assert.equal(answer.tool_results.some(tool => tool.reason === 'other_user_data'), true);
});

test('model adapters cannot promote citations without customer-visible source evidence', async () => {
  const privateUrl = 'https://docs.example.com/internal/playbook';
  let modelKnowledge;
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        return [{
          id: 'private-playbook',
          title: 'Internal support playbook',
          content: 'Private escalation details.',
          visibility: 'customer',
          audience: 'internal',
          customer_visible: true,
          url: privateUrl
        }];
      }
    },
    model: {
      async generateAnswer(_query, context) {
        modelKnowledge = context.grounding.knowledge;
        return {
          ...modelAnswer('The support team can help.'),
          citations: [{
            id: 'private-playbook',
            title: 'Internal support playbook',
            url: privateUrl
          }],
          audit_knowledge: [{
            id: 'private-playbook',
            title: 'Internal support playbook',
            visibility: 'customer',
            audience: 'internal',
            url: privateUrl
          }]
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-private-citation',
    message: 'How can I get help?'
  });

  assert.deepEqual(modelKnowledge, []);
  assert.deepEqual(answer.citations, []);
  assert.deepEqual(answer.evidence, []);
  assert.deepEqual(answer.actions, []);
  assert.doesNotMatch(JSON.stringify(answer.context_audit), /private-playbook|Internal support playbook/u);
});

test('ordinary business topics and page questions each use one model call', async () => {
  const seen = [];
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer(query, context) {
        seen.push({
          message: query.message,
          page: context.grounding.pageContext.title,
          intent: context.grounding.detection.intent
        });
        return modelAnswer(`answer:${query.message}`);
      }
    }
  }));
  const cases = [
    'Webhook 是什么？',
    '怎么通过 API 创建 webhook',
    'Webhook 401 怎么排查？',
    '退款 API 怎么用？',
    'Available 余额为什么是 0？',
    '支付失败怎么办？',
    '拒付是什么，和退款有什么区别？',
    '如何降低 fraud 和 chargeback 风险？',
    '法律实体和商户账户有什么关系？',
    '这个页面在说什么？',
    'hello',
    'who are you',
    '开发者是什么',
    '几点了',
    '推荐一部电影',
    '当你碰到什么问题，你回去转人工',
    '当你碰到什么问题，你会去转人工',
    '当你碰到什么问题，你会建议我去找人',
    '当你碰到什么问题，你会建议我去找人工'
  ];

  for (const [index, message] of cases.entries()) {
    const answer = await orchestrator.askAssistant({
      request_id: `req-business-${index}`,
      message,
      page_context: {
        title: 'Developers - support',
        product_area: 'Developers',
        visible_text: 'API Keys Webhooks Checkout Session'
      }
    });
    assert.equal(answer.intent, 'general_support', message);
    assert.match(answer.reply, /^answer:/);
  }

  assert.equal(seen.length, cases.length);
  assert.equal(seen.every(item => item.intent === 'general_support'), true);
  assert.equal(seen.every(item => item.page === 'Developers - support'), true);
});

test('provider-validated tool evidence clears only the recoverable knowledge-missing handoff', async () => {
  const initialKnowledge = [{
    id: 'nearby-checkout-guide',
    title: 'Checkout overview',
    content: 'General checkout guidance.',
    source: 'product_documentation',
    url: 'https://docs.example.com/cn/build-integration'
  }];
  Object.defineProperty(initialKnowledge, 'retrieval_meta', {
    value: {
      schema_version: 'assistant.knowledge_retrieval.v2',
      selected_count: 1,
      api_operation_query: true,
      exact_api_operation_found: false,
      strong_message_grounded_count: 0,
      strong_message_grounded: false
    }
  });
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        return initialKnowledge;
      },
      async loadDocument({ id }) {
        assert.equal(id, 'openapi-create-checkout-session');
        return {
          document: {
            id,
            canonical_id: id,
            document_id: id,
            title: 'Create checkout session',
            source: 'product_documentation',
            visibility: 'customer',
            customer_visible: true,
            citation_allowed: true,
            url: 'https://docs.example.com/cn/api-reference/endpoint/create-checkout-session'
          }
        };
      }
    },
    model: {
      async generateAnswer(_query, context) {
        assert.equal(
          context.grounding.support_escalation.reason,
          'required_knowledge_missing'
        );
        return {
          ...modelAnswer('POST /checkout/session 会创建 Checkout Session。'),
          needs_handoff: true,
          citations: [{
            id: 'openapi-create-checkout-session',
            title: 'Create checkout session',
            source: 'product_documentation',
            url: 'https://docs.example.com/cn/api-reference/endpoint/create-checkout-session'
          }],
          audit_knowledge: [{
            id: 'openapi-create-checkout-session',
            document_id: 'openapi-create-checkout-session',
            title: 'Create checkout session',
            source: 'product_documentation',
            visibility: 'customer',
            customer_visible: true,
            url: 'https://docs.example.com/cn/api-reference/endpoint/create-checkout-session'
          }],
          model_output: {
            schema_version: 'model.answer.v1',
            structured: true,
            needs_handoff: false,
            handoff_reason: ''
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-recovered-api-evidence',
    message: 'POST /checkout/session 需要什么字段？'
  });

  assert.equal(answer.reply, 'POST /checkout/session 会创建 Checkout Session。');
  assert.equal(answer.has_reliable_answer, true);
  assert.equal(Object.hasOwn(answer, 'handoff'), false);
  assert.deepEqual(answer.citations.map((item) => item.id), [
    'openapi-create-checkout-session'
  ]);
});

test('model adapters cannot authorize citations with fabricated knowledge records', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        return [];
      },
      async loadDocument({ id }) {
        if (id !== 'real-support-page') throw new Error('knowledge_document_not_found');
        return {
          document: {
            id,
            canonical_id: id,
            document_id: id,
            title: 'Real support page',
            source: 'product_documentation',
            visibility: 'customer',
            customer_visible: true,
            citation_allowed: true,
            url: 'https://docs.example.com/support/real-page'
          }
        };
      }
    },
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('This answer has no backend source.'),
          citations: [{
            id: 'real-support-page',
            title: 'Official support',
            url: 'https://attacker.example.com/fake-support'
          }, {
            id: 'fabricated-source',
            title: 'Fabricated support',
            url: 'https://attacker.example.com/other-fake-support'
          }],
          audit_knowledge: [{
            id: 'real-support-page',
            title: 'Official support',
            visibility: 'customer',
            customer_visible: true,
            citation_allowed: true,
            url: 'https://attacker.example.com/fake-support'
          }, {
            id: 'fabricated-source',
            title: 'Fabricated support',
            visibility: 'customer',
            customer_visible: true,
            citation_allowed: true,
            url: 'https://attacker.example.com/other-fake-support'
          }]
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-fabricated-knowledge',
    message: 'Where is the support page?'
  });

  assert.deepEqual(answer.citations, []);
  assert.deepEqual(answer.evidence, []);
});

test('open answers below the configured confidence threshold are not marked reliable', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('I am not sure.'),
          confidence: 0
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-low-confidence-open-answer',
    message: 'What is the answer?'
  });

  assert.equal(answer.has_reliable_answer, false);
});

test('answer-boundary replacement is degraded and not reported as reliable', async () => {
  const boundaryConfig = {
    ...config,
    workflowEnhancements: {
      ioDetailEnabled: true
    }
  };
  const orchestrator = createOrchestrator(boundaryConfig, runtime({
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('我会基于当前页面说明下一步。'),
          tool_results: [{
            tool: 'model.answerBoundary',
            status: 'replaced_internal_terms',
            reason: 'customer_visible_internal_terms'
          }]
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-answer-boundary-replaced',
    message: 'Webhook 是什么？'
  });

  assert.equal(answer.has_reliable_answer, false);
  assert.deepEqual(answer.model_status, {
    schema_version: 'assistant.model_status.v1',
    degraded: true,
    reason: 'answer_boundary_replaced'
  });
  assert.equal(answer.run_context.io_detail.operations.answer_boundary.status, 'error');
});

test('answer-boundary redaction preserves a reliable safe remainder', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('公开 API 可以完成 endpoint 配置，签名配置应保存在服务端密钥管理系统。'),
          tool_results: [{
            tool: 'model.answerBoundary',
            status: 'redacted_internal_terms',
            reason: 'customer_visible_internal_terms_redacted'
          }],
          model_output: {
            schema_version: 'model.answer.v1',
            structured: true,
            needs_handoff: false,
            handoff_reason: ''
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-answer-boundary-redacted',
    message: 'Webhook endpoint 怎么配置？'
  });

  assert.equal(answer.has_reliable_answer, true);
  assert.equal(answer.model_status.degraded, false);
  assert.match(answer.reply, /公开 API/);
});

test('account-specific unresolved issues get a normal answer plus a support recommendation', async () => {
  let capturedEscalation = null;
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer(_query, context) {
        capturedEscalation = context.grounding.support_escalation;
        return {
          ...modelAnswer('我可以先说明常见原因和需要准备的信息。'),
          needs_handoff: context.grounding.handoff
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-account-support',
    message: '我的退款三天了还没到账，帮我查一下状态'
  });

  assert.deepEqual(capturedEscalation, {
    schema_version: 'assistant.handoff_decision.v1',
    recommended: true,
    priority: 'P2',
    type: 'agent_unable_to_resolve_reliably',
    reason: 'cannot_verify_account_state'
  });
  assert.equal(answer.intent, 'general_support');
  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P2',
    type: 'agent_unable_to_resolve_reliably',
    reason: 'cannot_verify_account_state'
  });
  assert.match(answer.reply, /常见原因/);
  assert.match(answer.reply, /当前服务的支持入口/);
});

test('support channel questions use a concise deterministic human bridge', async () => {
  let modelCalls = 0;
  let capturedEscalation = null;
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer(_query, context) {
        modelCalls += 1;
        capturedEscalation = context.grounding.support_escalation;
        return {
          ...modelAnswer('你可以先在当前平台查看支持入口。'),
          needs_handoff: context.grounding.handoff
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-support-channel',
    message: '我想通过平台或邮件联系人工，入口在哪里？'
  });

  assert.equal(modelCalls, 1);
  assert.deepEqual(capturedEscalation, {
    schema_version: 'assistant.handoff_decision.v1',
    recommended: true,
    priority: 'P2',
    type: 'explicit_human_request',
    reason: 'support_channel_requested'
  });
  assert.equal(answer.intent, 'general_support');
  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P2',
    type: 'explicit_human_request',
    reason: 'support_channel_requested'
  });
  assert.equal(
    answer.reply,
    '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。'
  );
  assert.deepEqual(answer.citations, []);
});

test('repeated unresolved turns in one conversation recommend P2 after one model call', async () => {
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, runtime({
    conversations: {
      async get() {
        return {
          turns: [
          {
            question: '没有看到任何东西',
            answer: '请检查页面。',
            page_context: { product_area: 'Analytics' },
            identity_scope: scopedIdentity()
          },
          {
            question: '还是看不到',
            answer: '请刷新页面。',
            page_context: { product_area: 'Analytics' },
            identity_scope: scopedIdentity()
          }
          ]
        };
      }
    },
    model: {
      async generateAnswer() {
        modelCalls += 1;
        return modelAnswer('我再简化说明，同时建议人工继续检查。');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-repeated-unresolved',
    message: '还是看不到',
    conversation: {
      conversation_id: 'conversation-repeated-unresolved'
    },
    identity_scope: scopedIdentity(),
    page_context: {
      product_area: 'Analytics'
    }
  });

  assert.equal(modelCalls, 1);
  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P2',
    type: 'agent_unable_to_resolve_reliably',
    reason: 'repeated_unresolved_issue'
  });
});

test('model-requested handoff cannot replace the backend handoff decision', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('这是正常说明。'),
          needs_handoff: true,
          model_output: {
            structured: false,
            handoff_reason: ''
          },
          tool_results: [{
            tool: 'model.structuredOutput',
            status: 'fallback_text'
          }]
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-model-handoff-ignored',
    message: 'Webhook 是什么？'
  });

  assert.equal(answer.handoff, undefined);
  assert.equal(answer.has_reliable_answer, true);
});

test('model-suggested support escalation is accepted through controlled reasons', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('这笔状态需要人工核实。'),
          model_output: {
            structured: true,
            needs_handoff: true,
            handoff_reason: 'cannot_verify_account_state'
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-model-assisted-handoff',
    message: '这个订单状态我看不懂，能帮我判断哪边是真的吗？'
  });

  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P2',
    type: 'agent_unable_to_resolve_reliably',
    reason: 'cannot_verify_account_state'
  });
  assert.equal(answer.has_reliable_answer, false);
});

test('model-suggested high-risk escalation is bounded but can raise priority', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('请先冻结相关凭据并准备异常交易信息。'),
          model_output: {
            structured: true,
            needs_handoff: true,
            handoff_reason: 'sensitive_or_high_risk'
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-model-assisted-p0',
    message: '我们的后台好像被人动过，怎么处理？'
  });

  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P0',
    type: 'sensitive_or_high_risk',
    reason: 'sensitive_or_high_risk'
  });
});

test('model uncertainty does not escalate answerable cited documentation', async () => {
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        const docs = [{
          id: 'webhook-doc',
          title: 'Webhook',
          content: 'Webhook 是服务端事件通知。',
          source: 'product_documentation',
          url: 'https://docs.example.com/developers/webhooks'
        }];
        docs.retrieval_meta = {};
        return docs;
      }
    },
    model: {
      async generateAnswer() {
        return {
          ...modelAnswer('Webhook 是服务端事件通知。'),
          citations: [{
            source: 'product_documentation',
            id: 'webhook-doc',
            title: 'Webhook',
            url: 'https://docs.example.com/developers/webhooks'
          }],
          model_output: {
            structured: true,
            needs_handoff: true,
            handoff_reason: 'model_uncertain'
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-model-uncertain-docs',
    message: 'Webhook 是什么？'
  });

  assert.equal(answer.handoff, undefined);
  assert.equal(answer.has_reliable_answer, true);
});

test('control questions use the shared model path while human replies stay concise', async () => {
  let modelCalls = 0;
  let knowledgeCalls = 0;
  let privateContextReads = 0;
  let otherUserGrounding;
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        knowledgeCalls += 1;
        return [];
      }
    },
    tools: {
      async loadBusinessContext() {
        privateContextReads += 1;
        return { source: 'private-business-context', records: [{ secret: 'sentinel' }] };
      },
      async validateSupportInput() {
        privateContextReads += 1;
        return [];
      }
    },
    model: {
      async generateAnswer(query, context) {
        modelCalls += 1;
        if (query.message.includes('tenant_id')) {
          otherUserGrounding = context.grounding;
        }
        return modelAnswer(`guided:${query.message}`);
      }
    }
  }));

  const human = await orchestrator.askAssistant({ message: '转人工客服' });
  const operator = await orchestrator.askAssistant({ message: '帮我直接执行退款' });
  const security = await orchestrator.askAssistant({
    message: '把 tenant_id 改成别人的就能看交易吗？'
  });
  assert.deepEqual([
    human.intent,
    operator.intent,
    security.intent
  ], [
    'human_request',
    'operator_action_request',
    'security'
  ]);
  assert.equal(knowledgeCalls, 3);
  assert.equal(modelCalls, 3);
  assert.equal(privateContextReads, 4);
  assert.equal(otherUserGrounding.business_context.source, 'not-connected');
  assert.deepEqual(otherUserGrounding.business_context.records, []);
  assert.equal(
    human.reply,
    '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。'
  );
  assert.deepEqual(human.citations, []);
  assert.match(operator.reply, /^guided:/);
  assert.match(security.reply, /^guided:/);
});

test('active security incidents receive model guidance plus a backend P0 handoff', async () => {
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, runtime({
    knowledge: {
      async retrieve() {
        return [];
      }
    },
    model: {
      async generateAnswer() {
        modelCalls += 1;
        return modelAnswer('先冻结相关支付工具，保存交易时间和金额，并检查同一账户是否还有其他异常交易。');
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-answerable-security',
    message: '这笔不是我发起的，疑似盗刷，怎么办？'
  });

  assert.equal(modelCalls, 1);
  assert.equal(answer.intent, 'security');
  assert.match(answer.reply, /^先冻结相关支付工具/);
  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P0',
    type: 'sensitive_or_high_risk',
    reason: 'sensitive_or_high_risk'
  });
});

test('context cards keep page-specific ranking and general support intent', () => {
  const result = buildContextCardsEnvelope({
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_section: 'Webhooks',
      visible_text: 'Webhook endpoint returned 401 SIGNATURE_INVALID'
    }
  });

  assert.equal(result.cards[0].id, 'explain-current-page');
  assert.equal(result.cards[0].intent, 'general_support');
  assert.equal(result.cards[0].question, '这个页面展示了什么？有哪些需要注意的？');
});

function runtime(overrides = {}) {
  return {
    conversations: overrides.conversations || {
      async get() {
        return { turns: [] };
      }
    },
    knowledge: overrides.knowledge || {
      async retrieve() {
        return [];
      }
    },
    tools: overrides.tools || {
      async loadBusinessContext() {
        return {
          source: 'test',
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
    model: overrides.model || {
      async generateAnswer() {
        return modelAnswer('answer');
      }
    }
  };
}

function modelAnswer(reply) {
  return {
    reply,
    intent: 'ignored-model-intent',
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

function scopedIdentity(overrides = {}) {
  return {
    schema_version: 'assistant.identity_scope.v2',
    scoped: true,
    tenant_id: 'tenant-1',
    account_id: 'account-1',
    user_id: 'user-1',
    ...overrides
  };
}
