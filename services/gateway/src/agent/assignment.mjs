import crypto from 'node:crypto';
import {
  hasScopedIdentity,
  normalizeIdentityScope
} from '../security/identityScope.mjs';

const SECRET_BOUNDARY = 'Do not request, reveal, log, export, or store Secret Keys, API keys, cookies, tokens, OTPs, full card numbers, private keys, webhook signing secrets, or raw webhook bodies.';

export function buildAssistantSession({ query }) {
  const conversation = query.conversation || {};
  const metadata = query.metadata || {};
  const identityScope = normalizeIdentityScope(query.identity_scope || query.auth_context || metadata.identity_scope || metadata.auth_context);
  const providedSessionId = firstString(
    conversation.session_id,
    conversation.sessionId,
    metadata.session_id,
    metadata.sessionId
  );
  const conversationId = firstString(
    conversation.id,
    conversation.conversation_id,
    conversation.conversationId,
    metadata.conversation_id,
    metadata.conversationId
  );
  const identityBound = hasScopedIdentity(identityScope);
  const id = identityBound ? generatedSessionId({
    requestId: query.request_id,
    idempotencyKey: query.idempotency_key,
    conversationId,
    externalSessionId: providedSessionId,
    caller: query.caller,
    identityScope,
    pageContext: query.page_context
  }) : (providedSessionId || generatedSessionId({
    requestId: query.request_id,
    idempotencyKey: query.idempotency_key,
    conversationId,
    externalSessionId: providedSessionId,
    caller: query.caller,
    identityScope,
    pageContext: query.page_context
  }));

  return {
    schema_version: 'assistant.session.v1',
    id: sanitizeId(id, 'asst_session'),
    status: 'active',
    source: identityBound ? 'identity_scope' : (providedSessionId ? 'caller_session' : (conversationId ? 'caller_conversation' : 'assistant_request')),
    request_id: query.request_id,
    conversation_id: conversationId || null,
    external_session_id: providedSessionId || null,
    caller: query.caller || null,
    tenant_id: identityScope.tenant_id || null,
    merchant_id: identityScope.merchant_id || null,
    person_id: identityScope.person_id || null,
    identity_scope: identityScope,
    page_anchor: safePageAnchor(query.page_context)
  };
}

export function buildAssistantAssignment({
  query,
  answer,
  evidence = [],
  session
}) {
  const intent = answer.intent || 'general_support';
  const baseRoute = routeForIntent(intent);
  const status = 'assigned';
  const priority = priorityFor({ intent, query });
  const id = `asn_${hashText([
    session?.id,
    query.request_id,
    intent,
    baseRoute.route,
    status
  ].filter(Boolean).join('|')).slice(0, 18)}`;

  return {
    schema_version: 'assistant.assignment.v1',
    id,
    status,
    task_type: baseRoute.task_type,
    route: baseRoute.route,
    intent,
    priority,
    required_evidence: requiredEvidenceFor({ baseRoute, evidence }),
    next_actions: nextActionsFor({ baseRoute }),
    blocked_actions: blockedActionsFor(baseRoute),
    source: 'backend-deterministic-classification'
  };
}

export function buildProviderRoutingHint({ grounding }) {
  const intent = grounding.detection?.intent || 'general_support';
  const baseRoute = routeForIntent(intent);

  return {
    schema_version: 'assistant.assignment_hint.v1',
    detected_intent: intent,
    route: baseRoute.route,
    task_type: baseRoute.task_type,
    priority: priorityFor({ intent }),
    response_boundary: 'The model writes the user-facing answer only. The backend owns identity, normal conversation state, safety boundaries, and response classification. No queue, ticket, or human session is created.',
    knowledge_sources: summarizeKnowledgeSources(grounding.knowledge),
    safety_boundary: SECRET_BOUNDARY
  };
}

function routeForIntent(intent) {
  const routes = {
    docs_qa: {
      route: 'documentation',
      task_type: 'documentation_qa'
    },
    webhook_signature: {
      route: 'integration_validation',
      task_type: 'webhook_integration_validation'
    },
    go_live: {
      route: 'go_live_readiness',
      task_type: 'go_live_readiness_review'
    },
    operator_action_request: {
      route: 'integration_validation',
      task_type: 'operator_action_policy_review'
    },
    balance_available: {
      route: 'billing_resolution',
      task_type: 'billing_balance_investigation'
    },
    invoice: {
      route: 'billing_resolution',
      task_type: 'invoice_support'
    },
    billing_charge: {
      route: 'billing_resolution',
      task_type: 'charge_explanation'
    },
    payment_failed: {
      route: 'billing_resolution',
      task_type: 'payment_failure_support'
    },
    refund: {
      route: 'billing_resolution',
      task_type: 'refund_eligibility_review'
    },
    subscription_cancel: {
      route: 'billing_resolution',
      task_type: 'subscription_cancellation_review'
    },
    individual_onboarding: {
      route: 'onboarding_review',
      task_type: 'individual_onboarding_review'
    },
    chargeback_or_fraud: {
      route: 'risk_guidance',
      task_type: 'fraud_or_chargeback_guidance'
    },
    security: {
      route: 'risk_guidance',
      task_type: 'identity_or_access_boundary_guidance'
    },
    human_request: {
      route: 'support_triage',
      task_type: 'support_contact_guidance'
    }
  };

  return routes[intent] || {
    route: 'support_triage',
    task_type: 'general_support_triage'
  };
}

function requiredEvidenceFor({ baseRoute, evidence }) {
  const evidenceKinds = new Set(['safe visible page context']);
  if (evidence.some((item) => item.source === 'official_clink_docs' || /^https:\/\/docs\.clinkbill\.com/.test(item.url || ''))) {
    evidenceKinds.add('official Clink docs citations');
  }
  if (evidence.some((item) => item.source === 'clink_integ_skills')) {
    evidenceKinds.add('clink-integ-skills guidance');
  }
  if (evidence.some((item) => item.source === 'clink_payment_skills')) {
    evidenceKinds.add('clink-payment-skills guidance');
  }

  if (baseRoute.route === 'documentation') {
    evidenceKinds.add('official docs seed, llms-full, or OpenAPI source');
  }
  if (baseRoute.route === 'integration_validation') {
    evidenceKinds.add('webhook signature, raw-body, idempotency, and retry controls');
    evidenceKinds.add('advisory validation tool result when design metadata is provided');
  }
  if (baseRoute.route === 'billing_resolution') {
    evidenceKinds.add('verified tenant scope for account-specific billing state');
    evidenceKinds.add('read-only billing support context');
  }
  if (baseRoute.route === 'risk_guidance') {
    evidenceKinds.add('verified account and transaction facts before any case-specific conclusion');
  }
  return [...evidenceKinds];
}

function nextActionsFor({ baseRoute }) {
  const byRoute = {
    documentation: [
      'Answer from cited Clink official docs, OpenAPI endpoint summaries, and Clink integration skill guidance.',
      'Open cited docs before implementation or SDK/CLI changes.'
    ],
    integration_validation: [
      'Use advisory validation outputs for webhook, handoff, and integration design questions.',
      'Do not execute CLI, deployment, secret, or production changes from the customer-support Agent.'
    ],
    billing_resolution: [
      'Use read-only billing context and tenant-scoped identity before account-specific guidance.',
      'Offer only safe explanation and user-visible next steps.'
    ],
    go_live_readiness: [
      'Check sandbox completion, production key approval, webhook health, and server-side secret placement.',
      'Keep production mutations outside the default demo runtime.'
    ],
    onboarding_review: [
      'Explain whitelist and onboarding rules without promising approval.',
      'Explain which details company support would need for special eligibility cases.'
    ],
    risk_guidance: [
      'Explain the safety boundary without deciding fraud, legal, chargeback, or ownership outcomes.',
      'Tell the user to contact company support when case-specific verification is required.'
    ],
    support_triage: [
      'Explain what can be answered from the available context.',
      'When information is insufficient, state that clearly and suggest contacting company support.'
    ]
  };

  return byRoute[baseRoute.route] || [
    'Triage the request with safe page context, citations, and confidence state.',
    'State what cannot be confirmed when evidence is missing or the request is account-specific.'
  ];
}

function blockedActionsFor(baseRoute) {
  const blocked = new Set([SECRET_BOUNDARY]);
  if (baseRoute.route === 'documentation') {
    blocked.add('Do not treat documentation examples as permission to expose Secret API keys in frontend code, chat, logs, exports, or generated artifacts.');
  }
  if (baseRoute.route === 'integration_validation' || baseRoute.route === 'go_live_readiness') {
    blocked.add('Do not execute clink-integ-cli, register webhook endpoints, write env files, write platform Secrets, restart services, or run smoke payments in the default answer path.');
  }
  if (baseRoute.route === 'billing_resolution') {
    blocked.add('Do not promise or execute refunds, cancellations, subscription changes, fund release, approvals, or risk-review outcomes.');
    blocked.add('Do not call write tools such as billing.createRefund or billing.cancelSubscription in the default runtime.');
  }
  if (baseRoute.route === 'risk_guidance') {
    blocked.add('Do not decide fraud, unauthorized charge, legal, ownership, or chargeback outcomes.');
  }
  return [...blocked];
}

function priorityFor({ intent, query = {} }) {
  const message = String(query.message || '');
  if (['chargeback_or_fraud'].includes(intent)) return 'urgent';
  if (['refund', 'subscription_cancel', 'balance_available', 'security', 'human_request'].includes(intent)) return 'high';
  if (/production|go live|正式|上线|secret|webhook|signing|签名|退款|拒付|欺诈|盗刷/i.test(message)) return 'high';
  if (['docs_qa', 'webhook_signature', 'go_live'].includes(intent)) return 'normal';
  return 'normal';
}

function summarizeKnowledgeSources(knowledge = []) {
  const bySource = new Map();
  const urls = new Set();
  for (const doc of knowledge) {
    const source = doc.source || 'local_knowledge';
    bySource.set(source, (bySource.get(source) || 0) + 1);
    if (doc.url) urls.add(doc.url);
  }
  return {
    active_package_sources: [
      'knowledge/payments-support.json',
      'knowledge/clink-official-docs.json',
      'knowledge/clink-integ-skills.json',
      'knowledge/clink-payment-skills.json'
    ],
    retrieved_counts: Object.fromEntries(bySource),
    retrieved_urls: [...urls].slice(0, 8),
    clink_docs_discovery: 'For Clink docs, seed URLs are normalized to https://docs.clinkbill.com, then public /llms.txt, /llms-full.txt, /api-reference/openapi.json, and seed markdown pages are ingested into package-local knowledge.'
  };
}

function safePageAnchor(pageContext = {}) {
  return {
    title: sanitizeText(pageContext.title, 120),
    product_area: sanitizeText(pageContext.product_area, 80),
    entity_type: sanitizeText(pageContext.entity_type, 80),
    entity_id_present: Boolean(pageContext.entity_id),
    visible_section: sanitizeText(pageContext.visible_section, 120),
    scroll_percent: pageContext.scroll_percent ?? null
  };
}

function generatedSessionId({ requestId, idempotencyKey, conversationId, externalSessionId, caller, identityScope = {}, pageContext = {} }) {
  const stableInput = [
    'assistant.session.v1',
    idempotencyKey || requestId,
    conversationId,
    externalSessionId,
    caller,
    identityScope.tenant_id || '',
    identityScope.merchant_id || '',
    identityScope.person_id || '',
    pageContext.entity_type || '',
    pageContext.entity_id || '',
    pageContext.title || ''
  ].filter(Boolean).join('|');
  return `asst_${hashText(stableInput).slice(0, 20)}`;
}

function firstString(...values) {
  return values.map((value) => String(value ?? '').trim()).find(Boolean) || '';
}

function sanitizeId(value, fallback) {
  const text = sanitizeText(value, 160).replace(/[^a-zA-Z0-9_.:-]/g, '_');
  return text || fallback;
}

function sanitizeText(value, maxLength) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function hashText(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}
