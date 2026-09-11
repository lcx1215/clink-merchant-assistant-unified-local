import crypto from 'node:crypto';
import {
  buildContextAudit,
  sanitizeContextText,
  sanitizePageContextText,
  sanitizeContextString,
  sanitizeSafeMetadata
} from './contextAudit.mjs';
import { resolveResponseLanguage } from './language.mjs';

const CARD_RULES = [
  {
    id: 'first-payment-test',
    copy: {
      'zh-CN': {
        label: '跑通第一笔支付',
        question: '第一笔测试支付怎么跑通？'
      },
      'en-US': {
        label: 'Run the first payment',
        question: 'How do I complete my first test payment?'
      }
    },
    intent: 'general_support',
    source_target: 'go-live',
    handoff_risk: 'low',
    evidence_title: 'First payment checklist',
    reason_label: '当前页面正在引导完成第一笔测试支付'
  },
  {
    id: 'webhook-signature',
    copy: {
      'zh-CN': {
        label: 'Webhook 验签失败',
        question: 'Webhook 验签失败怎么办？'
      },
      'en-US': {
        label: 'Webhook signature failed',
        question: 'How do I troubleshoot a failed webhook signature?'
      }
    },
    intent: 'general_support',
    source_target: 'developers-webhooks',
    handoff_risk: 'medium',
    evidence_title: 'Webhook signature troubleshooting',
    reason_label: '当前可见页面包含 Webhook 或签名错误'
  },
  {
    id: 'go-live',
    copy: {
      'zh-CN': {
        label: '切换正式环境',
        question: '如何从测试环境切换到正式环境？'
      },
      'en-US': {
        label: 'Switch to production',
        question: 'How do I switch from sandbox to production?'
      }
    },
    intent: 'general_support',
    source_target: 'go-live',
    handoff_risk: 'medium',
    evidence_title: 'Go-live checklist',
    reason_label: '当前可见区域与 Sandbox、Production 或首笔支付接入有关'
  },
  {
    id: 'checkout-session',
    copy: {
      'zh-CN': {
        label: 'Checkout Session 接入',
        question: 'Checkout Session 应该怎么创建和接入？'
      },
      'en-US': {
        label: 'Integrate Checkout Session',
        question: 'How do I create and integrate a Checkout Session?'
      }
    },
    intent: 'general_support',
    source_target: 'developers-checkout',
    handoff_risk: 'low',
    evidence_title: 'Checkout session integration',
    reason_label: '当前可见区域与 Checkout Session、嵌入式支付或价格来源有关'
  },
  {
    id: 'available-balance',
    copy: {
      'zh-CN': {
        label: 'Available 余额为 0',
        question: '为什么 Available 余额还是 0？'
      },
      'en-US': {
        label: 'Available balance is 0',
        question: 'Why is my Available balance still 0?'
      }
    },
    intent: 'general_support',
    source_target: 'balances',
    handoff_risk: 'medium',
    evidence_title: 'Incoming and Available balance',
    reason_label: '当前可见区域包含余额、结算或提现状态'
  },
  {
    id: 'refund-review',
    copy: {
      'zh-CN': {
        label: '退款和幂等',
        question: '退款 API 和 refundMerchantOrderId 幂等应该怎么处理？'
      },
      'en-US': {
        label: 'Refunds and idempotency',
        question: 'How should I handle the refund API and refundMerchantOrderId idempotency?'
      }
    },
    intent: 'general_support',
    source_target: 'orders-refunds',
    handoff_risk: 'high',
    evidence_title: 'Refund API and review boundary',
    reason_label: '当前可见区域与退款、订单或退款幂等有关'
  },
  {
    id: 'subscription-lifecycle',
    copy: {
      'zh-CN': {
        label: '订阅生命周期',
        question: '订阅创建、状态和 test clock 应该怎么理解？'
      },
      'en-US': {
        label: 'Subscription lifecycle',
        question: 'How should I understand subscription creation, statuses, and test clocks?'
      }
    },
    intent: 'general_support',
    source_target: 'subscriptions',
    handoff_risk: 'medium',
    evidence_title: 'Subscription lifecycle and test clocks',
    reason_label: '当前可见区域与订阅状态、账单或 test clock 有关'
  },
  {
    id: 'catalog-pricing',
    copy: {
      'zh-CN': {
        label: '产品/价格/优惠码',
        question: 'Product、Price、Coupon 和 Promotion Code 应该怎么配置？'
      },
      'en-US': {
        label: 'Products, prices, and promo codes',
        question: 'How should I configure Products, Prices, Coupons, and Promotion Codes?'
      }
    },
    intent: 'general_support',
    source_target: 'products-pricing',
    handoff_risk: 'low',
    evidence_title: 'Catalog, price, coupon, and promotion-code setup',
    reason_label: '当前可见区域与商品目录、价格或优惠码有关'
  },
  {
    id: 'agent-payment-session',
    copy: {
      'zh-CN': {
        label: 'Agent Payment Session',
        question: 'Agent payment session 和 payment handoff contract 怎么设计？'
      },
      'en-US': {
        label: 'Agent Payment Session',
        question: 'How should I design an Agent payment session and payment handoff contract?'
      }
    },
    intent: 'general_support',
    source_target: 'developers-agent-payment',
    handoff_risk: 'medium',
    evidence_title: 'Agent payment session handoff contract',
    reason_label: '当前可见区域与 agent payment session 或 handoff contract 有关'
  },
  {
    id: 'individual-onboarding',
    copy: {
      'zh-CN': {
        label: '个人开户不可选',
        question: '个人开户为什么不能选择？'
      },
      'en-US': {
        label: 'Individual onboarding unavailable',
        question: 'Why can’t I select individual onboarding?'
      }
    },
    intent: 'general_support',
    source_target: 'onboarding',
    handoff_risk: 'medium',
    evidence_title: 'Individual onboarding whitelist',
    reason_label: '当前可见区域与开户认证、个人开户或白名单有关'
  }
];

const RULE_SCORERS = {
  'first-payment-test': scoreFirstPayment,
  'webhook-signature': scoreWebhookSignature,
  'go-live': scoreGoLive,
  'checkout-session': scoreCheckoutSession,
  'available-balance': scoreAvailableBalance,
  'refund-review': scoreRefundReview,
  'subscription-lifecycle': scoreSubscriptionLifecycle,
  'catalog-pricing': scoreCatalogPricing,
  'agent-payment-session': scoreAgentPaymentSession,
  'individual-onboarding': scoreIndividualOnboarding
};

export function buildContextCardsEnvelope(input = {}) {
  const request = normalizeContextCardsRequest(input);
  const cards = selectContextCards(request);

  return {
    schema_version: 'assistant.context_cards.v1',
    request_id: request.request_id,
    cards,
    page_context_used: {
      title: request.page_context.title,
      product_area: request.page_context.product_area,
      visible_section: request.page_context.visible_section,
      scroll_percent: request.page_context.scroll_percent,
      entity_type: request.page_context.entity_type,
      entity_id: request.page_context.entity_id
    },
    context_audit: buildContextAudit({
      request,
      cards,
      source: 'context_cards'
    }),
    source: 'native-assembled'
  };
}

export function selectContextCards(input = {}) {
  const request = input.page_context ? normalizeContextCardsRequest(input) : input;
  const pageContext = request.page_context || {};
  const limit = clampNumber(request.limit, 1, 6, 4);
  const scoredCards = CARD_RULES.map((rule, index) => {
    const scoreResult = RULE_SCORERS[rule.id]?.(pageContext, request) || { score: 0, reasons: [] };
    return buildCard({
      rule,
      scoreResult,
      index,
      responseLanguage: request.response_language
    });
  })
    .filter((card) => card.priority > 0)
    .sort((a, b) => b.priority - a.priority || b.relevance - a.relevance || a.rank - b.rank)
    .slice(0, limit)
    .map(({ rank, ...card }) => card);

  if (scoredCards.length > 0) return scoredCards;

  return CARD_RULES.slice(0, limit).map((rule, index) => buildCard({
    rule,
    index,
    responseLanguage: request.response_language,
    scoreResult: {
      score: 8 - index,
      reasons: ['default_safe_fallback']
    }
  })).map(({ rank, ...card }) => card);
}

export function normalizeContextCardsRequest(input = {}) {
  const pageContext = input.page_context || input.pageContext || {};
  const metadata = pageContext.safe_metadata || pageContext.safeMetadata || {};

  const conversation = normalizeConversation(input.conversation || {});
  const normalizedPageContext = {
    url: sanitizePageContextText(pageContext.url, 300),
    title: sanitizePageContextText(pageContext.title || pageContext.name, 120),
    product_area: sanitizePageContextText(pageContext.product_area || pageContext.area, 80),
    entity_type: sanitizePageContextText(pageContext.entity_type, 80),
    entity_id: sanitizeContextText(pageContext.entity_id || pageContext.account_id || pageContext.customer_id, 120),
    visible_section: sanitizePageContextText(pageContext.visible_section || pageContext.section, 120),
    visible_text: sanitizePageContextText(pageContext.visible_text || pageContext.summary, 1600),
    scroll_percent: clampNumber(pageContext.scroll_percent ?? pageContext.scrollPercent, 0, 100, 0),
    safe_metadata: normalizeMetadata(metadata)
  };

  return {
    request_id: input.request_id || input.requestId || crypto.randomUUID(),
    caller: sanitizeContextString(input.caller, 80),
    limit: clampNumber(input.limit, 1, 6, 4),
    page_context: normalizedPageContext,
    conversation,
    response_language: resolveResponseLanguage({
      message: input.message || input.question || '',
      conversation,
      pageContext: normalizedPageContext,
      metadata: input.metadata || {}
    }),
    metadata: normalizeMetadata(input.metadata || {})
  };
}

function buildCard({
  rule,
  scoreResult,
  index,
  responseLanguage
}) {
  const priority = Math.round(scoreResult.score);
  const relevance = Number(Math.min(1, Math.max(0.01, priority / 100)).toFixed(2));
  const copy = rule.copy?.[responseLanguage] || rule.copy?.['zh-CN'] || {};
  return {
    id: rule.id,
    label: copy.label,
    question: copy.question,
    intent: rule.intent,
    priority,
    relevance,
    reasons: scoreResult.reasons,
    evidence: [
      {
        source: 'page_context',
        title: rule.evidence_title,
        value: scoreResult.reasons.join(', ')
      }
    ],
    source_target: rule.source_target,
    handoff_risk: rule.handoff_risk,
    action: {
      type: 'ask_assistant',
      label: copy.label,
      question: copy.question
    },
    rank: index
  };
}

function scoreFirstPayment(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.context_profile === 'home.go_live' || meta.workflow_step === 'complete_first_payment', 120, 'module:first_payment');
  score += addIf(reasons, /home|首页/i.test(pageContext.product_area), 12, 'product_area:home');
  score += addIf(reasons, /first payment|首笔支付|完成第一笔|测试支付|sandbox checkout/i.test(text), 60, 'visible:first_payment');
  score += addIf(reasons, /0\s*\/\s*3|0\s*\/\s*5/.test(text) || /0\s*\/\s*3|0\s*\/\s*5/.test(String(meta.go_live_progress || '')), 32, 'progress:not_started');
  score += addIf(reasons, /gswrap|getting started|onboarding-guide/i.test(pageContext.visible_section), 16, 'section:getting_started');

  return { score, reasons: reasons.length ? reasons : ['weak_match:first_payment'] };
}

function scoreWebhookSignature(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'webhook_signature' || meta.context_profile === 'developers.webhooks', 60, 'module:webhook_signature');
  score += addIf(reasons, /developer|developers|开发/i.test(pageContext.product_area), 18, 'product_area:developers');
  score += addIf(reasons, /webhook|回调/i.test(text), 28, 'visible:webhook');
  score += addIf(reasons, /signature|signing|验签|签名/i.test(text), 24, 'visible:signature');
  score += addIf(reasons, /signature_invalid|401/i.test(text), 30, 'visible:401_signature_invalid');
  score += addIf(reasons, /webhooks/i.test(pageContext.visible_section), 18, 'section:webhooks');

  return { score, reasons: reasons.length ? reasons : ['weak_match:webhook'] };
}

function scoreGoLive(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'go_live' || meta.context_profile === 'home.go_live', 70, 'module:go_live');
  score += addIf(reasons, /home|首页/i.test(pageContext.product_area), 14, 'product_area:home');
  score += addIf(reasons, /go live|上线|正式环境|production|live key/i.test(text), 30, 'visible:go_live');
  score += addIf(reasons, /sandbox/i.test(text) || meta.environment === 'sandbox', 16, 'environment:sandbox');
  score += addIf(reasons, /first payment|首笔支付|checkout|接入/i.test(text), 24, 'visible:first_payment');
  score += addIf(reasons, /gswrap|getting started|onboarding-guide/i.test(pageContext.visible_section), 16, 'section:getting_started');

  return { score, reasons: reasons.length ? reasons : ['weak_match:go_live'] };
}

function scoreAvailableBalance(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'balance_available' || meta.context_profile === 'balances.settlement', 60, 'module:balance_available');
  score += addIf(reasons, /balance|balances|余额/i.test(pageContext.product_area), 30, 'product_area:balances');
  score += addIf(reasons, /available|incoming|payout|settlement|提现|结算|余额/i.test(text), 34, 'visible:balance_terms');
  score += addIf(reasons, /available\s*(usd|\$)?\s*0|available.*0\.00|可用.*0|余额.*0/i.test(text), 26, 'visible:available_zero');
  score += addIf(reasons, /todaysection|balance|payout/i.test(pageContext.visible_section), 16, 'section:balances');

  return { score, reasons: reasons.length ? reasons : ['weak_match:balance'] };
}

function scoreCheckoutSession(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'checkout_session' || meta.context_profile === 'developers.checkout', 76, 'module:checkout_session');
  score += addIf(reasons, /developer|developers|checkout|支付接入/i.test(pageContext.product_area), 16, 'product_area:checkout');
  score += addIf(reasons, /checkout session|checkout|sessionid|session id|returnurl|return url|embedded|hosted page|redirecttocheckout/i.test(text), 34, 'visible:checkout_session');
  score += addIf(reasons, /productid|priceid|pricedatalist|price data list|价格来源|首笔支付/i.test(text), 22, 'visible:checkout_price_source');
  score += addIf(reasons, /checkout|payment|dev-tab-panel:checkout/i.test(pageContext.visible_section), 16, 'section:checkout');

  return { score, reasons: reasons.length ? reasons : ['weak_match:checkout_session'] };
}

function scoreRefundReview(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'refund_review' || meta.context_profile === 'orders.refund', 76, 'module:refund_review');
  score += addIf(reasons, /orders?|payments?|billing|refund|退款|订单/i.test(pageContext.product_area), 18, 'product_area:refund_related');
  score += addIf(reasons, /refund|退款|退钱|create refund|refundmerchantorderid|idempotency|幂等/i.test(text), 36, 'visible:refund_terms');
  score += addIf(reasons, /refund|order|payment/i.test(pageContext.visible_section), 16, 'section:refund');

  return { score, reasons: reasons.length ? reasons : ['weak_match:refund'] };
}

function scoreSubscriptionLifecycle(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'subscription_lifecycle' || meta.context_profile === 'subscriptions.lifecycle', 76, 'module:subscription_lifecycle');
  score += addIf(reasons, /subscriptions?|订阅/i.test(pageContext.product_area), 28, 'product_area:subscriptions');
  score += addIf(reasons, /subscription|recurring|trialing|past_due|cancelled|invoice|test clock|test-clock|订阅|周期|账单/i.test(text), 34, 'visible:subscription_terms');
  score += addIf(reasons, /subscription|invoice|test-clock/i.test(pageContext.visible_section), 16, 'section:subscriptions');

  return { score, reasons: reasons.length ? reasons : ['weak_match:subscription'] };
}

function scoreCatalogPricing(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'catalog_pricing' || meta.context_profile === 'catalog.products', 76, 'module:catalog_pricing');
  score += addIf(reasons, /products?|catalog|price|coupon|promotion|商品|价格|优惠/i.test(pageContext.product_area), 28, 'product_area:catalog');
  score += addIf(reasons, /productid|priceid|product|price|coupon|promotion code|promotion-code|catalog|商品|价格|优惠码/i.test(text), 34, 'visible:catalog_terms');
  score += addIf(reasons, /product|price|coupon|catalog/i.test(pageContext.visible_section), 16, 'section:catalog');

  return { score, reasons: reasons.length ? reasons : ['weak_match:catalog'] };
}

function scoreAgentPaymentSession(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'agent_payment_session' || meta.context_profile === 'developers.agent_payment', 76, 'module:agent_payment_session');
  score += addIf(reasons, /developer|developers|agent|payment/i.test(pageContext.product_area), 16, 'product_area:agent_payment');
  score += addIf(reasons, /agent payment|payment session|\/order\/payment-session|handoff contract|confirm_tool|confirm_args/i.test(text), 38, 'visible:agent_payment_session');
  score += addIf(reasons, /agent|payment-session|handoff/i.test(pageContext.visible_section), 16, 'section:agent_payment');

  return { score, reasons: reasons.length ? reasons : ['weak_match:agent_payment'] };
}

function scoreIndividualOnboarding(pageContext) {
  const text = joinedContext(pageContext);
  const meta = pageContext.safe_metadata || {};
  const reasons = [];
  let score = 0;

  score += addIf(reasons, meta.topic_hint === 'individual_onboarding' || meta.context_profile === 'merchant.onboarding', 60, 'module:individual_onboarding');
  score += addIf(reasons, /settings|merchant|开户|设置/i.test(pageContext.product_area), 12, 'product_area:onboarding_related');
  score += addIf(reasons, /individual onboarding|个人开户|whitelist|白名单|需开通|不可选/i.test(text), 34, 'visible:individual_whitelist');
  score += addIf(reasons, /onboarding|kyb|kyc|开户|认证|商户资料/i.test(text), 24, 'visible:onboarding');
  score += addIf(reasons, /kyb|onboarding|basic|settings/i.test(pageContext.visible_section), 16, 'section:onboarding');

  return { score, reasons: reasons.length ? reasons : ['weak_match:individual_onboarding'] };
}

function addIf(reasons, condition, points, reason) {
  if (!condition) return 0;
  reasons.push(reason);
  return points;
}

function joinedContext(pageContext) {
  return [
    pageContext.title,
    pageContext.product_area,
    pageContext.visible_section,
    pageContext.visible_text,
    Object.values(pageContext.safe_metadata || {}).join(' ')
  ].join(' ').toLowerCase();
}

function normalizeConversation(conversation) {
  return {
    last_intent: sanitizeContextString(conversation.last_intent || conversation.lastIntent, 80),
    unresolved_issue: sanitizeContextString(conversation.unresolved_issue || conversation.unresolvedIssue, 240),
    preferred_language: sanitizeContextString(conversation.preferred_language || conversation.preferredLanguage, 40)
  };
}

function normalizeMetadata(metadata) {
  return sanitizeSafeMetadata(metadata);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}
