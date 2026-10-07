import crypto from 'node:crypto';
import {
  hasScopedIdentity,
  normalizeIdentityScope
} from '../security/identityScope.mjs';
import { normalizePublicDocumentationUrl } from './publicSources.mjs';

const SECRET_BOUNDARY = 'Do not request, reveal, log, export, or store passwords, API keys, session tokens, cookies, one-time codes, private keys, or sensitive raw payloads.';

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
    account_id: identityScope.account_id || null,
    user_id: identityScope.user_id || null,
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
    integration_help: {
      route: 'integration_support',
      task_type: 'integration_guidance'
    },
    integration_validation: {
      route: 'integration_support',
      task_type: 'integration_validation'
    },
    operator_action_request: {
      route: 'authorization_review',
      task_type: 'privileged_action_review'
    },
    security: {
      route: 'safety_review',
      task_type: 'security_or_privacy_guidance'
    },
    human_request: {
      route: 'support_contact',
      task_type: 'human_support_request'
    }
  };

  return routes[intent] || {
    route: 'general_support',
    task_type: 'customer_support_answer'
  };
}

function requiredEvidenceFor({ baseRoute, evidence }) {
  const evidenceKinds = new Set(['safe visible page context']);
  if (evidence.some((item) => item.url)) {
    evidenceKinds.add('citations from configured knowledge');
  }

  if (baseRoute.route === 'documentation') {
    evidenceKinds.add('relevant documentation in configured knowledge, when available');
  }
  if (baseRoute.route === 'integration_support') {
    evidenceKinds.add('relevant integration documentation and supplied configuration context');
  }
  if (baseRoute.route === 'safety_review') {
    evidenceKinds.add('verified facts and applicable host policy before any case-specific conclusion');
  }
  if (baseRoute.route === 'authorization_review') {
    evidenceKinds.add('explicit host authorization before any privileged action');
  }
  return [...evidenceKinds];
}

function nextActionsFor({ baseRoute }) {
  const byRoute = {
    documentation: [
      'Answer from relevant configured knowledge and cite its public source when available.',
      'Be explicit when the configured knowledge does not contain the answer.'
    ],
    integration_support: [
      'Explain integration guidance from configured knowledge; distinguish advice from completed actions.',
      'Do not execute commands, change settings, or perform other privileged actions.'
    ],
    authorization_review: [
      'Explain the authorization boundary and identify what trusted host approval would be required.',
      'Keep privileged actions outside the default answer path.'
    ],
    safety_review: [
      'Explain the safety boundary without deciding access, legal, security, or policy outcomes.',
      'Direct the user to the relevant support team when case-specific verification is required.'
    ],
    support_contact: [
      'Acknowledge the request for human support and use only approved contact details from configured knowledge.'
    ],
    general_support: [
      'Explain what can be answered from the available context.',
      'When information is insufficient, state that clearly and suggest contacting the relevant support team.'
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
    blocked.add('Do not treat documentation examples as permission to expose credentials in browser code, chat, logs, exports, or generated artifacts.');
  }
  if (baseRoute.route === 'integration_support' || baseRoute.route === 'authorization_review') {
    blocked.add('Do not execute commands, write secrets, change settings, contact external parties, restart services, deploy software, or run live operations in the default answer path.');
  }
  if (baseRoute.route === 'safety_review') {
    blocked.add('Do not make unverified access, privacy, legal, security, or policy decisions.');
  }
  return [...blocked];
}

function priorityFor({ intent, query = {} }) {
  const message = String(query.message || '');
  if (intent === 'security') return 'urgent';
  if (['operator_action_request', 'human_request'].includes(intent)) return 'high';
  if (/production|live system|unauthorized|credential|secret|正式|线上|未授权|凭证|密钥/i.test(message)) return 'high';
  return 'normal';
}

function summarizeKnowledgeSources(knowledge = []) {
  const bySource = new Map();
  const urls = new Set();
  for (const doc of knowledge) {
    const source = safeKnowledgeSource(doc.source || 'local_knowledge');
    bySource.set(source, (bySource.get(source) || 0) + 1);
    const url = normalizePublicDocumentationUrl(doc.url);
    if (url) urls.add(url);
  }
  return {
    active_sources: [...bySource.keys()],
    retrieved_counts: Object.fromEntries(bySource),
    retrieved_urls: [...urls].slice(0, 8)
  };
}

function safeKnowledgeSource(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,79}$/u.test(normalized)
    ? normalized
    : 'configured_knowledge';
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
    identityScope.account_id || '',
    identityScope.user_id || '',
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
