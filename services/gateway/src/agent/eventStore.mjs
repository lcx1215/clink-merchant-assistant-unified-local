import crypto from 'node:crypto';
import { sanitizeContextText } from './contextAudit.mjs';
import {
  identityScopeFromInput,
  normalizeIdentityScope
} from '../security/identityScope.mjs';

const SENSITIVE_KEY_RE = /(secret|token|password|cookie|authorization|api[_-]?key|signing|credential|otp)/i;

export function normalizeAssistantEvents(input = {}) {
  const requestId = sanitizeString(input.request_id || input.requestId || crypto.randomUUID(), 120);
  const caller = sanitizeString(input.caller || input.source || '', 100);
  const requestIdentityScope = identityScopeFromInput(input);
  const hasRequestIdentityScope = hasIdentityScopeInput(input);
  const rawEvents = Array.isArray(input.events)
    ? input.events
    : [input.event && typeof input.event === 'object' ? input.event : input];
  const acceptedEvents = rawEvents
    .filter((event) => event && typeof event === 'object')
    .slice(0, 25)
    .map((event) => normalizeEvent(event, { caller, requestIdentityScope, hasRequestIdentityScope }));

  return {
    schema_version: 'assistant.events.append.v1',
    request_id: requestId,
    accepted: acceptedEvents.length,
    events: acceptedEvents,
    source: 'native-assembled'
  };
}

function normalizeEvent(input, { caller, requestIdentityScope, hasRequestIdentityScope }) {
  const now = new Date().toISOString();
  const pageContext = input.page_context || input.pageContext || {};
  const metadata = input.metadata || {};
  const identityScope = normalizeIdentityScope(
    hasRequestIdentityScope
      ? requestIdentityScope
      : input.identity_scope
        || input.identityScope
        || input.auth_context
        || input.authContext
        || metadata.identity_scope
        || metadata.identityScope
        || metadata.auth_context
        || metadata.authContext
        || requestIdentityScope
  );

  return {
    schema_version: 'assistant.event.v1',
    id: input.id || `evt_${crypto.randomUUID()}`,
    event_type: sanitizeString(input.event_type || input.eventType || input.type || 'assistant.event', 120),
    occurred_at: sanitizeIsoDate(input.occurred_at || input.occurredAt) || now,
    received_at: now,
    session_id: sanitizeString(input.session_id || input.sessionId || '', 120),
    conversation_id: sanitizeString(input.conversation_id || input.conversationId || '', 120),
    run_id: sanitizeString(input.run_id || input.runId || '', 120),
    assistant_request_id: sanitizeString(input.assistant_request_id || input.assistantRequestId || '', 120),
    caller: sanitizeString(input.caller || caller || '', 100),
    identity_scope: identityScope,
    actor: sanitizeObject(input.actor || {}, 2),
    page_context: normalizePageContext(pageContext),
    payload: sanitizeObject(input.payload || {}, 4),
    metadata: sanitizeObject(metadata, 3)
  };
}

function hasIdentityScopeInput(input = {}) {
  const metadata = input?.metadata && typeof input.metadata === 'object' ? input.metadata : {};
  return Boolean(
    input.identity_scope
      || input.identityScope
      || input.auth_context
      || input.authContext
      || metadata.identity_scope
      || metadata.identityScope
      || metadata.auth_context
      || metadata.authContext
  );
}

function normalizePageContext(pageContext) {
  const metadata = pageContext.safe_metadata || pageContext.safeMetadata || {};
  return {
    title: sanitizeString(pageContext.title || pageContext.name || '', 120),
    product_area: sanitizeString(pageContext.product_area || pageContext.area || '', 80),
    entity_type: sanitizeString(pageContext.entity_type || '', 80),
    entity_id: sanitizeString(pageContext.entity_id || pageContext.account_id || pageContext.customer_id || '', 120),
    visible_section: sanitizeString(pageContext.visible_section || pageContext.section || '', 120),
    scroll_percent: clampNumber(pageContext.scroll_percent ?? pageContext.scrollPercent, 0, 100, 0),
    safe_metadata: sanitizeObject(metadata, 2)
  };
}

function sanitizeObject(value, depth) {
  if (depth <= 0) return '[truncated]';
  if (value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeObject(item, depth - 1));
  }
  if (typeof value === 'object') {
    const output = {};
    for (const [key, child] of Object.entries(value).slice(0, 60)) {
      const safeKey = sanitizeString(key, 100);
      output[safeKey] = SENSITIVE_KEY_RE.test(safeKey) ? '[redacted]' : sanitizeObject(child, depth - 1);
    }
    return output;
  }
  return sanitizePrimitive(value);
}

function sanitizePrimitive(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  return sanitizeContextText(value, 500);
}

function sanitizeIsoDate(value) {
  const text = sanitizeString(value, 80);
  if (!text) return '';
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

function sanitizeString(value, maxLength) {
  return sanitizeContextText(value, maxLength);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}
