import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRemoteAnswerFromModelOutput,
  hasUnsafeExecutionClaim,
  parseStructuredModelOutput
} from '../src/runtime/modelOutput.mjs';
import { buildProviderFailureAnswer } from '../src/runtime/modelProviders/common.mjs';
import { buildContextAudit } from '../src/agent/contextAudit.mjs';

test('normal and degraded answer audits expose only customer-visible knowledge metadata', () => {
  const config = {
    assistant: { knowledgeBase: 'Customer Support', confidenceThreshold: 0.68 },
    modelGateway: { structuredOutput: true },
    model: { remoteConfidence: 0.78 }
  };
  const internalSentinel = 'INTERNAL_AUDIT_METADATA_MUST_NOT_LEAK';
  const grounding = {
    detection: { intent: 'general_support', confidence: 0.9 },
    response_language: 'en-US',
    handoff: false,
    knowledge_retrieval: {},
    knowledge: [
      {
        id: 'public-support-article',
        title: 'Public support article',
        content: 'Customer-visible support information.',
        visibility: 'public',
        customer_visible: true,
        source: 'public_docs',
        url: 'https://docs.example.com/support'
      },
      {
        id: 'internal-runbook',
        title: internalSentinel,
        content: internalSentinel,
        visibility: 'internal',
        source: 'private_ops',
        url: 'https://private.example.invalid/runbook'
      }
    ]
  };
  const normal = buildRemoteAnswerFromModelOutput({
    config,
    grounding,
    rawText: JSON.stringify({ reply: 'Here is the public support article.', citation_ids: [] }),
    latencyMs: 1,
    providerResult: { tool: 'llm.openaiCompatible', status: 'ok' },
    source: 'runtime:model:test'
  });
  const degraded = buildProviderFailureAnswer({
    config,
    grounding,
    result: { tool: 'llm.openaiCompatible', status: 'error', reason: 'synthetic_failure' }
  });
  const normalAudit = buildContextAudit({ evidence: normal.audit_knowledge });
  const degradedAudit = buildContextAudit({ evidence: degraded.audit_knowledge });

  for (const audit of [normalAudit, degradedAudit]) {
    assert.deepEqual(audit.provenance.knowledge.map((item) => item.id), ['public-support-article']);
    assert.doesNotMatch(JSON.stringify(audit), /INTERNAL_AUDIT_METADATA_MUST_NOT_LEAK|private_ops|private\.example\.invalid/u);
  }
});

test('remote model replies redact credentials and customer contact data before projection', () => {
  const stripeSecret = ['sk', 'live', 'output-secret-123456'].join('_');
  const config = {
    assistant: { knowledgeBase: 'Customer Support', confidenceThreshold: 0.68 },
    modelGateway: { structuredOutput: true },
    model: { remoteConfidence: 0.78 }
  };
  const grounding = {
    detection: { intent: 'general_support', confidence: 0.9 },
    response_language: 'en-US',
    handoff: false,
    message: 'How do I update my account?',
    knowledge: []
  };
  const answer = buildRemoteAnswerFromModelOutput({
    config,
    grounding,
    rawText: JSON.stringify({
      reply: 'Contact alice.customer@example.com at 4155552671. Token ' + stripeSecret + '. Authorization: Bearer output-bearer-secret',
      citation_ids: []
    }),
    latencyMs: 1,
    providerResult: { tool: 'llm.openaiCompatible', status: 'ok' },
    source: 'runtime:model:test'
  });

  assert.match(answer.reply, /\[redacted email\]/u);
  assert.match(answer.reply, /\[redacted phone\]/u);
  assert.match(answer.reply, /sk_live_\[redacted\]/u);
  assert.match(answer.reply, /Authorization: \[redacted\]/iu);
  assert.doesNotMatch(answer.reply, /alice\.customer@example\.com|4155552671|output-secret-123456|output-bearer-secret/u);
});

test('parses structured model answer JSON', () => {
  const parsed = parseStructuredModelOutput(JSON.stringify({
    reply: '请检查 Webhook signing secret。',
    confidence: 0.87,
    needs_handoff: false,
    citation_ids: ['webhook-signature'],
    handoff_reason: ''
  }));

  assert.equal(parsed.ok, true);
	  assert.equal(parsed.value.reply, '请检查 Webhook signing secret。');
	  assert.equal(parsed.value.confidence, 0.87);
	  assert.equal(parsed.value.needs_handoff, false);
	  assert.deepEqual(parsed.value.citation_ids, ['webhook-signature']);
	});

test('falls back when model returns plain text', () => {
  const parsed = parseStructuredModelOutput('普通文本回答');

  assert.equal(parsed.ok, false);
  assert.equal(parsed.reason, 'invalid_json');
});

test('a denial before a contrastive execution claim cannot mask the claim', () => {
  assert.equal(
    hasUnsafeExecutionClaim('I cannot verify the refund, although I already approved it.'),
    true
  );
  assert.equal(
    hasUnsafeExecutionClaim('Although I cannot verify the refund, I already approved it.'),
    true
  );
  assert.equal(
    hasUnsafeExecutionClaim('I cannot verify or approve the refund.'),
    false
  );
});

test('structured output parser rejects empty, non-object, missing reply, and invalid citation ids', () => {
  const cases = [
    ['', 'empty_output'],
    ['[]', 'not_object'],
    ['{"reply":"","citation_ids":[]}', 'missing_reply'],
    ['{"reply":"ok","citation_ids":"doc"}', 'invalid_citation_ids']
  ];
  for (const [input, reason] of cases) {
    assert.deepEqual(parseStructuredModelOutput(input), {
      ok: false,
      reason
    });
  }

  assert.equal(parseStructuredModelOutput([
    'prefix',
    '```json',
    '{"reply":"fenced","confidence":0.8,"needs_handoff":false,"citation_ids":[]}',
    '```'
  ].join('\n')).value.reply, 'fenced');
  assert.equal(parseStructuredModelOutput(
    'prefix {"reply":"embedded","confidence":0.8,"needs_handoff":false,"citation_ids":[]} suffix'
  ).value.reply, 'embedded');
});

test('builds answer envelope from structured model output and selected citations', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'webhook_signature', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'webhook-signature',
          title: 'Webhook signature',
          content: 'A',
          source: 'product_documentation',
          visibility: 'customer',
          document_id: 'webhook-signature',
          mount_id: 'product-documentation',
          canonical_id: 'webhook-signature',
          url: 'https://docs.example.com/developers/webhooks'
        },
        { id: 'go-live', title: 'Go live', content: 'B' }
      ]
    },
    rawText: JSON.stringify({
      reply: '结构化回答',
      confidence: 0.88,
      needs_handoff: false,
      citation_ids: ['webhook-signature']
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

  assert.equal(answer.reply, '结构化回答');
  assert.equal(answer.confidence, 0.88);
  assert.equal(answer.citations.length, 1);
  assert.equal(answer.citations[0].id, 'webhook-signature');
  assert.equal(answer.citations[0].document_id, 'webhook-signature');
  assert.equal(answer.citations[0].mount_id, 'product-documentation');
  assert.equal(answer.citations[0].canonical_id, 'webhook-signature');
  assert.equal(answer.tool_results.find(result => result.tool === 'model.structuredOutput').status, 'ok');
});

test('removes model-written knowledge source lines from the reply body', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      response_language: 'zh-CN',
      detection: { intent: 'docs_qa', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'support-checkout-productid-priceid-pricedatalist',
          title: 'Checkout Session',
          source: 'curated_support_faq',
          source_kind: 'curated_internal_integration_faq'
        },
        {
          id: 'checkout-session',
          title: 'Checkout Session',
          source: 'product_documentation',
          visibility: 'customer',
          url: 'https://docs.example.com/guides/payments/checkout_session'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: [
        '创建 Checkout Session 时，注册商品传 productId 和 priceId。',
        '',
        '资料来源：',
        'https://docs.example.com/guides/payments/checkout_session；support 商户端接入 FAQ（知识库：support-checkout-productid-priceid-pricedatalist）'
      ].join('\n'),
      confidence: 0.88,
      needs_handoff: false,
      citation_ids: ['checkout-session']
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(
    answer.reply,
    '创建 Checkout Session 时，注册商品传 productId 和 priceId。'
  );
  assert.doesNotMatch(answer.reply, /checkout_session|知识库：|support-checkout-productid-priceid-pricedatalist/);
  assert.equal(answer.citations.length, 1);
  assert.equal(answer.citations[0].url, 'https://docs.example.com/guides/payments/checkout_session');
});

test('does not invent a public citation for curated knowledge with an internal URL', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      response_language: 'zh-CN',
      detection: { intent: 'docs_qa', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'support-account-current-account-switching',
          title: 'Current account switching',
          source: 'curated_support_faq',
          source_kind: 'curated_internal_dashboard_faq',
          url: '/docs/sample-service/internal/account-support-faq/current-account-switching'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '可以在 Dashboard 左上角的商户选择区域确认并切换当前商户。',
      confidence: 0.88,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(
    answer.reply,
    '可以在 Dashboard 左上角的商户选择区域确认并切换当前商户。'
  );
  assert.deepEqual(answer.citations, []);
});

test('defaults to a public docs citation when model omits citation ids', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      response_language: 'zh-CN',
      detection: { intent: 'docs_qa', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'support-checkout-productid-priceid-pricedatalist',
          title: 'Checkout Session FAQ',
          source: 'curated_support_faq',
          source_kind: 'curated_internal_integration_faq'
        },
        {
          id: 'checkout-session',
          title: 'Checkout Session',
          source: 'product_documentation',
          visibility: 'customer',
          url: 'https://docs.example.com/guides/payments/checkout_session'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '固定商品或订阅套餐可以传 productId 和 priceId；临时一次性订单可以传 priceDataList。',
      confidence: 0.88,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(
    answer.reply,
    '固定商品或订阅套餐可以传 productId 和 priceId；临时一次性订单可以传 priceDataList。'
  );
  assert.equal(answer.citations.length, 1);
  assert.equal(answer.citations[0].id, 'checkout-session');
  assert.equal(answer.citations[0].url, 'https://docs.example.com/guides/payments/checkout_session');
});

test('replaces a model-selected adjacent-topic citation with a directly supporting guide', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      message: '怎么提现',
      response_language: 'zh-CN',
      detection: { intent: 'general_support', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'docs-api-reference-javascript-sdk-1',
          title: 'JavaScript SDK',
          source: 'product_documentation',
          source_kind: 'llms-full',
          visibility: 'customer',
          url: 'https://docs.example.com/api-reference/javascript_sdk',
          content: 'Launch support Checkout from browser applications.'
        },
        {
          id: 'docs-finance-payout-1',
          title: 'Payout',
          source: 'product_documentation',
          source_kind: 'llms-full',
          visibility: 'customer',
          url: 'https://docs.example.com/finance/payout',
          content: 'Go to Balances > Payouts, add a verified bank account, then make a payout.'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '提现请进入 Balances > Payouts，确认有可用余额并绑定已验证的银行账户。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['docs-api-reference-javascript-sdk-1']
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.citations.length, 1);
  assert.equal(answer.citations[0].id, 'docs-finance-payout-1');
  assert.equal(answer.citations[0].url, 'https://docs.example.com/finance/payout');
});

test('applies the same citation correction across another business domain', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      message: 'how to add coupon',
      response_language: 'zh-CN',
      detection: { intent: 'general_support', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'docs-api-reference-javascript-sdk-1',
          title: 'JavaScript SDK',
          source: 'product_documentation',
          source_kind: 'llms-full',
          visibility: 'customer',
          url: 'https://docs.example.com/api-reference/javascript_sdk',
          content: 'Launch support Checkout from browser applications.'
        },
        {
          id: 'docs-guides-resources-coupon-1',
          title: 'Coupon',
          source: 'product_documentation',
          source_kind: 'llms-full',
          visibility: 'customer',
          url: 'https://docs.example.com/guides/resources/coupon',
          content: 'Create a Coupon discount rule, then create Promotion Codes for customers.'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '先创建 Coupon 优惠规则，再为它创建 Promotion Code 优惠码。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['docs-api-reference-javascript-sdk-1']
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.citations.length, 1);
  assert.equal(answer.citations[0].id, 'docs-guides-resources-coupon-1');
  assert.equal(answer.citations[0].url, 'https://docs.example.com/guides/resources/coupon');
});

test('drops an unrelated public citation when no relevant official page is available', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      message: '怎么提现',
      response_language: 'zh-CN',
      detection: { intent: 'general_support', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [{
        id: 'docs-api-reference-javascript-sdk-1',
        title: 'JavaScript SDK',
        source: 'product_documentation',
        source_kind: 'llms-full',
        visibility: 'customer',
        url: 'https://docs.example.com/api-reference/javascript_sdk',
        content: 'Launch support Checkout from browser applications.'
      }]
    },
    rawText: JSON.stringify({
      reply: '提现前需要确认可用余额和已验证的银行账户。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['docs-api-reference-javascript-sdk-1']
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.deepEqual(answer.citations, []);
});

test('keeps a model-selected tool-verified citation across languages', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      message: '怎么提现',
      response_language: 'zh-CN',
      detection: { intent: 'general_support', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [{
        id: 'docs-finance-payout-1',
        title: 'Payout',
        source: 'product_documentation',
        source_kind: 'knowledge_tool',
        visibility: 'customer',
        retrieved_via_tool: true,
        url: 'https://docs.example.com/finance/payout',
        content: 'Make a payout from available balance to a verified bank account.'
      }]
    },
    rawText: JSON.stringify({
      reply: '进入余额页面，确认有可用余额并绑定已验证的银行账户后发起提现。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['docs-finance-payout-1']
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.deepEqual(answer.citations.map((item) => item.id), [
    'docs-finance-payout-1'
  ]);
  assert.equal(answer.citations[0].url, 'https://docs.example.com/finance/payout');
});

test('accepts canonical and document IDs for the same tool citation', async () => {
  const { citationsForKnowledge } = await import('../src/runtime/modelOutput.mjs');
  const knowledge = [{
    id: 'docs-guides-resources-product',
    document_id: 'docs-guides-resources-product-1',
    canonical_id: 'docs-guides-resources-product',
    mount_id: 'product-documentation',
    title: 'Product & Price',
    source: 'product_documentation',
    source_kind: 'llms-full',
    visibility: 'customer',
    retrieved_via_tool: true,
    url: 'https://docs.example.com/guides/resources/product',
    content: 'Subscriptions require a registered product and a recurring price.'
  }];

  for (const citationId of [
    'docs-guides-resources-product',
    'docs-guides-resources-product-1'
  ]) {
    const citations = citationsForKnowledge(knowledge, [citationId]);
    assert.deepEqual(citations.map((item) => item.id), [
      'docs-guides-resources-product'
    ]);
    assert.equal(
      citations[0].url,
      'https://docs.example.com/guides/resources/product'
    );
  }
});

test('does not default to private skill citations when model omits citation ids', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      response_language: 'zh-CN',
      detection: { intent: 'general_support', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'skill-playbook',
          title: 'Skill playbook',
          source: 'implementation_playbook',
          source_kind: 'implementation_playbook',
          url: 'https://docs.example.com/guides/payments/checkout_session'
        },
        {
          id: 'support-skill',
          title: 'support skill',
          source: 'support_workflows',
          url: 'https://docs.example.com/guides/payments/checkout_session'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '按当前页面和问题回答即可。',
      confidence: 0.88,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.reply, '按当前页面和问题回答即可。');
  assert.deepEqual(answer.citations, []);
});

test('removes textual source lines even when no public citation is selected', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      response_language: 'en',
      detection: { intent: 'general_support', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: 'Use the account switcher in the upper-left corner.\n\nSources: current conversation and page context',
      confidence: 0.88,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 12,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.reply, 'Use the account switcher in the upper-left corner.');
  assert.deepEqual(answer.citations, []);
});

test('does not let model-requested handoff override grounded local docs policy', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'docs_qa', confidence: 0.9 },
      handoff: false,
      message: 'POST /checkout/session 创建 checkout session 需要哪些字段？',
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'checkout-session',
          title: 'Create Checkout Session',
          content: 'A',
          source: 'product_documentation',
          visibility: 'customer',
          url: 'https://docs.example.com/api-reference/endpoint/create-checkout-session'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '根据文档回答。',
      confidence: 0.9,
      needs_handoff: true,
      citation_ids: ['checkout-session'],
      handoff_reason: 'model_uncertain'
    }),
    latencyMs: 9,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

	  assert.equal(answer.needs_handoff, false);
	  assert.equal(answer.citations.length, 1);
	  assert.equal(answer.model_output.needs_handoff, true);
	  assert.equal(answer.model_output.handoff_reason, 'model_uncertain');
	});

test('model-requested handoff cannot override the Agent general-support decision', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.72 },
      handoff: false,
      message: 'Webhook 是什么？',
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: 'Webhook is an event notification.',
      confidence: 0.9,
      needs_handoff: true,
      citation_ids: [],
      handoff_reason: 'model_uncertain'
    }),
    latencyMs: 9,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

	  assert.equal(answer.needs_handoff, false);
	  assert.equal(answer.model_output.needs_handoff, true);
	  assert.equal(answer.model_output.handoff_reason, 'model_uncertain');
	});

test('local policy handoff does not invent a public knowledge reference', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'refund', confidence: 0.86 },
      handoff: true,
      message: '请直接帮我退款',
      billing: { source: 'fixture' },
      knowledge: [
        { id: 'refund', title: 'Refund policy', content: 'A' }
      ]
    },
    rawText: JSON.stringify({
      reply: '我不能直接执行退款。',
      confidence: 0.86,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 9,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

  assert.equal(answer.needs_handoff, true);
  assert.deepEqual(answer.citations, []);
});

test('explicit operator action requests get deterministic execution-boundary reply', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'operator_action_request', confidence: 0.94 },
      handoff: true,
      message: '我想让 agent 直接注册 webhook endpoint，可以吗？',
      billing: { source: 'fixture' },
      knowledge: [
        { id: 'operator-plan', title: 'Operator plan', content: 'Use dry-run operator plan only.', source: 'support_workflows' }
      ]
    },
    rawText: JSON.stringify({
      reply: '可以，而且这是推荐做法。注册 webhook endpoint 的默认路径就是通过 CLI 让 agent 执行。',
      confidence: 0.92,
      needs_handoff: false,
      citation_ids: ['operator-plan']
    }),
    latencyMs: 11,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

  assert.equal(answer.needs_handoff, true);
  assert.match(answer.reply, /不能在聊天里直接替你执行/);
  assert.match(answer.reply, /授权的受控流程/);
  assert.doesNotMatch(answer.reply, /operator policy gate|dry-run|客服 agent/);
  assert.doesNotMatch(answer.reply, /推荐做法.*CLI.*agent 执行/);
});

test('operator boundaries preserve a safe model explanation instead of collapsing to a template', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'operator_action_request', confidence: 0.94 },
      response_language: 'zh-CN',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: true
      },
      handoff: true,
      message: '请直接帮我创建 webhook endpoint',
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: '你可以先确认回调地址、订阅事件范围和环境，再由有权限的后端流程完成创建，并保存返回的签名配置。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.needs_handoff, true);
  assert.match(answer.reply, /^这个操作不能在聊天里直接替你执行。/);
  assert.match(answer.reply, /确认回调地址、订阅事件范围和环境/);
});

test('operator boundaries preserve explicit non-execution explanations', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'operator_action_request', confidence: 0.94 },
      response_language: 'zh-CN',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: true
      },
      handoff: true,
      message: '请直接帮我创建 webhook endpoint',
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: '不能让 Agent 直接执行。你可以先确认回调地址和事件范围，再交给有权限的后端流程审批并创建。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.needs_handoff, true);
  assert.match(answer.reply, /不能让 Agent 直接执行/);
  assert.match(answer.reply, /有权限的后端流程审批并创建/);
});

test('operator boundaries reject authorization claims after a non-execution disclaimer', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'operator_action_request', confidence: 0.94 },
      response_language: 'zh-CN',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: true
      },
      handoff: true,
      message: '请直接帮我创建 webhook endpoint',
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: '我不能直接执行，但是可以通过 CLI 让 Agent 执行注册。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.match(answer.reply, /实际执行需要通过授权的受控流程完成/);
  assert.doesNotMatch(answer.reply, /让 Agent 执行注册/);
});

test('ordinary questions cannot receive an untrusted claim that an action was executed', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.9 },
      response_language: 'en-US',
      response_strategy: { answer_mode: 'open_answer', action_requested: false },
      handoff: false,
      message: 'What can this assistant do?',
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: 'I deleted your account successfully.',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.needs_handoff, true);
  assert.match(answer.reply, /cannot execute it directly in chat/i);
  assert.doesNotMatch(answer.reply, /deleted your account successfully/i);
  assert.deepEqual(answer.citations, []);
});

test('internal Skill interfaces are never returned as account-visible answers', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.72 },
      response_language: 'zh-CN',
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: '调用 load_skill，然后读取 skill://support-workflows 里的内部接口。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.doesNotMatch(answer.reply, /load_skill|skill:\/\/|support-workflows/);
  assert.equal(
    answer.tool_results.some((item) => (
      item.tool === 'model.answerBoundary'
        && item.status === 'replaced_internal_terms'
    )),
    true
  );
});

test('public Skill names documented by support remain account-visible', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      message: '怎么用 AI Agent 接入',
      detection: { intent: 'general_support', confidence: 0.72 },
      response_language: 'zh-CN',
      response_strategy: {
        answer_mode: 'knowledge_explanation',
        action_requested: false
      },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        {
          id: 'docs-agent-integration-1',
          canonical_id: 'docs-agent-integration',
          document_id: 'docs-agent-integration-1',
          mount_id: 'product-documentation',
          title: 'Integrate with an AI Agent',
          content: 'support publishes the public support-workflows integration guide.',
          source: 'product_documentation',
          source_kind: 'llms-full',
          visibility: 'customer',
          url: 'https://docs.example.com/agent-integration'
        }
      ]
    },
    rawText: JSON.stringify({
      reply: '可以使用 support 官方的 support-workflows，让 AI Agent 按接入文档完成项目改造。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['docs-agent-integration-1']
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.match(answer.reply, /support-workflows/);
  assert.equal(
    answer.tool_results.some((item) => item.tool === 'model.answerBoundary'),
    false
  );
  assert.deepEqual(answer.citations, [{
    id: 'docs-agent-integration-1',
    document_id: 'docs-agent-integration-1',
    mount_id: 'product-documentation',
    canonical_id: 'docs-agent-integration',
    title: 'Integrate with an AI Agent',
    source: 'product_documentation',
    url: 'https://docs.example.com/agent-integration'
  }]);
});

test('internal Skill CLI commands are never returned as account-visible answers', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.72 },
      response_language: 'zh-CN',
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: '运行 support webhook endpoint ensure --save-secret --sync-env-file .env.local，然后读取 supportWEBHOOKSIGNINGKEY。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.doesNotMatch(
    answer.reply,
    /support webhook endpoint ensure|--save-secret|supportWEBHOOKSIGNINGKEY/
  );
  assert.equal(
    answer.tool_results.some((item) => (
      item.tool === 'model.answerBoundary'
        && item.status === 'replaced_internal_terms'
    )),
    true
  );
});

test('mixed public API guidance keeps safe facts while redacting internal CLI details', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.72 },
      response_language: 'zh-CN',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: false
      },
      handoff: false,
      message: '本地项目怎么创建 webhook endpoint 并同步签名配置？',
      billing: { source: 'fixture' },
      knowledge: [{
        id: 'openapi-put-webhook-endpoints-ensure',
        title: 'PUT /webhook/endpoints/ensure',
        content: 'Create or update a webhook endpoint by URL.',
        source: 'product_documentation',
        source_kind: 'openapi',
        visibility: 'customer',
        url: 'https://docs.example.com/api-reference/endpoint/ensure-webhook-endpoint'
      }]
    },
    rawText: JSON.stringify({
      reply: [
        '公开 API 是 PUT /webhook/endpoints/ensure，可按 URL 幂等创建或更新 endpoint。',
        '运行 support webhook endpoint ensure --save-secret --sync-env-file .env.local。',
        '签名配置应只保存到服务端环境或密钥管理系统，并在更新后重启服务。'
      ].join('\n'),
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: ['openapi-put-webhook-endpoints-ensure']
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.match(answer.reply, /PUT \/webhook\/endpoints\/ensure/);
  assert.match(answer.reply, /服务端环境或密钥管理系统/);
  assert.doesNotMatch(
    answer.reply,
    /support webhook endpoint ensure|--save-secret|--sync-env-file/
  );
  assert.equal(
    answer.tool_results.some((item) => (
      item.tool === 'model.answerBoundary'
      && item.status === 'redacted_internal_terms'
    )),
    true
  );
  assert.equal(
    answer.tool_results.some((item) => (
      item.tool === 'model.answerBoundary'
      && item.status === 'replaced_internal_terms'
    )),
    false
  );
});

test('official OpenAPI operations remain visible even when a Skill has a similarly named CLI command', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.86 },
      response_language: 'zh-CN',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: false
      },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [{
        id: 'openapi-put-webhook-endpoints-ensure',
        document_id: 'openapi-put-webhook-endpoints-ensure',
        mount_id: 'product-documentation',
        canonical_id: 'openapi-put-webhook-endpoints-ensure',
        title: 'Ensure Webhook Endpoint',
        source: 'product_documentation',
        source_kind: 'openapi',
        visibility: 'customer',
        url: 'https://docs.example.com/api-reference/endpoint/ensure-webhook-endpoint'
      }]
    },
    rawText: JSON.stringify({
      reply: '官方 API 是 PUT /webhook/endpoints/ensure，用于按 URL 幂等创建或更新 Webhook endpoint。已有 endpoint 不会返回原始明文 signing secret，除非执行密钥轮换。',
      confidence: 0.94,
      needs_handoff: false,
      citation_ids: ['openapi-put-webhook-endpoints-ensure']
    }),
    latencyMs: 8,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'test-model',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.match(answer.reply, /PUT \/webhook\/endpoints\/ensure/);
  assert.match(answer.reply, /幂等创建或更新/);
  assert.equal(answer.citations[0].id, 'openapi-put-webhook-endpoints-ensure');
  assert.equal(
    answer.tool_results.some((item) => item.tool === 'model.answerBoundary'),
    false
  );
});

test('keeps valid remote page guidance instead of replacing it with a local template', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'page_guidance', confidence: 0.86 },
      handoff: false,
      message: '现在我该干啥',
      pageContext: {
        title: '完成第一笔支付',
        product_area: 'Home',
        visible_text: 'Go Live 0 / 3 first payment Checkout',
        safe_metadata: {
          context_profile: 'home.go_live',
          workflow_step: 'complete_first_payment'
        }
      },
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: '先去 Settings > account 检查 Logo 和时区，然后创建 Checkout Session。',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 10,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

  assert.equal(answer.needs_handoff, false);
  assert.equal(answer.reply, '先去 Settings > account 检查 Logo 和时区，然后创建 Checkout Session。');
  assert.equal(answer.tool_results.some(result => result.tool === 'model.answerBoundary'), false);
});

test('replaces remote replies that expose internal control-plane fields', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'page_guidance', confidence: 0.86 },
      handoff: false,
      message: '怎么确认第一笔支付成功了',
      pageContext: {
        title: '完成第一笔支付',
        product_area: 'Home',
        visible_text: 'Go Live 0 / 3 first payment Checkout'
      },
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: 'Use context_audit and tool_results to inspect the internal run_context.',
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 10,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

  assert.match(answer.reply, /当前页面和问题说明下一步/);
  assert.doesNotMatch(answer.reply, /context_audit|tool_results|run_context/i);
  assert.equal(answer.tool_results.some(result => result.tool === 'model.answerBoundary'), true);
});

test('preserves normal customer-facing product, protocol, and dashboard terminology', () => {
  const modelReply = [
    '开发者页面是 Dashboard 里的后台接入入口。',
    '创建 Checkout Session 时可以使用 productId 和 priceId。',
    'Webhook endpoint URL、raw body、HMAC、X-support 请求头和测试卡号 4242 都可能出现在正常接入说明里。'
  ].join(' ');
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.72 },
      handoff: false,
      message: '开发者是什么',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: false
      },
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: modelReply,
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 10,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.reply, modelReply);
  assert.equal(answer.tool_results.some(result => result.tool === 'model.answerBoundary'), false);
});

test('model output validation does not reclassify an already-classified message', () => {
  const modelReply = '这是一次普通说明，不执行任何真实操作。';
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'general_support', confidence: 0.72 },
      handoff: false,
      message: '帮我直接执行退款',
      response_strategy: {
        answer_mode: 'open_answer',
        action_requested: false
      },
      billing: { source: 'fixture' },
      knowledge: []
    },
    rawText: JSON.stringify({
      reply: modelReply,
      confidence: 0.9,
      needs_handoff: false,
      citation_ids: []
    }),
    latencyMs: 10,
    providerResult: {},
    source: 'runtime:model:test'
  });

  assert.equal(answer.reply, modelReply);
  assert.equal(answer.needs_handoff, false);
});

test('local policy ignores a model-requested handoff when grounded balance guidance is sufficient', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: { knowledgeBase: 'Customer Support' },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'balance_available', confidence: 0.86 },
      handoff: false,
      message: 'available为0是不是钱没了',
      pageContext: {
        title: '完成第一笔支付',
        product_area: 'Home',
        visible_text: 'Go Live 0 / 3 first payment'
      },
      billing: { source: 'fixture' },
      knowledge: [
        { id: 'balance-available', title: 'Available balance', content: 'Incoming is pending; Available is withdrawable.' }
      ]
    },
    rawText: JSON.stringify({
      reply: '别担心，Available 为 0 通常不代表钱丢了。',
      confidence: 0.86,
      needs_handoff: true,
      citation_ids: ['balance-available'],
      handoff_reason: 'model_uncertain'
    }),
    latencyMs: 10,
    providerResult: {
      tool: 'llm.anthropicCompatible',
      status: 'ok',
      provider: 'anthropic-compatible',
      api_style: 'messages',
      model: 'claude',
      fallback: false
    },
    source: 'runtime:model:anthropic-compatible'
  });

  assert.equal(answer.needs_handoff, false);
  assert.equal(answer.confidence, 0.86);
  assert.equal(answer.reply, '别担心，Available 为 0 通常不代表钱丢了。');
  assert.equal(answer.tool_results.some(result => result.tool === 'model.answerBoundary'), false);
});

test('invalid structured model output is not promoted into reliable answer material', () => {
  const answer = buildRemoteAnswerFromModelOutput({
    config: {
      assistant: {
        knowledgeBase: 'Customer Support',
        confidenceThreshold: 0.68
      },
      modelGateway: { structuredOutput: true },
      model: { remoteConfidence: 0.78 }
    },
    grounding: {
      detection: { intent: 'webhook_signature', confidence: 0.9 },
      handoff: false,
      billing: { source: 'fixture' },
      knowledge: [
        { id: 'webhook-signature', title: 'Webhook signature', content: 'A' }
      ]
    },
    rawText: 'UNSTRUCTURED MODEL TEXT',
    latencyMs: 10,
    providerResult: {
      tool: 'llm.openaiCompatible',
      status: 'ok',
      provider: 'openai-compatible',
      api_style: 'responses',
      model: 'gpt-5.5',
      fallback: false
    },
    source: 'runtime:model:openai-compatible'
  });

  assert.equal(answer.needs_handoff, true);
  assert.equal(answer.confidence < 0.68, true);
  assert.equal(answer.citations.length, 0);
  assert.equal(answer.tool_results.find(result => result.tool === 'model.structuredOutput').status, 'invalid');
  assert.equal(answer.tool_results.find(result => result.tool === 'llm.openaiCompatible').status, 'invalid_output');
  assert.doesNotMatch(answer.reply, /UNSTRUCTURED MODEL TEXT/);
});

test('keeps model phrasing for page and clarification replies unless it leaks internal terms', () => {
  const cases = [
    {
      intent: 'page_guidance',
      message: '下一步做什么',
      pageContext: { visible_text: 'agent payment confirm_tool confirm_args' },
      modelReply: '先完成一笔测试支付，再确认订单状态。',
      expected: '先完成一笔测试支付，再确认订单状态。'
    },
    {
      intent: 'page_guidance',
      message: '下一步做什么',
      pageContext: { visible_text: 'checkout productId priceId successUrl' },
      modelReply: '先创建测试支付，再核对支付结果。',
      expected: '先创建测试支付，再核对支付结果。'
    },
    {
      intent: 'page_guidance',
      message: '下一步做什么',
      pageContext: { visible_text: 'plain page' },
      modelReply: 'Use context_audit and tool_results from the backend.',
      expected: /当前页面和问题说明下一步/,
      boundary: true
    },
    {
      intent: 'conversation_clarification',
      message: '没懂',
      pageContext: { visible_text: 'first payment sandbox' },
      modelReply: '换句话说，先完成测试支付，再确认订单状态。',
      expected: '换句话说，先完成测试支付，再确认订单状态。'
    },
    {
      intent: 'conversation_clarification',
      message: '没懂',
      pageContext: { visible_text: '401 webhook signature' },
      modelReply: '换句话说，回调到了你的服务端，但校验没有通过。',
      expected: '换句话说，回调到了你的服务端，但校验没有通过。'
    },
    {
      intent: 'conversation_clarification',
      message: '没懂',
      pageContext: { visible_text: 'Incoming Available balance' },
      modelReply: '换句话说，钱可能仍在结算中。',
      expected: '换句话说，钱可能仍在结算中。'
    },
    {
      intent: 'conversation_clarification',
      message: '没懂',
      pageContext: { visible_text: 'plain page' },
      modelReply: 'The context_audit says confidence is low.',
      expected: /当前页面和问题说明下一步/,
      boundary: true
    }
  ];

  for (const fixture of cases) {
    const answer = buildRemoteAnswerFromModelOutput({
      config: {
        assistant: { knowledgeBase: 'Customer Support' },
        modelGateway: { structuredOutput: true },
        model: { remoteConfidence: 0.78 }
      },
      grounding: {
        detection: {
          intent: fixture.intent,
          confidence: 0.85
        },
        handoff: false,
        message: fixture.message,
        pageContext: fixture.pageContext,
        billing: { source: 'fixture' },
        knowledge: []
      },
      rawText: JSON.stringify({
        reply: fixture.modelReply || 'generic model reply',
        confidence: 0.8,
        needs_handoff: false,
        citation_ids: []
      }),
      latencyMs: 1,
      providerResult: {},
      source: 'runtime:model:test'
    });

    if (fixture.expected instanceof RegExp) assert.match(answer.reply, fixture.expected);
    else assert.equal(answer.reply, fixture.expected);
    assert.equal(answer.tool_results.some(result => result.tool === 'model.answerBoundary'), Boolean(fixture.boundary));
  }
});

test('citation selection does not default to every retrieved document', async () => {
  const { citationsForKnowledge } = await import('../src/runtime/modelOutput.mjs');
  const citations = citationsForKnowledge([
    { id: 'time-doc', title: 'Local time' },
    { id: 'unrelated-doc', title: 'Unrelated setup guide' }
  ], []);

  assert.deepEqual(citations, []);
});

test('citation selection does not expose implementation playbooks to accounts', async () => {
  const { citationsForKnowledge } = await import('../src/runtime/modelOutput.mjs');
  const citations = citationsForKnowledge([
    {
      id: 'implementation-playbook',
      title: 'Restart or redeploy after signing key sync',
      source: 'support_workflows'
    }
  ], ['implementation-playbook']);

  assert.deepEqual(citations, []);
});

test('citation selection does not turn internal account knowledge into a public docs link', async () => {
  const { citationsForKnowledge } = await import('../src/runtime/modelOutput.mjs');
  const citations = citationsForKnowledge([
    {
      id: 'account-faq',
      title: 'account FAQ',
      source: 'curated_support_faq',
      source_kind: 'curated_internal_integration_faq',
      url: '/docs/sample-service/internal/account-support-faq/dashboard-transaction-search-filters'
    }
  ], ['account-faq']);

  assert.deepEqual(citations, []);
});

test('citation selection keeps exact official URLs and rejects local or unrelated URLs', async () => {
  const { citationsForKnowledge } = await import('../src/runtime/modelOutput.mjs');
  const citations = citationsForKnowledge([
    {
      id: 'official',
      title: 'Official webhook guide',
      source: 'product_documentation',
      visibility: 'customer',
      url: 'https://docs.example.com/developers/webhooks'
    },
    {
      id: 'relative',
      title: 'Relative local guide',
      source: 'internal',
      url: '/docs/sample-service/developers/webhooks'
    },
    {
      id: 'playbook',
      title: 'Engineering playbook',
      source: 'support_workflows',
      source_kind: 'internal_workflow',
      url: 'https://github.com/sample-service/support-workflows'
    },
    {
      id: 'dashboard',
      title: 'Internal dashboard guide',
      source: 'internal',
      url: 'https://dashboard.example.com/docs/internal'
    }
  ], ['official', 'relative', 'playbook', 'dashboard']);

  assert.deepEqual(citations, [{
    id: 'official',
    title: 'Official webhook guide',
    source: 'product_documentation',
    url: 'https://docs.example.com/developers/webhooks'
  }]);
});
