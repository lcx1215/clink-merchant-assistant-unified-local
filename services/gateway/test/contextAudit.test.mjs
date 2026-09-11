import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import { normalizeAssistantQuery } from '../src/agent/assistantFlow.mjs';
import { buildContextCardsEnvelope } from '../src/agent/contextCards.mjs';
import { buildContextAudit } from '../src/agent/contextAudit.mjs';
import { loadConfig } from '../src/config.mjs';
import { buildProviderInput } from '../src/runtime/modelProviders/common.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const config = loadConfig({
  WORKSPACE_ROOT: workspaceRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_ENGINE: 'local',
  ASSISTANT_KNOWLEDGE_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_MODE: 'system-full',
  ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'true'
});

test('assistant response includes context audit without echoing full visible text', async () => {
  const orchestrator = createOrchestrator(config);
  const answer = await orchestrator.askAssistant({
    user: { email: 'operator@example.com' },
    page_context: {
      title: 'Developers / Webhooks',
      product_area: 'Developers',
      visible_section: 'dev-tab-panel:webhooks',
      scroll_percent: 42,
      visible_text: 'Webhook 401 SIGNATURE_INVALID X-Clink-Timestamp X-Clink-Signature HMAC SHA-256 raw body',
      safe_metadata: {
        tenant: 'tnt_clinkpay',
        environment: 'sandbox',
        recent_error: 'SIGNATURE_INVALID'
      }
    },
    conversation: {
      last_intent: 'webhook_signature',
      unresolved_issue: 'Webhook 验签失败'
    },
    message: 'Webhook 验签失败怎么办？'
  });

  assert.equal(answer.context_audit.schema_version, 'assistant.context_audit.v1');
  assert.equal(answer.context_audit.source, 'assistant_query');
  assert.equal(answer.context_audit.quality.label, 'rich');
  assert.equal(answer.context_audit.quality.missing_fields.length, 0);
  assert.equal(answer.context_audit.provenance.assignment.route, 'support_triage');
  assert.equal(answer.context_audit.provenance.knowledge.length > 0, true);
  assert.equal(answer.context_audit.used_context.find((item) => item.field === 'page_context.visible_text').char_count > 20, true);
  assert.equal(JSON.stringify(answer.context_audit).includes('X-Clink-Timestamp X-Clink-Signature'), false);
  assert.equal(answer.context_audit.redaction.visible_text_echoed, false);
});

test('context card response includes ranking provenance and context quality', () => {
  const result = buildContextCardsEnvelope({
    page_context: {
      title: 'Balances',
      product_area: 'Balances',
      visible_section: 'todaySection',
      visible_text: 'Balances Incoming USD 60.00 Available USD 0.00 Payouts No data',
      safe_metadata: {
        environment: 'sandbox'
      }
    },
    conversation: {
      last_intent: 'balance_available'
    }
  });

  assert.equal(result.schema_version, 'assistant.context_cards.v1');
  assert.equal(result.cards[0].id, 'available-balance');
  assert.equal(result.context_audit.schema_version, 'assistant.context_audit.v1');
  assert.equal(result.context_audit.source, 'context_cards');
  assert.equal(result.context_audit.provenance.context_cards[0].id, 'available-balance');
  assert.equal(result.context_audit.provenance.context_cards[0].rank, 1);
  assert.equal(result.context_audit.quality.label, 'rich');
});

test('module topic hint outranks incidental visible text for context cards', () => {
  const result = buildContextCardsEnvelope({
    page_context: {
      title: 'Home',
      product_area: 'Home',
      visible_section: 'gsWrap',
      visible_text: 'Go Live checklist also mentions Balance Incoming USD 60.00 Available USD 0.00',
      safe_metadata: {
        environment: 'sandbox',
        context_profile: 'home.go_live',
        topic_hint: 'go_live'
      }
    }
  });

  assert.equal(result.cards[0].id, 'first-payment-test');
  assert.equal(result.context_audit.provenance.context_cards[0].reasons.includes('module:first_payment'), true);
});

test('context cards cover checkout, refund, subscription, catalog, and agent-payment modules', () => {
  const cases = [
    {
      page_context: {
        title: 'Checkout integration',
        product_area: 'Developers',
        visible_section: 'dev-tab-panel:checkout',
        visible_text: 'Checkout Session uses productId priceId or priceDataList and returnUrl for embedded checkout.',
        safe_metadata: { context_profile: 'developers.checkout', topic_hint: 'checkout_session' }
      },
      expected_id: 'checkout-session',
      expected_reason: 'module:checkout_session'
    },
    {
      page_context: {
        title: 'Refunds',
        product_area: 'Orders',
        visible_section: 'refund-panel',
        visible_text: 'Create refund for order and use refundMerchantOrderId for idempotency.',
        safe_metadata: { context_profile: 'orders.refund', topic_hint: 'refund_review' }
      },
      expected_id: 'refund-review',
      expected_reason: 'module:refund_review'
    },
    {
      page_context: {
        title: 'Subscriptions',
        product_area: 'Subscriptions',
        visible_section: 'subscriptions-table',
        visible_text: 'Subscription trialing past_due cancelled invoice test clock recurring price.',
        safe_metadata: { context_profile: 'subscriptions.lifecycle', topic_hint: 'subscription_lifecycle' }
      },
      expected_id: 'subscription-lifecycle',
      expected_reason: 'module:subscription_lifecycle'
    },
    {
      page_context: {
        title: 'Products',
        product_area: 'Products',
        visible_section: 'products-price-list',
        visible_text: 'Create product price coupon promotion code for Checkout or subscription catalog.',
        safe_metadata: { context_profile: 'catalog.products', topic_hint: 'catalog_pricing' }
      },
      expected_id: 'catalog-pricing',
      expected_reason: 'module:catalog_pricing'
    },
    {
      page_context: {
        title: 'Agent payment session',
        product_area: 'Developers',
        visible_section: 'agent-payment-panel',
        visible_text: 'Generic agent payment handoff creates /order/payment-session with confirm_tool and confirm_args.',
        safe_metadata: { context_profile: 'developers.agent_payment', topic_hint: 'agent_payment_session' }
      },
      expected_id: 'agent-payment-session',
      expected_reason: 'module:agent_payment_session'
    }
  ];

  for (const item of cases) {
    const result = buildContextCardsEnvelope({ page_context: item.page_context });

    assert.equal(result.cards[0].id, item.expected_id, item.expected_id);
    assert.equal(result.context_audit.provenance.context_cards[0].id, item.expected_id);
    assert.equal(result.context_audit.provenance.context_cards[0].reasons.includes(item.expected_reason), true);
    assert.equal(result.context_audit.quality.label, 'rich');
  }
});

test('assistant query normalization redacts sensitive safe metadata before provider use', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      title: 'Developers / API Keys',
      product_area: 'Developers',
      visible_text: 'API key settings visible to the current merchant',
      safe_metadata: {
        environment: 'sandbox',
        apiKey: 'server_secret_hidden',
        token: 'Bearer abc.def',
        role: 'Developer'
      }
    },
    message: 'API key 怎么配置？'
  });

  assert.equal(query.page_context.safe_metadata.environment, 'sandbox');
  assert.equal(query.page_context.safe_metadata.role, 'Developer');
  assert.equal(query.page_context.safe_metadata.apiKey, '[redacted]');
  assert.equal(query.page_context.safe_metadata.token, '[redacted]');
  assert.doesNotMatch(JSON.stringify(query), /server_secret_hidden|Bearer abc/);
});

test('assistant query normalization redacts sensitive visible context before provider use', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      url: 'https://merchant.example.com/settings?token=sk_test_url_secret',
      title: 'Developers / Secret key sk_live_title_secret',
      product_area: 'Developers',
      visible_text: 'Webhook failed with Bearer abc.def and api_key=sk_live_visible_secret',
      safe_metadata: {
        environment: 'sandbox'
      }
    },
    conversation: {
      unresolved_issue: 'Previous note had server_secret_hidden'
    },
    message: 'Webhook 验签失败怎么办？'
  });
  const audit = buildContextAudit({ query });
  const serialized = JSON.stringify({ query, audit });

  assert.match(query.page_context.url, /token=\[redacted\]/);
  assert.match(query.page_context.title, /sk_live_\[redacted\]/);
  assert.match(query.page_context.visible_text, /Bearer \[redacted\]/);
  assert.match(query.page_context.visible_text, /api_key=\[redacted\]/);
  assert.equal(audit.redaction.visible_text_redacted, true);
  assert.doesNotMatch(serialized, /sk_test_url_secret|sk_live_title_secret|abc\.def|sk_live_visible_secret|server_secret_hidden/);
});

test('assistant query normalization redacts cookie values before provider and history handling', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      title: 'Checkout',
      product_area: 'Payments',
      visible_text: 'Cookie: session_cookie_value_123456; auth=secretcookievalue123456\nSet-Cookie: refresh=refresh_cookie_value_123456',
      safe_metadata: { environment: 'sandbox' }
    },
    message: 'cookie: message_cookie_value_123456'
  });
  const serialized = JSON.stringify(query);

  assert.doesNotMatch(serialized, /session_cookie_value_123456|secretcookievalue123456|refresh_cookie_value_123456|message_cookie_value_123456/);
  assert.match(serialized, /Cookie: \[redacted\]/);
  assert.match(serialized, /cookie: \[redacted\]/);
});

test('customer PII is redacted before page context reaches the model provider', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      title: 'Customer detail',
      product_area: 'Customers',
      entity_type: 'customer',
      entity_id: 'cus_live_89421',
      visible_section: 'Customer profile',
      visible_text: [
        'Customer name: Alice Chen',
        'Email: alice.chen@example.com',
        'Phone: +86 138 0013 8000',
        'Order ID: order_20260710_8842',
        'Transaction ID txn_99118822',
        'Bare customer cus_live_abcdef',
        'Bare order order_88440011',
        'Reference 6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        'Reference 202607101234567890',
        'Balance: 1,299.00',
        '人民币 88.50',
        'Plan name: Growth',
        'Product name: Checkout'
      ].join(' | ')
    },
    message: 'What should I check next?'
  });
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query,
    grounding: {
      detection: { intent: 'assistant_help', confidence: 0.9 },
      knowledge: [],
      billing: {},
      handoff: false
    }
  }));
  const serialized = JSON.stringify(providerInput);

  assert.doesNotMatch(
    serialized,
    /Alice Chen|alice\.chen@example\.com|138 0013 8000|order_20260710_8842|txn_99118822|cus_live_abcdef|order_88440011|6ba7b810-9dad-11d1-80b4-00c04fd430c8|202607101234567890|1,299\.00|88\.50|cus_live_89421/
  );
  assert.match(serialized, /\[redacted (?:name|email|phone|identifier|amount)\]/);
  assert.match(serialized, /Plan name: Growth/);
  assert.match(serialized, /Product name: Checkout/);
  assert.equal(providerInput.page_context.entity_id, '[redacted identifier]');
});

test('thin context audit reports missing fields for QA fixtures', () => {
  const audit = buildContextAudit({
    query: {
      page_context: {
        title: '',
        product_area: '',
        visible_text: 'short'
      },
      conversation: {}
    }
  });

  assert.equal(audit.quality.label, 'missing');
  assert.equal(audit.quality.missing_fields.includes('page_context.title'), true);
  assert.equal(audit.quality.missing_fields.includes('page_context.product_area'), true);
  assert.equal(audit.quality.missing_fields.includes('page_context.visible_section'), true);
  assert.equal(audit.quality.missing_fields.includes('page_context.visible_text'), true);
});
