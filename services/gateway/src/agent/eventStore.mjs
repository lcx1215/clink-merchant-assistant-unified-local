import crypto from 'node:crypto';
import {
  sanitizeContextText,
  sanitizePageContextText
} from './contextAudit.mjs';
import {
  identityScopeFromInput,
  normalizeIdentityScope
} from '../security/identityScope.mjs';

const SENSITIVE_KEY_RE = /(secret|token|password|cookie|authorization|api[_-]?key|signing|credential|otp|session|sid)/i;
const PRIVATE_KEY_RE = /(?:^name$|(?:customer|user|contact|recipient|account[_-]?holder|first|middle|last|given|family|display)[_-]?(?:name|email|phone|mobile|telephone|address)|email|e[_-]?mail|phone|mobile|telephone|address|ssn|social[_-]?security(?:[_-]?number)?|dob|date[_-]?of[_-]?birth|(?:tenant|account|user|customer|client|contact|case|request|record|order|transaction|profile|subscription)[_-]?(?:id|no|number)|identity[_-]?scope|auth[_-]?context)/i;
const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function normalizeAssistantEvents(input = {}) {
  const requestId = sanitizeEventIdentifier(input.request_id || input.requestId || crypto.randomUUID(), 120);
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
    id: sanitizeEventIdentifier(input.id || `evt_${crypto.randomUUID()}`, 120),
    event_type: sanitizeString(input.event_type || input.eventType || input.type || 'assistant.event', 120),
    occurred_at: sanitizeIsoDate(input.occurred_at || input.occurredAt) || now,
    received_at: now,
    session_id: sanitizeEventIdentifier(input.session_id || input.sessionId || '', 120),
    conversation_id: sanitizeEventIdentifier(input.conversation_id || input.conversationId || '', 120),
    run_id: sanitizeEventIdentifier(input.run_id || input.runId || '', 120),
    assistant_request_id: sanitizeEventIdentifier(input.assistant_request_id || input.assistantRequestId || '', 120),
    caller: sanitizeString(input.caller || caller || '', 100),
    identity_scope: identityScope,
    actor: sanitizeObject(input.actor || {}, 2, sanitizePageContextText),
    page_context: normalizePageContext(pageContext),
    payload: sanitizeObject(input.payload || {}, 4, sanitizePageContextText),
    metadata: sanitizeObject(metadata, 3, sanitizePageContextText)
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
    title: sanitizePageContextText(pageContext.title || pageContext.name || '', 120),
    product_area: sanitizePageContextText(pageContext.product_area || pageContext.area || '', 80),
    entity_type: sanitizePageContextText(pageContext.entity_type || '', 80),
    entity_id: sanitizePageContextText(pageContext.entity_id || pageContext.account_id || pageContext.customer_id || '', 120),
    visible_section: sanitizePageContextText(pageContext.visible_section || pageContext.section || '', 120),
    scroll_percent: clampNumber(pageContext.scroll_percent ?? pageContext.scrollPercent, 0, 100, 0),
    safe_metadata: sanitizeObject(metadata, 2, sanitizePageContextText)
  };
}

function sanitizeObject(value, depth, sanitizeText = sanitizeContextText) {
  if (depth <= 0) return '[truncated]';
  if (value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(item => sanitizeObject(item, depth - 1, sanitizeText));
  }
  if (typeof value === 'object') {
    const output = {};
    for (const [key, child] of Object.entries(value).slice(0, 60)) {
      const safeKey = sanitizeString(key, 100);
      if (UNSAFE_OBJECT_KEYS.has(safeKey)) continue;
      output[safeKey] = SENSITIVE_KEY_RE.test(safeKey) || PRIVATE_KEY_RE.test(safeKey)
        ? '[redacted]'
        : sanitizeObject(child, depth - 1, sanitizeText);
    }
    return output;
  }
  return sanitizePrimitive(value, sanitizeText);
}

function sanitizePrimitive(value, sanitizeText = sanitizeContextText) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  return sanitizeText(value, 500);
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

function sanitizeEventIdentifier(value, maxLength) {
  const text = sanitizeString(value, maxLength);
  if (/^(?:[a-z][a-z0-9]*_)?[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(text)) {
    return text;
  }
  if (/^(?:\d{3}-\d{2}-\d{4}|\d{4}-\d{2}-\d{2})$/u.test(text)) {
    return '[redacted identifier]';
  }
  return sanitizePageContextText(text, maxLength);
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}
