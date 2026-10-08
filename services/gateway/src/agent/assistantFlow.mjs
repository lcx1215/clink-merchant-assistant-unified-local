import crypto from 'node:crypto';
import { isPublicDocumentationUrl } from './publicSources.mjs';
import {
  sanitizeContextText,
  sanitizePageContextText,
  sanitizeContextString,
  sanitizeSafeMetadata
} from './contextAudit.mjs';
import { normalizeIdentityScope } from '../security/identityScope.mjs';
import {
  localizedText,
  resolveResponseLanguage
} from './language.mjs';
import { firstNonEmptyString, safeCorrelationId } from '../shared/strings.mjs';

const REQUEST_FIELD_LIMITS = Object.freeze({
  request_id: 120,
  idempotency_key: 300,
  caller: 100,
  message: 20_000,
  quick_question: 4_000,
  response_language: 40
});
const MAX_REQUEST_NESTING = 64;
const MAX_REQUEST_NODES = 50_000;

const BROWSER_IDENTITY_FIELDS = new Set([
  'authorization',
  'authcontext',
  'clientid',
  'identityscope',
  'tenantid',
  'accountid',
  'userid',
  'user'
]);

export function stripBrowserIdentityFields(value, depth = 0, budget = { nodes: 0 }) {
  budget.nodes += 1;
  if (budget.nodes > MAX_REQUEST_NODES) {
    throw requestValidationError('request_body_too_complex');
  }
  if (depth > MAX_REQUEST_NESTING) {
    throw requestValidationError('request_body_too_deep');
  }
  if (Array.isArray(value)) {
    return value.map(child => stripBrowserIdentityFields(child, depth + 1, budget));
  }
  if (!isPlainObject(value)) return value;

  const stripped = {};
  for (const [key, child] of Object.entries(value)) {
    if (BROWSER_IDENTITY_FIELDS.has(canonicalFieldName(key))) continue;
    stripped[key] = stripBrowserIdentityFields(child, depth + 1, budget);
  }
  return stripped;
}

export function assertAssistantRequestEnvelope(input, {
  requireMessage = true
} = {}) {
  if (!isPlainObject(input)) {
    throw requestValidationError('request_body_must_be_object');
  }

  validateOptionalStringAliases(input, ['request_id', 'requestId'], 'request_id');
  validateOptionalStringAliases(input, ['idempotency_key', 'idempotencyKey'], 'idempotency_key');
  validateOptionalStringAliases(input, ['caller'], 'caller');
  validateOptionalStringAliases(input, ['message', 'question'], 'message');
  validateOptionalStringAliases(input, ['quick_question'], 'quick_question');
  validateOptionalStringAliases(input, ['response_language', 'responseLanguage'], 'response_language');
  validateOptionalObjectAliases(input, ['page_context', 'pageContext'], 'page_context');
  validateOptionalObjectAliases(input, ['conversation'], 'conversation');
  validateConversationIds(input);
  validateOptionalObjectAliases(input, ['metadata'], 'metadata');
  validateOptionalObjectAliases(input, ['user'], 'user');

  if (
    'request_human' in input
    && typeof input.request_human !== 'boolean'
  ) {
    throw requestValidationError('request_human_must_be_boolean');
  }
  if (
    'requestHuman' in input
    && typeof input.requestHuman !== 'boolean'
  ) {
    throw requestValidationError('request_human_must_be_boolean');
  }

  if (requireMessage) {
    const message = firstNonEmptyString(
      input.message,
      input.question,
      input.quick_question
    );
    if (!message) throw requestValidationError('message_required');
  }

  return input;
}

export function normalizeAssistantQuery(input = {}) {
  const message = sanitizePageContextText(
    firstNonEmptyString(input.message, input.question, input.quick_question),
    REQUEST_FIELD_LIMITS.message
  );
  const pageContext = input.page_context || input.pageContext || {};
  const authContext = normalizeAuthContext(input.auth_context || input.authContext || input.metadata?.auth_context);
  const identityScope = normalizeIdentityScope(input.identity_scope || input.identityScope || input.metadata?.identity_scope || authContext);
  const normalizedPageContext = {
    url: sanitizePageContextText(pageContext.url, 300),
    title: sanitizePageContextText(pageContext.title || pageContext.name, 120),
    product_area: sanitizePageContextText(pageContext.product_area || pageContext.area, 80),
    entity_type: sanitizePageContextText(pageContext.entity_type, 80),
    entity_id: sanitizePageContextText(pageContext.entity_id || pageContext.account_id || pageContext.customer_id, 120),
    visible_section: sanitizePageContextText(pageContext.visible_section || pageContext.section, 120),
    scroll_percent: normalizeScrollPercent(pageContext.scroll_percent ?? pageContext.scrollPercent),
    visible_text: sanitizePageContextText(pageContext.visible_text || pageContext.summary, 1600),
    safe_metadata: sanitizeSafeMetadata(pageContext.safe_metadata || {})
  };
  const conversation = normalizeConversation(input.conversation || {});

  return {
    request_id: safeCorrelationId(firstNonEmptyString(input.request_id, input.requestId)),
    idempotency_key: input.idempotency_key || input.idempotencyKey || '',
    caller: input.caller || '',
    experiment: input.experiment || null,
    user: input.user || {},
    message,
    modality: normalizeModality(input.input_type || input.inputType || input.modality || input.media_type),
    quick_question: sanitizePageContextText(input.quick_question, REQUEST_FIELD_LIMITS.quick_question),
    request_human: Boolean(input.request_human || input.requestHuman),
    auth_context: authContext,
    identity_scope: identityScope,
    page_context: normalizedPageContext,
    conversation,
    response_language: resolveResponseLanguage({
      message,
      requestedLanguage: firstNonEmptyString(input.response_language, input.responseLanguage),
      conversation,
      pageContext: normalizedPageContext,
      metadata: input.metadata || {}
    }),
    metadata: input.metadata || {}
  };
}

function normalizeAuthContext(value = {}) {
  return normalizeIdentityScope(value);
}

function validateOptionalStringAliases(input, aliases, field) {
  for (const alias of aliases) {
    if (!(alias in input)) continue;
    if (typeof input[alias] !== 'string') {
      throw requestValidationError(`${field}_must_be_string`);
    }
    const limit = REQUEST_FIELD_LIMITS[field];
    if (limit && input[alias].length > limit) {
      throw requestValidationError(`${field}_too_long`);
    }
  }
}

function validateOptionalObjectAliases(input, aliases, field) {
  for (const alias of aliases) {
    if (!(alias in input)) continue;
    if (!isPlainObject(input[alias])) {
      throw requestValidationError(`${field}_must_be_object`);
    }
  }
}

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function canonicalFieldName(value) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

function requestValidationError(code) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = 400;
  return error;
}

function validateConversationIds(input) {
  const aliases = [
    ['conversation_id', input.conversation_id],
    ['conversationId', input.conversationId],
    ['id', input.conversation?.id],
    ['conversation.conversation_id', input.conversation?.conversation_id],
    ['conversation.conversationId', input.conversation?.conversationId]
  ];
  for (const [field, value] of aliases) {
    if (value === undefined || value === null || value === '') continue;
    if (typeof value !== 'string') {
      throw requestValidationError('conversation_id_must_be_string');
    }
    if (!/^[a-z0-9][a-z0-9._:-]{0,179}$/iu.test(value)) {
      throw requestValidationError('conversation_id_invalid');
    }
  }
}

function normalizeScrollPercent(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(100, Math.max(0, parsed));
}

function normalizeModality(value) {
  return sanitizeContextString(value, 40).toLowerCase();
}

function normalizeConversation(conversation = {}) {
  return {
    session_id: sanitizeContextText(firstNonEmptyString(conversation.session_id, conversation.sessionId), 120),
    conversation_id: sanitizeContextText(firstNonEmptyString(conversation.conversation_id, conversation.conversationId, conversation.id), 180),
    last_intent: sanitizePageContextText(conversation.last_intent || conversation.lastIntent, 80),
    unresolved_issue: sanitizePageContextText(conversation.unresolved_issue || conversation.unresolvedIssue, 240),
    last_answer_summary: sanitizePageContextText(conversation.last_answer_summary || conversation.lastAnswerSummary, 500),
    preferred_language: sanitizeContextText(conversation.preferred_language || conversation.preferredLanguage, 40),
    last_confidence_label: sanitizeContextText(conversation.last_confidence_label || conversation.lastConfidenceLabel, 40)
  };
}

export function confidenceLabel(confidence, threshold) {
  if (confidence >= Math.max(0.85, threshold)) return 'high';
  if (confidence >= threshold) return 'medium';
  return 'low';
}

export function buildOpenActions({ citations, pageContext, responseLanguage }) {
  const actionLanguage = responseLanguage || 'en-US';
  const citationActions = citations
    .filter((citation) => citation.citation_allowed === true && isPublicDocumentationUrl(citation.url))
    .map((citation) => ({
      type: 'open_url',
      label: citation.title || citation.id || localizedText('open_evidence', actionLanguage),
      url: citation.url
    }));

  if (citationActions.length > 0) return citationActions;

  const pageUrl = normalizeSafeNavigationUrl(pageContext.url);
  if (pageUrl) {
    return [
      {
        type: 'open_url',
        label: localizedText('open_current_page', actionLanguage),
        url: pageUrl
      }
    ];
  }

  return [];
}

function normalizeSafeNavigationUrl(value) {
  if (typeof value !== 'string' || /[\\\u0000-\u001f\u007f-\u009f]/u.test(value)) return '';
  const candidate = value.trim();
  if (!candidate || candidate.length > 2_048 || candidate.startsWith('//')) return '';
  if (candidate.startsWith('/')) return candidate;
  try {
    const url = new URL(candidate);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return '';
    return url.toString();
  } catch {
    return '';
  }
}
