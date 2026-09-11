import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  loadMountedKnowledgeDocument,
  retrieveKnowledge
} from '../src/agent/knowledge.mjs';
import { buildProviderInput } from '../src/runtime/modelProviders/common.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const localKnowledgePath = path.join(packageRoot, 'knowledge/payments-support.json');
const clinkOfficialDocsPath = path.join(packageRoot, 'knowledge/clink-official-docs.json');
const clinkSkillKnowledgePath = path.join(packageRoot, 'knowledge/clink-integ-skills.json');
const clinkPaymentSkillsKnowledgePath = path.join(packageRoot, 'knowledge/clink-payment-skills.json');
const TEXTUAL_SOURCE_LINE_RE = /资料来源：\[Clink Documentation\]\(https:\/\/docs\.clinkbill\.com\)/;

test('official Clink docs knowledge contains docs chunks and OpenAPI endpoint summaries', () => {
  const data = JSON.parse(fs.readFileSync(clinkOfficialDocsPath, 'utf8'));

  assert.equal(data.version, 2);
  assert.equal(data.knowledge_schema_version, 'knowledge.chunk.v2');
  assert.equal(data.source.docs_root_url, 'https://docs.clinkbill.com');
  assert.equal(data.source.openapi_url, 'https://docs.clinkbill.com/api-reference/openapi.json');
  assert.match(data.source.discovery_strategy, /auto-discovered priority seed pages/);
  assert.equal(data.source.seed_urls.includes('https://docs.clinkbill.com'), true);
  assert.equal(data.source.seed_urls.includes('https://docs.clinkbill.com/api-reference/SDK'), true);
  assert.equal(data.source.seed_urls.includes('https://docs.clinkbill.com/api-reference/javascript_sdk'), true);
  assert.equal(data.source.seed_urls.includes('https://docs.clinkbill.com/api-reference/clink_cli'), true);
  assert.equal(data.documents.length > 100, true);
  assert.equal(data.documents.some((doc) => doc.url === 'https://docs.clinkbill.com' && doc.source_kind === 'seed-markdown'), true);
  assert.equal(data.documents.some((doc) => doc.url === 'https://docs.clinkbill.com/api-reference/SDK' && doc.source_kind === 'seed-markdown'), true);
  assert.equal(data.documents.some((doc) => doc.url === 'https://docs.clinkbill.com/api-reference/javascript_sdk' && doc.source_kind === 'seed-markdown'), true);
  assert.equal(data.documents.some((doc) => doc.url === 'https://docs.clinkbill.com/api-reference/clink_cli' && doc.category === 'cli'), true);
  assert.equal(data.documents.some((doc) => doc.source_kind === 'openapi'), true);
  assert.equal(data.documents.some((doc) => doc.path === '/checkout/session' && doc.method === 'POST'), true);
  assert.equal(data.documents.some((doc) => (
    doc.path === '/refund'
    && doc.method === 'POST'
    && doc.search_concepts?.includes('退款')
  )), true);
  assert.equal(data.documents.every((doc) => doc.category && Array.isArray(doc.keywords)), true);
});

test('official guide chunks retain stable ids while sharing one page canonical id', () => {
  const data = JSON.parse(fs.readFileSync(clinkOfficialDocsPath, 'utf8'));
  const integrationDocs = data.documents
    .filter((doc) => doc.url === 'https://docs.clinkbill.com/integration')
    .sort((left, right) => left.chunk_index - right.chunk_index);

  assert.equal(integrationDocs.length > 1, true);
  assert.deepEqual(
    integrationDocs.map((doc) => doc.id),
    integrationDocs.map((_, index) => `docs-integration-${index + 1}`)
  );
  assert.equal(
    integrationDocs.every((doc) => doc.canonical_id === 'docs-integration'),
    true
  );
  assert.deepEqual(
    integrationDocs.map((doc) => doc.chunk_index),
    integrationDocs.map((_, index) => index + 1)
  );
  assert.equal(
    integrationDocs.every((doc) => doc.chunk_count === integrationDocs.length),
    true
  );
});

test('loads one complete OpenAPI document by canonical or chunk id without flattening format', async () => {
  const inputs = [
    'openapi-post-checkout-session',
    'openapi-post-checkout-session-request-2-98a053bc2b95'
  ];

  for (const id of inputs) {
    const loaded = await loadMountedKnowledgeDocument({
      id,
      mount_id: 'clink-official-docs',
      paths: [clinkOfficialDocsPath]
    });

    assert.equal(loaded.document.id, 'openapi-post-checkout-session');
    assert.equal(loaded.document.canonical_id, 'openapi-post-checkout-session');
    assert.equal(loaded.document.source_kind, 'openapi');
    assert.match(loaded.document.content, /HTTP method: POST\nPath: \/checkout\/session/);
    assert.match(loaded.document.content, /Request details:/);
    assert.match(loaded.document.content, /Response details:/);
    assert.match(loaded.document.content, /Examples:/);
  }
});

test('skill-derived Clink knowledge is present as guidance, not executable runtime dependency', () => {
  const data = JSON.parse(fs.readFileSync(clinkSkillKnowledgePath, 'utf8'));

  assert.equal(data.version, 1);
  assert.equal(data.knowledge_schema_version, 'knowledge.chunk.v2');
  assert.equal(data.source.type, 'clink_integ_skills_public_repo');
  assert.equal(data.boundary.default_runtime_execution, 'blocked');
  assert.equal(data.documents.length > 50, true);
  assert.equal(data.documents.some((doc) => doc.category === 'operator_cli'), true);
  assert.equal(data.documents.some((doc) => doc.category === 'payment_handoff_contract'), true);
  assert.equal(data.documents.some((doc) => doc.tags.includes('secret_boundary')), true);
});

test('payment-skill-derived Clink knowledge is present as guidance, not executable runtime dependency', () => {
  const data = JSON.parse(fs.readFileSync(clinkPaymentSkillsKnowledgePath, 'utf8'));

  assert.equal(data.version, 1);
  assert.equal(data.knowledge_schema_version, 'knowledge.chunk.v2');
  assert.equal(data.source.type, 'clink_payment_skills_public_repos');
  assert.equal(data.boundary.default_runtime_execution, 'blocked');
  assert.equal(data.source.repositories.some((repo) => repo.id === 'openclaw_payment_skills'), true);
  assert.equal(data.source.repositories.some((repo) => repo.id === 'agentic_payment_skills'), true);
  assert.equal(data.documents.some((doc) => doc.source_repo === 'openclaw-payment-skills'), true);
  assert.equal(data.documents.some((doc) => doc.source_repo === 'agentic-payment-skills'), true);
  assert.equal(data.documents.some((doc) => doc.category === 'payment_skill_user_flow'), true);
  assert.equal(data.documents.some((doc) => doc.category === 'merchant_payment_integration'), true);
  assert.equal(data.documents.some((doc) => doc.category === 'agentic_cli_payment'), true);
  assert.equal(data.documents.some((doc) => doc.tags.includes('secret_boundary')), true);
  assert.equal(data.documents.some((doc) => doc.source_file.startsWith('vendor/')), false);
  assert.equal(data.documents.some((doc) => doc.source_file.startsWith('scripts/')), false);
  assert.equal(data.documents.some((doc) => doc.source_file.startsWith('hooks/')), false);
});

test('knowledge bundles have bounded unique v2 chunks', () => {
  const ids = new Set();
  const contentHashes = new Set();

  for (const filePath of [
    localKnowledgePath,
    clinkOfficialDocsPath,
    clinkSkillKnowledgePath,
    clinkPaymentSkillsKnowledgePath
  ]) {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    assert.equal(data.knowledge_schema_version, 'knowledge.chunk.v2', filePath);
    for (const doc of data.documents) {
      assert.equal(doc.chunk_schema_version, 'knowledge.chunk.v2', doc.id);
      assert.equal(String(doc.content || doc.answer_template || '').length <= 1800, true, doc.id);
      assert.equal(ids.has(doc.id), false, doc.id);
      assert.equal(contentHashes.has(doc.content_hash), false, doc.id);
      ids.add(doc.id);
      contentHashes.add(doc.content_hash);
    }
  }
});

test('local support knowledge documents use structured QA records', () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const nonQaRecords = data.documents
    .filter((doc) => doc.schema_version !== 'assistant.qa_record.v1')
    .map((doc) => doc.id);

  assert.deepEqual(nonQaRecords, []);
});

test('identity architecture knowledge marks the company HTTP contract as pending', () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const ragBoundary = data.documents.find(
    (doc) => doc.id === 'assistant-architecture-identity-scope-rag-boundary'
  );
  const loginForwarding = data.documents.find(
    (doc) => doc.id === 'assistant-customer-support-agent-login-forwarding-chain'
  );

  assert.match(ragBoundary.answer_template, /identity HTTP contract is pending/i);
  assert.match(ragBoundary.answer_template, /tenant, current merchant, and login person/i);
  assert.doesNotMatch(ragBoundary.answer_template, /opaque.*fingerprint/i);
  assert.doesNotMatch(loginForwarding.answer_template, /unscoped backend context/i);
  assert.match(loginForwarding.answer_template, /identity HTTP contract is pending/i);
  assert.match(loginForwarding.answer_template, /server-resolved identity/i);
  assert.doesNotMatch(
    `${ragBoundary.answer_template}\n${loginForwarding.answer_template}`,
    /approved internal identity service|approved internal user-info/
  );
});

test('local page guidance knowledge is stored as a structured QA record', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const record = data.documents.find((doc) => doc.id === 'clinkbill-page-guidance');

  assert.equal(record.schema_version, 'assistant.qa_record.v1');
  assert.equal(record.module, 'merchant_console');
  assert.equal(record.intent, 'page_guidance');
  assert.equal(record.question_variants.includes('我现在要干什么'), true);
  assert.equal(record.required_context.includes('page_context.visible_text'), true);
  assert.equal(record.safety_flags.includes('no_secret_collection'), true);
  assert.equal(record.citations[0].url, '/docs/clinkbill/assistant/page-guidance');
  assert.equal(record.eval_fixture_ids.includes('eval_page_guidance_getting_started'), true);

  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath],
    intent: 'page_guidance',
    message: '我现在要干什么 下一步',
    pageContext: {
      title: 'Home / Getting Started',
      product_area: 'Home',
      visible_section: 'getting-started',
      visible_text: 'Create API key, configure Webhooks, run first sandbox payment, then go live.'
    },
    limit: 3
  });

  assert.equal(docs[0].id, 'clinkbill-page-guidance');
  assert.equal(docs[0].schema_version, 'assistant.qa_record.v1');
  assert.match(docs[0].content, /API Key|Webhooks|sandbox|production/i);
});

test('current question outranks stale intent and profile boosts during knowledge retrieval', async () => {
  const docs = await retrieveKnowledge({
    intent: 'webhook_signature',
    intent_profile: {
      domain: 'webhook',
      goal: 'troubleshoot',
      state: 'validation_failure',
      scope: 'session',
      risk: 'routine'
    },
    message: '怎么通过api创建webhook',
    documents: [
      {
        id: 'webhook-signature',
        title: 'Webhook signature troubleshooting',
        tags: ['webhook', 'webhook_validation'],
        source: 'knowledge/payments-support.json',
        content: '401 signature validation failed'
      },
      {
        id: 'official-webhook-registration',
        title: 'Create webhook endpoint through API',
        tags: ['webhook', 'clink_official_docs'],
        source: 'official_clink_docs',
        question_variants: ['怎么通过 API 创建 webhook'],
        content: 'Create and register a webhook endpoint through the API.'
      }
    ],
    limit: 2
  });

  assert.equal(docs[0].id, 'official-webhook-registration');
});

test('retrieves pure Chinese QA records without English or page-context hints', async () => {
  const qaPath = writeTempKnowledge({
    documents: [
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_chinese_next_step',
        module: 'merchant_console',
        intent: 'page_guidance',
        question_variants: ['我现在要干什么', '现在该干什么'],
        answer_template: '先确认当前页面的下一步，再按安全边界继续。'
      }
    ]
  });

  const docs = await retrieveKnowledge({
    paths: [qaPath],
    intent: 'general_support',
    message: '我现在要干什么',
    limit: 3
  });

  assert.equal(docs[0]?.id, 'qa_chinese_next_step');
});

test('marks page-only cross-language candidates as ungrounded for model search', async () => {
  const docs = await retrieveKnowledge({
    paths: [
      localKnowledgePath,
      clinkOfficialDocsPath,
      clinkSkillKnowledgePath,
      clinkPaymentSkillsKnowledgePath
    ],
    message: '怎么提现',
    pageContext: {
      title: 'Developers',
      product_area: 'Developers',
      visible_text: 'API keys webhooks SDK'
    },
    limit: 6
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs.retrieval_meta.message_grounded_count, 0);
  assert.equal(docs.retrieval_meta.message_grounded, false);
});

test('keeps unscoped public knowledge readable for scoped requesters', async () => {
  const qaPath = writeTempKnowledge({
    documents: [
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_public_unscoped_doc',
        module: 'merchant_console',
        intent: 'page_guidance',
        question_variants: ['我现在要干什么', '现在该干什么'],
        answer_template: '公共知识不绑定租户，登录后的商户也应该能读到。'
      }
    ]
  });

  const docs = await retrieveKnowledge({
    paths: [qaPath],
    intent: 'page_guidance',
    message: '我现在要干什么',
    auth_context: {
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      scoped: true
    },
    limit: 3
  });

  assert.equal(docs[0]?.id, 'qa_public_unscoped_doc');
});

test('local product overview knowledge is stored as a structured QA record', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const record = data.documents.find((doc) => doc.id === 'clinkbill-product-overview');

  assert.equal(record.schema_version, 'assistant.qa_record.v1');
  assert.equal(record.module, 'merchant_console');
  assert.equal(record.intent, 'product_overview');
  assert.equal(record.question_variants.includes('clinkbill是干什么的'), true);
  assert.notEqual(record.identity_scope?.scoped, true);
  assert.equal(record.safety_flags.includes('no_account_specific_claims'), true);
  assert.equal(record.citations[0].url, '/docs/clinkbill/product/overview');
  assert.equal(record.eval_fixture_ids.includes('eval_product_overview_basic'), true);

  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath],
    intent: 'product_overview',
    message: 'clinkbill是干什么的 payment platform merchant console',
    pageContext: {
      title: 'Home / Getting Started',
      product_area: 'Home',
      visible_text: 'ClinkBill checkout payment sessions subscriptions refunds payouts webhooks API keys merchant console'
    },
    identity_scope: {
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      scoped: true
    },
    limit: 3
  });

  assert.equal(docs[0].id, 'clinkbill-product-overview');
  assert.equal(docs[0].schema_version, 'assistant.qa_record.v1');
  assert.equal(docs[0].source_kind, 'qa_record');
  assert.match(docs[0].content, /checkout|payment sessions|subscriptions|refunds|webhooks/i);
});

test('local invoice knowledge is stored as a structured QA record', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const record = data.documents.find((doc) => doc.id === 'invoice');

  assert.equal(record.schema_version, 'assistant.qa_record.v1');
  assert.equal(record.module, 'billing');
  assert.equal(record.intent, 'invoice');
  assert.equal(record.question_variants.includes('Can I get an invoice for my latest payment?'), true);
  assert.notEqual(record.identity_scope?.scoped, true);
  assert.equal(record.safety_flags.includes('no_tax_detail_mutation_without_company_support'), true);
  assert.equal(record.citations[0].url, '/docs/clinkbill/billing/invoices');
  assert.equal(record.eval_fixture_ids.includes('invoice-answer'), true);

  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath],
    intent: 'invoice',
    message: 'Can I get an invoice or receipt for my latest payment?',
    pageContext: {
      title: 'Customer billing detail',
      product_area: 'billing',
      visible_text: 'Latest invoice issued. Receipt and invoice actions are visible.'
    },
    identity_scope: {
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      scoped: true
    },
    limit: 3
  });

  assert.equal(docs[0].id, 'invoice');
  assert.equal(docs[0].schema_version, 'assistant.qa_record.v1');
  assert.equal(docs[0].source_kind, 'qa_record');
  assert.match(docs[0].content, /invoice|receipt|tax details|human/i);
});

test('local charge explanation knowledge is stored as a structured QA record', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const record = data.documents.find((doc) => doc.id === 'charge-explanation');

  assert.equal(record.schema_version, 'assistant.qa_record.v1');
  assert.equal(record.module, 'billing');
  assert.equal(record.intent, 'billing_charge');
  assert.equal(record.question_variants.includes('Why was I charged?'), true);
  assert.notEqual(record.identity_scope?.scoped, true);
  assert.equal(record.safety_flags.includes('no_account_specific_claims_without_tool_result'), true);
  assert.equal(record.citations[0].url, '/docs/clinkbill/billing/charges');
  assert.equal(record.eval_fixture_ids.includes('billing-charge-answer'), true);

  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath],
    intent: 'billing_charge',
    message: 'Why was I charged for a subscription renewal or usage based charge?',
    pageContext: {
      title: 'Customer billing detail',
      product_area: 'billing',
      visible_text: 'Subscription renewal add-on usage based charge retry failed payment'
    },
    identity_scope: {
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      scoped: true
    },
    limit: 3
  });

  assert.equal(docs[0].id, 'charge-explanation');
  assert.equal(docs[0].schema_version, 'assistant.qa_record.v1');
  assert.equal(docs[0].source_kind, 'qa_record');
  assert.match(docs[0].content, /recurring plan renewal|usage-based charge|billing lookup/i);
});

test('trust and security FAQ records omit textual Clink docs source lines', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const records = data.documents.filter((doc) => doc.module === 'trust_and_security_faq');

  assert.equal(records.length, 13);
  assert.deepEqual(
    records.flatMap((record) => record.eval_fixture_ids ?? []).filter((id) => /^N\d+$/.test(id)).sort(),
    Array.from({ length: 13 }, (_, index) => `N${index + 36}`)
  );
  for (const record of records) {
    assert.equal(record.schema_version, 'assistant.qa_record.v1');
    assert.equal(record.source_kind, 'curated_internal_faq');
    assert.match(record.url, /^\/docs\/clinkbill\/support\/trust-security-faq\//);
    assert.doesNotMatch(record.answer_template, TEXTUAL_SOURCE_LINE_RE);
    assert.equal(record.safety_flags.includes('no_extra_legal_or_compliance_inference'), true);
  }

  for (const [message, expectedId] of [
    ['Clink 是否拥有支付牌照？', 'clink-trust-payment-license'],
    ['Webhook 如何保证真实性和可靠性？', 'clink-trust-webhook-authenticity-reliability'],
    ['Clink支持哪些支付方式和币种', 'clink-trust-payment-methods-currencies'],
    ['Clink 在支付链路中是什么角色？', 'clink-trust-payment-chain-role']
  ]) {
    const docs = await retrieveKnowledge({
      paths: [localKnowledgePath],
      intent: 'docs_qa',
      message,
      limit: 3
    });

    assert.equal(docs[0]?.id, expectedId);
    assert.equal(docs[0].source_kind, 'curated_internal_faq');
    assert.doesNotMatch(docs[0].content, TEXTUAL_SOURCE_LINE_RE);
  }
});

test('developer integration FAQ records omit textual Clink docs source lines', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const records = data.documents.filter((doc) => doc.module === 'developer_integration_faq');

  assert.equal(records.length, 12);
  assert.deepEqual(
    records.flatMap((record) => record.eval_fixture_ids ?? []).filter((id) => /^N\d+$/.test(id)).sort(),
    Array.from({ length: 12 }, (_, index) => `N${index + 49}`)
  );
  for (const record of records) {
    assert.equal(record.schema_version, 'assistant.qa_record.v1');
    assert.equal(record.source_kind, 'curated_internal_integration_faq');
    assert.equal(record.chunk_count, 1);
    assert.match(record.url, /^\/docs\/clinkbill\/internal\/developer-faq\//);
    assert.doesNotMatch(record.answer_template, TEXTUAL_SOURCE_LINE_RE);
    assert.equal(record.safety_flags.includes('cite_curated_integration_faq'), true);
    assert.equal(record.safety_flags.includes('no_extra_api_or_channel_inference'), true);
  }

  for (const [message, expectedId] of [
    ['如何准确判断支付是否成功？', 'clink-dev-payment-success-determination'],
    ['支付、退款、拒付和订阅分别会发送哪些 Webhook？', 'clink-dev-webhook-event-map'],
    ['自动续费如何扣款和重试？', 'clink-dev-auto-renewal-retries'],
    ['Apple Pay、Google Pay 或其他钱包按钮为什么不展示或无法拉起？', 'clink-dev-wallet-button-not-shown'],
    ['币种、Adaptive Pricing 和换汇如何工作？', 'clink-dev-currency-adaptive-pricing-fx'],
    ['customerId、referenceCustomerId、邮箱、merchantReferenceId 和 metadata 应该怎么用？', 'clink-dev-customer-reference-metadata']
  ]) {
    const docs = await retrieveKnowledge({
      paths: [localKnowledgePath],
      intent: 'docs_qa',
      message,
      limit: 3
    });

    assert.equal(docs[0]?.id, expectedId);
    assert.equal(docs[0].source_kind, 'curated_internal_integration_faq');
    assert.doesNotMatch(docs[0].content, TEXTUAL_SOURCE_LINE_RE);
  }
});

test('merchant support FAQ records omit textual Clink docs source lines', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const records = data.documents.filter((doc) => doc.module === 'merchant_support_faq');

  assert.equal(records.length, 34);
  assert.deepEqual(
    records.flatMap((record) => record.eval_fixture_ids ?? []).filter((id) => /^N\d+$/.test(id)).sort(),
    Array.from({ length: 34 }, (_, index) => `N${String(index + 2).padStart(2, '0')}`)
  );
  for (const record of records) {
    assert.equal(record.schema_version, 'assistant.qa_record.v1');
    assert.equal(record.source, 'curated_merchant_support_faq');
    assert.equal(record.source_kind, 'curated_internal_integration_faq');
    assert.equal(record.chunk_count, 1);
    assert.match(record.url, /^\/docs\/clinkbill\/internal\/merchant-support-faq\//);
    assert.doesNotMatch(record.answer_template, TEXTUAL_SOURCE_LINE_RE);
    assert.equal(record.safety_flags.includes('cite_curated_integration_faq'), true);
    assert.equal(record.safety_flags.includes('no_execution_authority'), true);
  }

  for (const [message, expectedId] of [
    ['我管理了多个商户，怎么确认或切换当前正在操作的商户？', 'clink-merchant-current-merchant-switching'],
    ['Secret Key 在 Dashboard 哪里初始化？为什么第一次显示时就要保存？', 'clink-api-key-secret-initialization'],
    ['创建 Checkout Session 时，什么时候传 productId 和 priceId，什么时候传 priceDataList？', 'clink-checkout-productid-priceid-pricedatalist'],
    ['消费者已经跳回 successUrl，我可以马上发货并把订单标记为成功吗？', 'clink-success-url-not-payment-authority'],
    ['服务端应该怎么用 X-Clink-Timestamp、X-Clink-Signature 和原始请求体验签？', 'clink-webhook-signature-raw-body'],
    ['订阅里的 Incomplete、Trialing、Active、Past Due 和 Canceled 分别是什么意思？', 'clink-subscription-status-meanings']
  ]) {
    const docs = await retrieveKnowledge({
      paths: [localKnowledgePath],
      intent: 'docs_qa',
      message,
      limit: 3
    });

	    assert.equal(docs[0]?.id, expectedId);
	    assert.equal(docs[0].mount_id, 'payments-support');
	    assert.equal(docs[0].source_kind, 'curated_internal_integration_faq');
	    assert.doesNotMatch(docs[0].content, TEXTUAL_SOURCE_LINE_RE);
	  }
});

test('SourceCode/pay architecture records omit textual Clink docs source lines', async () => {
  const data = JSON.parse(fs.readFileSync(localKnowledgePath, 'utf8'));
  const records = data.documents.filter((doc) => doc.module === 'payment_architecture_internal');

  assert.equal(records.length, 8);
  assert.equal(data.index.documents, data.documents.length);
  for (const record of records) {
    assert.equal(record.schema_version, 'assistant.qa_record.v1');
    assert.equal(record.source_kind, 'curated_internal_architecture');
    assert.equal(record.chunk_count, 1);
    assert.match(record.url, /^\/docs\/clinkbill\/internal\/pay-architecture\//);
    assert.doesNotMatch(record.answer_template, TEXTUAL_SOURCE_LINE_RE);
    assert.equal(record.safety_flags.includes('do_not_expose_internal_source_paths'), true);
    assert.doesNotMatch(record.answer_template, /\/root\/logbot\//);
  }

  for (const [message, expectedId] of [
    ['Clink 的支付架构、UCP/OMS、渠道接入、商户隔离、API 鉴权、Webhook 和支付流程都告诉我', 'clink-pay-architecture-overview'],
    ['RemoteOmsOrderService 和 RemoteOmsChannelService 分别是什么？', 'clink-pay-ucp-oms-boundary'],
    ['ApiKeyAuthFilter 里 X-Signature 怎么校验？', 'clink-pay-api-authentication'],
    ['payment_execution_detail 是什么？', 'clink-pay-channel-routing-execution'],
    ['PlusTenantLineHandler 和 MerchantLineHandler 做什么？', 'clink-pay-merchant-isolation']
  ]) {
    const docs = await retrieveKnowledge({
      paths: [localKnowledgePath],
      intent: 'docs_qa',
      message,
      limit: 3
    });

    assert.equal(docs[0]?.id, expectedId);
    assert.equal(docs[0].source_kind, 'curated_internal_architecture');
    assert.doesNotMatch(docs[0].content, TEXTUAL_SOURCE_LINE_RE);
    assert.doesNotMatch(docs[0].content, /\/root\/logbot\//);
  }
});

test('retrieves cited official Clink docs alongside local package knowledge', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'docs_qa',
    message: 'Clink API 文档里 create checkout session 怎么用？',
    pageContext: {
      title: 'Developers / API Reference',
      product_area: 'Developers',
      visible_text: 'Checkout session integration docs'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs.some((doc) => doc.source === 'official_clink_docs'), true);
  assert.equal(docs.some((doc) => doc.url?.startsWith('https://docs.clinkbill.com/')), true);
  assert.equal(docs.some((doc) => /checkout session|createCheckoutSession/i.test(doc.content)), true);
});

test('prioritizes official webhook docs for Clink signature troubleshooting', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'webhook_signature',
    message: 'Webhook 验签失败，X-Clink-Signature 怎么算？',
    pageContext: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_text: 'Webhook SIGNATURE_INVALID X-Clink-Timestamp X-Clink-Signature HMAC'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].tags.includes('webhook'), true);
  assert.equal(docs.some((doc) => /X-Clink-Timestamp|X-Clink-Signature|HMAC SHA-256/i.test(doc.content)), true);
});

test('retrieves OpenAPI endpoint summaries for exact API questions', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'docs_qa',
    message: 'POST /checkout/session 创建 checkout session 需要什么？',
    pageContext: {
      title: 'API Reference',
      product_area: 'Developers',
      visible_text: 'Create Checkout Session'
    },
    limit: 3
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source_kind, 'openapi');
  assert.equal(docs[0].method, 'POST');
  assert.equal(docs[0].path, '/checkout/session');
  assert.equal(docs[0].url, 'https://docs.clinkbill.com/api-reference/create-checkout-session');
});

test('retrieves exact OpenAPI operation and expanded request fields', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'docs_qa',
    message: 'POST /checkout/session 创建 checkout session 需要哪些字段？',
    pageContext: {
      title: 'API Reference',
      product_area: 'Developers',
      visible_text: 'Create Checkout Session fields productId priceId successUrl cancelUrl'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source_kind, 'openapi');
  assert.equal(docs[0].method, 'POST');
  assert.equal(docs[0].path, '/checkout/session');
  assert.equal(docs.retrieval_meta.exact_api_operation_found, true);
  assert.equal(docs.some((doc) => (
    doc.path === '/checkout/session'
    && doc.openapi_section === 'request'
    && /successUrl|cancelUrl|customerEmail|referenceCustomerId/i.test(doc.content)
  )), true);
});

test('uses the localized current API page to resolve exact OpenAPI facts from a natural-language question', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'docs_qa',
    message: '查询优惠券促销码列表需要哪些参数，响应是什么？',
    pageContext: {
      url: 'https://docs.clinkbill.com/cn/api-reference/endpoint/list-promotion-codes-by-coupon',
      title: '查询优惠券促销码列表',
      product_area: 'API 文档',
      visible_section: 'Promotion Code',
      visible_text: '授权、请求头、路径参数和响应'
    },
    limit: 6
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source_kind, 'openapi');
  assert.equal(docs[0].method, 'GET');
  assert.equal(docs[0].path, '/promotion-code/coupon/{couponId}');
  assert.equal(docs.retrieval_meta.exact_api_operation_found, true);
  assert.equal(docs.some((doc) => (
    doc.path === '/promotion-code/coupon/{couponId}'
    && /X-Timestamp.*couponId|couponId.*X-Timestamp/is.test(doc.content)
  )), true);
  assert.equal(docs.some((doc) => (
    doc.path === '/promotion-code/coupon/{couponId}'
    && doc.openapi_section === 'response'
    && /Status 200.*body\.data.*ApiPromotionCodeInfoResponse/is.test(doc.content)
  )), true);
});

test('retrieves exact Clink API topics across refund, subscription, clocks, catalog, payout, and agent payments', async () => {
  const cases = [
    {
      message: 'POST /refund create refund refundMerchantOrderId idempotency 怎么用？',
      expected: { path: '/refund', method: 'POST', category: 'refund' }
    },
    {
      message: 'POST /subscription create subscription payment instrument first payment 怎么用？',
      expected: { path: '/subscription', method: 'POST', category: 'subscription' }
    },
    {
      message: 'POST /subscription/test-clocks create test clock 怎么用？',
      expected: { path: '/subscription/test-clocks', method: 'POST', category: 'subscription' }
    },
    {
      message: 'POST /product create product with price configurations 怎么用？',
      expected: { path: '/product', method: 'POST', category: 'catalog' }
    },
    {
      message: 'POST /price create price for product 怎么用？',
      expected: { path: '/price', method: 'POST', category: 'catalog' }
    },
    {
      message: 'POST /coupon create coupon promotion codes 怎么用？',
      expected: { path: '/coupon', method: 'POST', category: 'catalog' }
    },
    {
      message: 'Payout 文档 payout timing bank account setup 在讲什么？',
      expected: { url: 'https://docs.clinkbill.com/finance/payout', category: 'finance' }
    },
    {
      message: 'POST /order/payment-session create agent payment session 怎么用？',
      expected: { path: '/order/payment-session', method: 'POST', category: 'agent_payment_session' }
    }
  ];

  for (const item of cases) {
    const docs = await retrieveKnowledge({
      paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
      intent: 'docs_qa',
      message: item.message,
      pageContext: {
        title: 'Clink API Reference',
        product_area: 'Developers',
        visible_text: item.message
      },
      limit: 5
    });

    assert.equal(docs.length > 0, true, item.message);
    const hit = docs[0];
    if (item.expected.path) assert.equal(hit.path, item.expected.path, item.message);
    if (item.expected.method) assert.equal(hit.method, item.expected.method, item.message);
    if (item.expected.url) assert.equal(hit.url, item.expected.url, item.message);
    assert.equal(hit.category, item.expected.category, item.message);
    assert.equal(hit.source, 'official_clink_docs', item.message);
  }
});

test('semantic API questions recall real operations without inventing missing ones', async () => {
  const paths = [
    localKnowledgePath,
    clinkOfficialDocsPath,
    clinkSkillKnowledgePath,
    clinkPaymentSkillsKnowledgePath
  ];
  const refundDocs = await retrieveKnowledge({
    paths,
    message: '退款 API 怎么用？',
    pageContext: {
      title: 'Developers',
      product_area: 'Developers'
    }
  });
  const webhookDocs = await retrieveKnowledge({
    paths,
    message: '怎么通过 API 创建 webhook',
    pageContext: {
      title: 'Developers / Webhooks',
      product_area: 'Developers'
    }
  });

  assert.equal(refundDocs.slice(0, 3).some((doc) => (
    doc.source_kind === 'openapi'
    && doc.method === 'POST'
    && doc.path === '/refund'
  )), true);
  assert.equal(refundDocs.retrieval_meta.context_chars <= 6000, true);
  assert.equal(refundDocs.length <= 6, true);
  assert.equal(webhookDocs.retrieval_meta.api_operation_query, true);
  assert.equal(webhookDocs.retrieval_meta.exact_api_operation_found, false);
  assert.equal(webhookDocs.retrieval_meta.api_operation_found, true);
  assert.equal(webhookDocs.slice(0, 3).some((doc) => (
    doc.source_kind === 'openapi'
    && doc.method === 'POST'
    && doc.path === '/webhook/endpoints'
  )), true);
});

test('conceptual API questions reject weak OpenAPI overlap and retain FAQ plus official evidence', async () => {
  const docs = await retrieveKnowledge({
    paths: [
      localKnowledgePath,
      clinkOfficialDocsPath,
      clinkSkillKnowledgePath,
      clinkPaymentSkillsKnowledgePath
    ],
    message: 'Publishable Key 能调用哪些前端接口？',
    limit: 6
  });
  const combinedContent = docs.map((doc) => doc.content).join('\n');

  assert.equal(docs[0].id, 'clink-publishable-secret-key-boundary');
  assert.equal(docs.some((doc) => (
    doc.source_kind === 'openapi' && doc.path === '/product/{id}'
  )), false);
  assert.equal(docs.some((doc) => doc.canonical_id === 'docs-integration'), true);
  assert.match(combinedContent, /\/api\/sdk\/bootstrap/);
  assert.match(combinedContent, /\/api\/checkout\/session\/verify-merchant/);
  assert.equal(docs.retrieval_meta.adjacent_count > 0, true);
  assert.equal(docs.retrieval_meta.complementary_evidence_count > 0, true);
});

test('official guide hits add the adjacent answer block and a FAQ companion without changing top1', async () => {
  const docs = await retrieveKnowledge({
    paths: [
      localKnowledgePath,
      clinkOfficialDocsPath,
      clinkSkillKnowledgePath,
      clinkPaymentSkillsKnowledgePath
    ],
    message: 'Which two client-side SDK endpoints can a Publishable Key reach?',
    limit: 6
  });

  assert.equal(docs[0].id, 'docs-integration-1');
  assert.deepEqual(
    docs
      .filter((doc) => doc.canonical_id === 'docs-integration')
      .map((doc) => doc.id)
      .slice(0, 2),
    ['docs-integration-1', 'docs-integration-2']
  );
  assert.equal(docs.some((doc) => (
    doc.source_kind === 'curated_internal_integration_faq'
  )), true);
  assert.equal(docs.retrieval_meta.adjacent_count > 0, true);
  assert.equal(docs.retrieval_meta.complementary_evidence_count > 0, true);
});

test('retrieves root, SDK, JavaScript SDK, and CLI seed docs from official docs bundle', async () => {
  const cases = [
    {
      message: 'Clink 文档首页 Quickstart Integration API References Core Resources Financial Info 在讲什么？',
      expectedUrl: 'https://docs.clinkbill.com'
    },
    {
      message: 'TypeScript SDK ClinkPayClient server-side secret API key createCheckoutSession 怎么用？',
      expectedUrl: 'https://docs.clinkbill.com/api-reference/SDK'
    },
    {
      message: 'JavaScript SDK publishable key embedded checkout redirectToCheckout fetchSession 怎么用？',
      expectedUrl: 'https://docs.clinkbill.com/api-reference/javascript_sdk'
    },
    {
      message: 'clink-cli wallet init card binding-link pay refund risk-rule customer-api-key 怎么用？',
      expectedUrl: 'https://docs.clinkbill.com/api-reference/clink_cli'
    }
  ];

  for (const item of cases) {
    const docs = await retrieveKnowledge({
      paths: [clinkOfficialDocsPath],
      intent: 'docs_qa',
      message: item.message,
      pageContext: {
        title: 'Clink documentation',
        product_area: 'Developers',
        visible_text: item.message
      },
      limit: 5
    });

    assert.equal(docs.some((doc) => doc.url === item.expectedUrl), true, item.expectedUrl);
  }
});

test('keeps broad cross-language word overlap weak so the model can search again', async () => {
  const docs = await retrieveKnowledge({
    paths: [
      localKnowledgePath,
      clinkOfficialDocsPath,
      clinkSkillKnowledgePath,
      clinkPaymentSkillsKnowledgePath
    ],
    message: '怎么用 AI Agent 接入',
    pageContext: {
      title: '主页 - Clink',
      product_area: 'Dashboard',
      visible_section: 'analytics'
    }
  });

  assert.equal(docs.retrieval_meta.message_grounded, true);
  assert.equal(docs.retrieval_meta.strong_message_grounded_count, 0);
  assert.equal(docs.retrieval_meta.strong_message_grounded, false);
});

test('preserves precise multi-term Skill title matches across mixed-language questions', async () => {
  const cases = [
    {
      message: 'payment execution skill 怎么理解',
      expectedId: 'skill-references-generic-agent-integration-md-payment-execution'
    },
    {
      message: 'payment skill merchant integration boundaries',
      expectedId: 'agentic_payment_skills-skill-md-merchant-integration'
    }
  ];

  for (const item of cases) {
    const docs = await retrieveKnowledge({
      paths: [
        localKnowledgePath,
        clinkOfficialDocsPath,
        clinkSkillKnowledgePath,
        clinkPaymentSkillsKnowledgePath
      ],
      message: item.message,
      pageContext: {},
      limit: 6
    });

    assert.equal(docs[0].id, item.expectedId, item.message);
  }
});

test('retrieves skill-derived operator guidance for CLI and secret workflow questions', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'docs_qa',
    message: 'clink-integ-cli webhook endpoint ensure 后 CLINK_WEBHOOK_SIGNING_KEY 怎么同步？',
    pageContext: {
      title: 'Clink integration operator plan',
      product_area: 'Developers',
      visible_text: 'webhook endpoint ensure secret sync restart'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs.some((doc) => doc.source === 'clink_integ_skills'), true);
  assert.equal(docs.some((doc) => doc.tags.includes('secret_boundary')), true);
  assert.equal(docs.some((doc) => /CLINK_WEBHOOK_SIGNING_KEY|webhook endpoint ensure|restart/i.test(doc.content)), true);
});

test('retrieves skill-derived payment handoff contract guidance', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath],
    intent: 'docs_qa',
    message: 'generic agent payment handoff contract confirm_tool confirm_args 怎么写？',
    pageContext: {
      title: 'Generic agent payment handoff',
      product_area: 'Developers',
      visible_text: 'payment handoff confirm_tool confirm_args'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source, 'clink_integ_skills');
  assert.equal(docs[0].category, 'payment_handoff_contract');
  assert.match(docs[0].content, /confirm_tool|payment handoff/i);
});

test('retrieves OpenClaw payment skill user guidance without granting execution authority', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath, clinkPaymentSkillsKnowledgePath],
    intent: 'docs_qa',
    message: 'OpenClaw payment skill 怎么绑定支付方式 开启自动充值 查询退款状态和风控规则？',
    pageContext: {
      title: 'OpenClaw Payment Skills',
      product_area: 'Developers',
      visible_text: 'wallet setup payment method binding auto top-up refund status risk rules'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source, 'clink_payment_skills');
  assert.equal(docs[0].source_repo, 'openclaw-payment-skills');
  assert.equal(docs.some((doc) => doc.category === 'payment_skill_user_flow'), true);
  assert.equal(docs.some((doc) => /payment method|auto top-up|refund|risk rules|支付方式|自动充值|退款|风控/i.test(doc.content)), true);
});

test('retrieves payment skill merchant integration boundaries', async () => {
  const docs = await retrieveKnowledge({
    paths: [localKnowledgePath, clinkOfficialDocsPath, clinkSkillKnowledgePath, clinkPaymentSkillsKnowledgePath],
    intent: 'docs_qa',
    message: 'merchant_integration pre_check_account clink_pay DIRECT_SEND WAIT_FOR_WEBHOOK 402 sessionId 怎么接？',
    pageContext: {
      title: 'Merchant payment integration',
      product_area: 'Developers',
      visible_text: 'merchant_integration pre_check_account clink_pay DIRECT_SEND WAIT_FOR_WEBHOOK 402 sessionId'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source, 'clink_payment_skills');
  assert.equal(docs.some((doc) => (
    /merchant integration/i.test(`${doc.title} ${doc.content}`)
    || /merchant_integration/i.test(doc.content)
  )), true);
  assert.equal(docs.some((doc) => /pre_check_account|clink_pay|merchant_integration|sessionId/i.test(doc.content)), true);
});

test('retrieves payment skill async completion boundaries', async () => {
  const docs = await retrieveKnowledge({
    paths: [clinkPaymentSkillsKnowledgePath],
    intent: 'docs_qa',
    message: 'webhookAvailable DIRECT_SEND_POLL_REQUIRED WAIT_FOR_WEBHOOK payment_method.added 3DS events poll 不要猜完成状态',
    pageContext: {
      title: 'Payment skill async completion',
      product_area: 'Developers',
      visible_text: 'webhookAvailable DIRECT_SEND_POLL_REQUIRED WAIT_FOR_WEBHOOK payment_method.added 3DS events poll'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source, 'clink_payment_skills');
  assert.equal(docs.some((doc) => doc.category === 'async_payment_completion'), true);
  assert.equal(docs.some((doc) => /DIRECT_?SEND_?POLL_?REQUIRED|WAIT_?FOR_?WEBHOOK|payment_method\.added|3DS|events poll/i.test(doc.content)), true);
});

test('prioritizes exact payment-skill constants over broad merchant integration overviews', async () => {
  const waitDocs = await retrieveKnowledge({
    paths: [clinkPaymentSkillsKnowledgePath],
    intent: 'docs_qa',
    message: 'WAIT_FOR_WEBHOOK_WHEN_AVAILABLE 和 webhookAvailable=false 怎么处理？',
    pageContext: {
      title: 'Payment skill async completion',
      product_area: 'Developers',
      visible_text: 'WAIT_FOR_WEBHOOK webhookAvailable false poll fallback'
    },
    limit: 3
  });
  const amountDocs = await retrieveKnowledge({
    paths: [clinkPaymentSkillsKnowledgePath],
    intent: 'docs_qa',
    message: '如果用户明确给了充值金额，和 merchant default 不一致怎么办？',
    pageContext: {
      title: 'Payment skill amount selection',
      product_area: 'Developers',
      visible_text: 'merchant default defaultAmount amount selection user override'
    },
    limit: 3
  });

  assert.equal(waitDocs[0].source, 'clink_payment_skills');
  assert.match(
    `${waitDocs[0].title}\n${waitDocs[0].content}`,
    /WAIT_FOR_WEBHOOK|webhookAvailable|poll fallback|轮询兜底/i
  );
  assert.equal(amountDocs[0].source, 'clink_payment_skills');
  assert.match(amountDocs[0].content, /defaultAmount|merchant default|用户.*金额|Amount Selection|金额选择/i);
});

test('retrieves agentic payment skill CLI and VIC boundaries as background guidance', async () => {
  const docs = await retrieveKnowledge({
    paths: [clinkPaymentSkillsKnowledgePath],
    intent: 'docs_qa',
    message: 'agentic-payment-skills clink-cli VIC Visa Passkey purchase instruction sign-url instruction create 怎么处理？',
    pageContext: {
      title: 'Agentic payment skill',
      product_area: 'Developers',
      visible_text: 'clink-cli VIC Visa Passkey purchase instruction sign-url instruction create'
    },
    limit: 5
  });

  assert.equal(docs.length > 0, true);
  assert.equal(docs[0].source, 'clink_payment_skills');
  assert.equal(docs[0].source_repo, 'agentic-payment-skills');
  assert.equal(docs[0].category, 'agentic_cli_payment');
  assert.match(docs[0].content, /clink-cli|VIC|Visa|Passkey|instruction/i);
});

test('retrieves structured QA records through the existing knowledge port', async () => {
  const qaPath = writeTempKnowledge({
    version: 1,
    documents: [
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_checkout_session_setup',
        module: 'checkout',
        intent: 'docs_qa',
        question_variants: [
          'How do I create a checkout session?',
          'checkout session setup'
        ],
        answer_template: 'Create checkout sessions from the backend with POST /checkout/session and keep Secret Keys server-side.',
        citations: [
          {
            id: 'clink_checkout_session',
            title: 'Create Checkout Session',
            url: 'https://docs.clinkbill.com/api-reference/endpoint/create-checkout-session'
          }
        ],
        required_context: ['page_context.product_area'],
        safety_flags: ['no_secret_collection', 'backend_only_secret_key'],
        escalation_policy: {
          handoff_on: ['missing_backend_context']
        },
        freshness: {
          version: '2026-07-03'
        },
        eval_fixture_ids: ['eval_checkout_session_docs']
      }
    ]
  });

  const docs = await retrieveKnowledge({
    paths: [qaPath],
    intent: 'docs_qa',
    message: 'checkout session setup POST /checkout/session',
    pageContext: {
      title: 'Checkout integration',
      product_area: 'Developers',
      visible_text: 'checkout session setup'
    },
    limit: 3
  });

  assert.equal(docs.length, 1);
  assert.equal(docs[0].schema_version, 'assistant.qa_record.v1');
  assert.equal(docs[0].id, 'qa_checkout_session_setup');
  assert.equal(docs[0].module, 'checkout');
  assert.equal(docs[0].content, 'Create checkout sessions from the backend with POST /checkout/session and keep Secret Keys server-side.');
  assert.deepEqual(docs[0].question_variants, [
    'How do I create a checkout session?',
    'checkout session setup'
  ]);
  assert.equal(docs[0].citations[0].url, 'https://docs.clinkbill.com/api-reference/endpoint/create-checkout-session');
  assert.deepEqual(docs[0].eval_fixture_ids, ['eval_checkout_session_docs']);
});

test('filters scoped QA records before ranking or prompt assembly', async () => {
  const qaPath = writeTempKnowledge({
    version: 1,
    documents: [
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_private_own_person',
        module: 'balance',
        intent: 'docs_qa',
        question_variants: ['private settlement exception'],
        answer_template: 'Own scoped settlement exception record.',
        identity_scope: {
          tenant_id: 'tnt_clinkpay',
          merchant_id: 'mch_demo',
          person_id: 'person_ops',
          scoped: true
        }
      },
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_private_other_person',
        module: 'balance',
        intent: 'docs_qa',
        question_variants: ['private settlement exception'],
        answer_template: 'Other person settlement exception record.',
        identity_scope: {
          tenant_id: 'tnt_clinkpay',
          merchant_id: 'mch_demo',
          person_id: 'person_finance',
          scoped: true
        }
      },
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_private_other_tenant',
        module: 'balance',
        intent: 'docs_qa',
        question_variants: ['private settlement exception'],
        answer_template: 'Other tenant settlement exception record.',
        identity_scope: {
          tenant_id: 'tnt_other',
          merchant_id: 'mch_other',
          person_id: 'person_other',
          scoped: true
        }
      },
      {
        schema_version: 'assistant.qa_record.v1',
        id: 'qa_public_balance_definition',
        module: 'balance',
        intent: 'docs_qa',
        question_variants: ['private settlement exception'],
        answer_template: 'Public balance definition record.'
      }
    ]
  });

  const docs = await retrieveKnowledge({
    paths: [qaPath],
    intent: 'docs_qa',
    message: 'private settlement exception balance',
    identity_scope: {
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      scoped: true
    },
    limit: 10
  });
  const ids = docs.map((doc) => doc.id);

  assert.equal(ids.includes('qa_private_own_person'), true);
  assert.equal(ids.includes('qa_public_balance_definition'), true);
  assert.equal(ids.includes('qa_private_other_person'), false);
  assert.equal(ids.includes('qa_private_other_tenant'), false);
});

test('invisible knowledge cannot change visible dedupe, scores, or ordering', async () => {
  const publicDocuments = [
    {
      id: 'public_exact',
      title: 'Settlement timing reference',
      content: 'Settlement timing reference for visible merchant support.',
      keywords: ['settlement', 'timing', 'reference']
    },
    {
      id: 'public_secondary',
      title: 'Settlement schedule overview',
      content: 'Settlement schedule overview for visible merchant support.',
      keywords: ['settlement', 'schedule', 'overview']
    }
  ];
  const privateScope = {
    tenant_id: 'tnt_other',
    merchant_id: 'mch_other',
    person_id: 'person_other',
    scoped: true
  };
  const requesterScope = {
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  };
  const baselinePath = writeTempKnowledge({
    documents: publicDocuments
  });
  const pollutedPath = writeTempKnowledge({
    documents: [
      {
        id: 'private_same_content',
        title: 'Private settlement timing reference',
        content: publicDocuments[0].content,
        keywords: ['settlement', 'timing', 'reference'],
        identity_scope: privateScope
      },
      ...Array.from({ length: 30 }, (_, index) => ({
        id: `private_noise_${index}`,
        title: `Private settlement timing noise ${index}`,
        content: `Private settlement timing reference noise ${index}.`,
        keywords: ['settlement', 'timing', 'reference', `noise-${index}`],
        identity_scope: privateScope
      })),
      ...publicDocuments
    ]
  });

  const [baseline, polluted] = await Promise.all([
    retrieveKnowledge({
      paths: [baselinePath],
      message: 'settlement timing reference',
      identity_scope: requesterScope
    }),
    retrieveKnowledge({
      paths: [pollutedPath],
      message: 'settlement timing reference',
      identity_scope: requesterScope
    })
  ]);

  assert.deepEqual(
    polluted.map((doc) => doc.id),
    baseline.map((doc) => doc.id)
  );
  assert.deepEqual(
    polluted.map((doc) => doc.retrieval_score),
    baseline.map((doc) => doc.retrieval_score)
  );
});

test('reported knowledge budget covers the provider-serialized knowledge array', async () => {
  const docs = await retrieveKnowledge({
    paths: [
      localKnowledgePath,
      clinkOfficialDocsPath,
      clinkSkillKnowledgePath,
      clinkPaymentSkillsKnowledgePath
    ],
    message: 'POST /checkout/session 创建 checkout session 需要哪些字段和响应示例？',
    pageContext: {
      title: 'API Reference',
      product_area: 'Developers',
      visible_text: 'Create Checkout Session fields response examples'
    }
  });
  const providerInput = JSON.parse(buildProviderInput({
    config: {
      assistant: {
        product: 'ClinkBill',
        knowledgeBase: 'ClinkBill',
        confidenceThreshold: 0.68
      },
      modelGateway: {
        structuredOutput: true
      }
    },
    query: {
      message: 'POST /checkout/session 创建 checkout session 需要哪些字段和响应示例？',
      page_context: {},
      conversation: {},
      conversation_memory: {}
    },
    grounding: {
      response_language: 'zh-CN',
      detection: {
        intent: 'general_support',
        confidence: 0.9
      },
      intent_profile: {},
      response_strategy: {},
      knowledge: docs,
      knowledge_retrieval: docs.retrieval_meta,
      billing: {
        source: 'test',
        customer: {
          verified: false
        }
      },
      handoff: false
    }
  }));
  const serializedChars = JSON.stringify(providerInput.knowledge).length;

  assert.equal(serializedChars <= 6_000, true);
  assert.equal(docs.retrieval_meta.context_chars >= serializedChars, true);
});

function writeTempKnowledge(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-qa-knowledge-'));
  const filePath = path.join(dir, 'knowledge.json');
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return filePath;
}
