import crypto from 'node:crypto';
import {
  sanitizeContextText,
  sanitizePageContextText
} from '../agent/contextAudit.mjs';
import { normalizeAssistantEvents } from '../agent/eventStore.mjs';
import {
  canReadExactRuntimeScopedRecord,
  canReadRuntimeScopedRecord,
  identityScopeFromInput
} from '../security/identityScope.mjs';
import { attachPortMethods, createPortDescriptor } from './ports.mjs';
import { interactionEndpointDomain } from './interactionIdentity.mjs';

// This adapter is deliberately process-local. It makes the complete Agent
// package runnable on a laptop without silently pretending to be DynamoDB.
// Production keeps using the DynamoDB adapter selected by defaultRuntime.mjs.
export function createLocalRuntimeStorePorts(config = {}) {
  const state = {
    config,
    runs: new Map(),
    events: [],
    turns: [],
    interactions: new Map()
  };

  return {
    runs: createLocalRunStorePort(state),
    events: createLocalEventStorePort(state),
    conversations: createLocalConversationStorePort(state),
    interactions: createLocalInteractionStorePort(state)
  };
}

function createLocalRunStorePort(state) {
  return attachPortMethods(
    createPortDescriptor({
      kind: 'run_store',
      name: 'local-memory-run-store',
      version: 'runtime.local-memory.runs.v1',
      capabilities: ['idempotency', 'async-execution', 'identity-scope-fail-closed'],
      metadata: { source: 'process-memory', persistence: false }
    }),
    {
      async configure() {
        return { source: 'local-memory-run-store', persistence: false, runs: state.runs.size };
      },
      async ready() {
        return { ok: true, source: 'local-memory-run-store' };
      },
      async create(input = {}) {
        const idempotencyKey = String(input.idempotency_key || input.idempotencyKey || '').trim();
        const existing = idempotencyKey
          ? [...state.runs.values()].find(run => run.idempotency_key === idempotencyKey)
          : null;
        if (existing) return { run: existing, reused: true };
        const now = new Date().toISOString();
        const run = {
          id: `run_${crypto.randomUUID()}`,
          schema_version: 'assistant.run.v1',
          status: 'queued',
          created_at: now,
          updated_at: now,
          idempotency_key: idempotencyKey || null,
          input: safeValue(input),
          result: null,
          error: null
        };
        state.runs.set(run.id, run);
        return { run, reused: false };
      },
      async get(id) {
        return state.runs.get(String(id || '')) || null;
      },
      async execute(run, orchestrator) {
        const current = state.runs.get(run?.id) || run;
        try {
          current.status = 'running';
          current.result = await orchestrator.askAssistant(current.input);
          current.status = 'succeeded';
          current.updated_at = new Date().toISOString();
          return current;
        } catch (error) {
          return this.fail(current, error);
        }
      },
      async fail(run, error) {
        const current = state.runs.get(run?.id) || run;
        current.status = 'failed';
        current.error = { message: error?.message || 'assistant_run_execute_failed' };
        current.updated_at = new Date().toISOString();
        state.runs.set(current.id, current);
        return current;
      }
    }
  );
}

function createLocalEventStorePort(state) {
  return attachPortMethods(
    createPortDescriptor({
      kind: 'event_store',
      name: 'local-memory-event-store',
      version: 'runtime.local-memory.events.v1',
      capabilities: ['append', 'list', 'redaction', 'identity-scope-fail-closed'],
      metadata: { source: 'process-memory', persistence: false }
    }),
    {
      async record(input = {}) {
        const normalized = normalizeAssistantEvents(input);
        state.events.push(...normalized.events);
        return { ...normalized, source: 'local-memory-event-store' };
      },
      async list(input = {}) {
        const authContext = input.auth_context || input.authContext || {};
        const sessionId = String(input.session_id || input.sessionId || '').trim();
        const eventType = String(input.event_type || input.eventType || '').trim();
        const events = state.events
          .filter(event => canReadRuntimeScopedRecord(event.identity_scope, authContext))
          .filter(event => !sessionId || event.session_id === sessionId)
          .filter(event => !eventType || event.event_type === eventType)
          .sort((left, right) => String(right.received_at).localeCompare(String(left.received_at)))
          .slice(0, clamp(input.limit, 1, 100, 50));
        return {
          schema_version: 'assistant.events.list.v1',
          request_id: String(input.request_id || input.requestId || crypto.randomUUID()),
          events,
          pagination: { limit: events.length, returned: events.length, total_available: events.length },
          filters: { session_id: sessionId || null, event_type: eventType || null },
          source: 'local-memory-event-store'
        };
      },
      async clear() {
        state.events.length = 0;
      }
    }
  );
}

function createLocalConversationStorePort(state) {
  return attachPortMethods(
    createPortDescriptor({
      kind: 'conversation_store',
      name: 'local-memory-conversation-store',
      version: 'runtime.local-memory.conversations.v1',
      capabilities: ['turn-capture', 'search', 'analytics', 'redaction', 'identity-scope-fail-closed'],
      metadata: { source: 'process-memory', persistence: false }
    }),
    {
      async recordTurn(input = {}) {
        const turn = normalizeConversationTurn(input);
        state.turns.push(turn);
        return {
          ok: true,
          source: 'local-memory-conversation-store',
          turn: conversationTurnSummary(turn)
        };
      },
      async list(input = {}) {
        const authContext = input.auth_context || input.authContext || {};
        const exact = input.exact_identity_scope === true || input.exactIdentityScope === true;
        const canRead = exact ? canReadExactRuntimeScopedRecord : canReadRuntimeScopedRecord;
        const query = String(input.q || input.query || '').trim().toLowerCase();
        const intent = String(input.intent || '').trim();
        const fallback = parseOptionalBoolean(input.fallback);
        const limit = clamp(input.limit, 1, 100, 50);
        const cursor = decodeConversationCursor(
          input.cursor || input.next_cursor || input.nextCursor || ''
        );
        const grouped = groupTurns(state.turns.filter(turn => canRead(turn.identity_scope, authContext)));
        const conversations = [...grouped.values()]
          .filter(turns => !intent || turns.some(turn => turn.intent === intent))
          .filter(turns => fallback === null || turns.some(turn => turn.fallback === fallback))
          .filter(turns => !query || turns.some(turn => [
            turn.question,
            turn.answer,
            turn.intent,
            turn.page_context?.title,
            turn.page_context?.product_area,
            turn.page_context?.visible_section
          ].filter(Boolean).join(' ').toLowerCase().includes(query)))
          .map(conversationHistorySummary)
          .sort(compareConversationHistory);
        const pageStart = conversationPageStart(conversations, cursor);
        const page = conversations.slice(pageStart, pageStart + limit);
        const hasMore = pageStart + page.length < conversations.length;
        const nextCursor = hasMore && page.length > 0
          ? encodeConversationCursor(page.at(-1))
          : null;
        return {
          schema_version: 'assistant.conversations.list.v2',
          request_id: String(input.request_id || input.requestId || crypto.randomUUID()),
          conversations: page,
          pagination: {
            limit,
            returned: page.length,
            total_available: conversations.length,
            has_more: hasMore,
            next_cursor: nextCursor
          },
          filters: { q: query || null, intent: intent || null, fallback },
          source: 'local-memory-conversation-store'
        };
      },
      async get(input = {}) {
        const authContext = input.auth_context || input.authContext || {};
        const exact = input.exact_identity_scope === true || input.exactIdentityScope === true;
        const canRead = exact ? canReadExactRuntimeScopedRecord : canReadRuntimeScopedRecord;
        const conversationId = String(input.conversation_id || input.conversationId || '').trim();
        const turns = state.turns
          .filter(turn => turn.conversation_id === conversationId)
          .filter(turn => canRead(turn.identity_scope, authContext))
          .sort((left, right) => String(left.received_at).localeCompare(String(right.received_at)));
        const requestedLimit = Number(input.limit);
        const selectedTurns = Number.isInteger(requestedLimit) && requestedLimit > 0
          ? turns.slice(-Math.min(requestedLimit, 100))
          : turns;
        return {
          schema_version: 'assistant.conversation.detail.v1',
          request_id: String(input.request_id || input.requestId || crypto.randomUUID()),
          conversation_id: conversationId,
          turns: selectedTurns.map(publicConversationTurn),
          source: 'local-memory-conversation-store'
        };
      },
      async insights(input = {}) {
        const authContext = input.auth_context || input.authContext || {};
        const turns = state.turns.filter(turn => canReadRuntimeScopedRecord(turn.identity_scope, authContext));
        const counts = new Map();
        for (const turn of turns) counts.set(turn.intent || 'unknown', (counts.get(turn.intent || 'unknown') || 0) + 1);
        return {
          schema_version: 'assistant.conversation_insights.v1',
          request_id: String(input.request_id || input.requestId || crypto.randomUUID()),
          totals: { turns: turns.length, fallback: turns.filter(turn => turn.fallback).length },
          top_intents: [...counts.entries()].map(([value, count]) => ({ value, count })),
          top_product_areas: [],
          top_questions: [],
          skill_candidates: [],
          source: 'local-memory-conversation-store'
        };
      }
    }
  );
}

function createLocalInteractionStorePort(state) {
  return attachPortMethods(
    createPortDescriptor({
      kind: 'interaction_store',
      name: 'local-memory-interaction-store',
      version: 'runtime.local-memory.interactions.v1',
      capabilities: ['conversation-event-transaction', 'atomic-request-reservation', 'completed-request-replay', 'in-progress-request-detection'],
      metadata: { source: 'process-memory', persistence: false }
    }),
    {
      async reserve(input = {}) {
        const key = interactionKey(input.endpoint, input.input);
        if (!key) return { ok: true, skipped: true, reason: 'request_key_missing' };
        const requestHash = interactionRequestHash({
          endpoint: input.endpoint,
          input: input.input
        });
        const existing = state.interactions.get(key);
        if (existing && existing.requestHash !== requestHash) {
          throw localInteractionDuplicateError();
        }
        if (existing?.status === 'processing') return { ok: true, in_progress: true, status: 'processing' };
        if (existing?.response) {
          return { ok: true, replay: true, status: existing.status, http_status: existing.http_status || 200, response: existing.response };
        }
        const reservation = {
          ok: true,
          reserved: true,
          interactionKey: key,
          token: crypto.randomUUID(),
          requestHash
        };
        state.interactions.set(key, {
          status: 'processing',
          requestHash,
          reservation,
          response: null
        });
        return reservation;
      },
      async record(input = {}) {
        const conversation = input.conversation || {};
        const reservation = input.reservation?.reserved ? input.reservation : null;
        const key = interactionKey(conversation.endpoint, conversation.input);
        if (key && reservation && reservation.interactionKey !== key) {
          throw new Error('local_interaction_reservation_required');
        }
        const turn = normalizeConversationTurn(conversation);
        state.turns.push(turn);
        const normalizedEvents = normalizeAssistantEvents(input.event || {});
        state.events.push(...normalizedEvents.events);
        if (key) {
          state.interactions.set(key, {
            status: conversation.terminal_status || 'completed',
            requestHash: reservation?.requestHash || interactionRequestHash({
              endpoint: conversation.endpoint,
              input: conversation.input
            }),
            reservation: null,
            response: conversation.public_response || {},
            http_status: Number(conversation.http_status) || 200
          });
        }
        return {
          ok: true,
          reused: false,
          source: 'local-memory-interaction-store',
          request_id: turn.request_id,
          turn: conversationTurnSummary(turn),
          accepted_events: normalizedEvents.accepted
        };
      },
      async release(input = {}) {
        const reservation = input.reservation;
        if (!reservation?.interactionKey) return { ok: true, skipped: true, reason: 'reservation_missing' };
        const current = state.interactions.get(reservation.interactionKey);
        if (current?.reservation?.token !== reservation.token) {
          return { ok: true, skipped: true, reason: 'reservation_not_owned' };
        }
        state.interactions.delete(reservation.interactionKey);
        return { ok: true, released: true };
      }
    }
  );
}

function normalizeConversationTurn(input = {}) {
  const rawInput = input.input || {};
  const answer = input.answer || {};
  const scope = identityScopeFromInput(rawInput);
  const receivedAt = input.received_at || new Date().toISOString();
  const requestId = String(answer.request_id || rawInput.request_id || rawInput.requestId || crypto.randomUUID());
  const conversation = rawInput.conversation || {};
  const sessionId = String(rawInput.session_id || rawInput.sessionId || conversation.session_id || '').trim();
  const conversationId = String(rawInput.conversation_id || rawInput.conversationId || conversation.conversation_id || conversation.id || sessionId || requestId).trim();
  return {
    schema_version: 'assistant.conversation_turn.v1',
    id: input.id || `turn_${crypto.randomUUID()}`,
    conversation_id: conversationId,
    session_id: sessionId,
    request_id: requestId,
    received_at: receivedAt,
    endpoint: String(input.endpoint || '/v1/assistant/query'),
    caller: String(rawInput.caller || ''),
    identity_scope: scope,
    page_context: {
      title: sanitizePageContextText(rawInput.page_context?.title, 120),
      product_area: sanitizePageContextText(rawInput.page_context?.product_area, 80),
      visible_section: sanitizePageContextText(rawInput.page_context?.visible_section, 120)
    },
    question: clean(rawInput.message || rawInput.question || '', 4_000),
    answer: clean(answer.reply || '', 4_000),
    intent: String(answer.intent || ''),
    mode: String(answer.mode || 'answer'),
    fallback: Array.isArray(answer.tool_results) && answer.tool_results.some(item => item?.fallback),
    model: latestModel(answer),
    answer_source: String(answer.source || ''),
    knowledge: collectEvidence(answer)
  };
}

function latestModel(answer) {
  const tool = [...(Array.isArray(answer.tool_results) ? answer.tool_results : [])]
    .reverse()
    .find(item => String(item?.tool || '').startsWith('llm.')) || {};
  return {
    tool: String(tool.tool || ''),
    status: String(tool.status || ''),
    model: String(tool.model || ''),
    latency_ms: Number.isFinite(Number(tool.latency_ms)) ? Number(tool.latency_ms) : null
  };
}

function collectEvidence(answer) {
  return [...(Array.isArray(answer.evidence) ? answer.evidence : []), ...(Array.isArray(answer.citations) ? answer.citations : [])]
    .filter(item => item && typeof item === 'object' && item.citation_allowed === true)
    .slice(0, 8)
    .map(item => ({
      id: String(item.id || ''),
      document_id: String(item.document_id || item.id || ''),
      mount_id: String(item.mount_id || ''),
      canonical_id: String(item.canonical_id || ''),
      source: String(item.source || ''),
      title: String(item.title || ''),
      url: String(item.url || ''),
      visibility: 'customer'
    }));
}

function publicConversationTurn(turn) {
  return {
    schema_version: turn.schema_version,
    id: turn.id,
    conversation_id: turn.conversation_id,
    session_id: turn.session_id,
    request_id: turn.request_id,
    received_at: turn.received_at,
    caller: turn.caller,
    identity_scope: turn.identity_scope,
    page_context: turn.page_context,
    question: turn.question,
    answer: turn.answer,
    intent: turn.intent,
    mode: turn.mode,
    fallback: turn.fallback,
    model: turn.model,
    answer_source: turn.answer_source,
    knowledge: turn.knowledge
  };
}

function conversationTurnSummary(turn) {
  return {
    id: turn.id,
    conversation_id: turn.conversation_id,
    session_id: turn.session_id,
    request_id: turn.request_id,
    received_at: turn.received_at,
    intent: turn.intent,
    mode: turn.mode,
    fallback: turn.fallback,
    question: turn.question.slice(0, 180),
    answer_preview: turn.answer.slice(0, 220),
    page: {
      title: turn.page_context?.title || '',
      product_area: turn.page_context?.product_area || '',
      visible_section: turn.page_context?.visible_section || ''
    },
    model: turn.model,
    knowledge_count: turn.knowledge.length
  };
}

function groupTurns(turns) {
  const grouped = new Map();
  for (const turn of turns) {
    if (!grouped.has(turn.conversation_id)) grouped.set(turn.conversation_id, []);
    grouped.get(turn.conversation_id).push(turn);
  }
  return grouped;
}

function conversationHistorySummary(turns) {
  const ordered = [...turns].sort((left, right) => String(left.received_at).localeCompare(String(right.received_at)));
  const first = ordered[0];
  const latest = ordered.at(-1) || first;
  return {
    ...conversationTurnSummary(latest),
    conversation_id: latest.conversation_id,
    created_at: first.received_at,
    updated_at: latest.received_at,
    turn_count: ordered.length,
    title: first.question || latest.question,
    summary: latest.answer || latest.question,
    question: first.question || latest.question,
    answer_preview: latest.answer || latest.question
  };
}

function compareConversationHistory(left = {}, right = {}) {
  return String(right.updated_at || '').localeCompare(String(left.updated_at || ''))
    || String(left.conversation_id || '').localeCompare(String(right.conversation_id || ''));
}

function conversationPageStart(conversations = [], cursor = null) {
  if (!cursor) return 0;
  const index = conversations.findIndex(
    conversation => compareConversationHistory(conversation, cursor) > 0
  );
  return index === -1 ? conversations.length : index;
}

function encodeConversationCursor(conversation = {}) {
  const updatedAt = String(conversation.updated_at || '').trim();
  const conversationId = String(conversation.conversation_id || '').trim();
  if (!updatedAt || !conversationId) return null;
  return Buffer.from(JSON.stringify({
    v: 1,
    updated_at: updatedAt,
    conversation_id: conversationId
  })).toString('base64url');
}

function decodeConversationCursor(value = '') {
  const cursor = String(value || '').trim();
  if (!cursor) return null;
  if (cursor.length > 1024 || !/^[a-z0-9_-]+$/i.test(cursor)) {
    throw localStoreError('invalid_conversation_cursor', 400);
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const updatedAt = String(parsed?.updated_at || '').trim();
    const conversationId = String(parsed?.conversation_id || '').trim();
    if (parsed?.v !== 1 || !updatedAt || !conversationId) throw new Error('invalid_conversation_cursor');
    return { updated_at: updatedAt, conversation_id: conversationId };
  } catch {
    throw localStoreError('invalid_conversation_cursor', 400);
  }
}

function parseOptionalBoolean(value) {
  if (value === undefined || value === null || value === '') return null;
  if (value === true || /^(1|true|yes)$/iu.test(String(value))) return true;
  if (value === false || /^(0|false|no)$/iu.test(String(value))) return false;
  return null;
}

function interactionKey(endpoint, input = {}) {
  const replayKey = String(input.idempotency_key || input.idempotencyKey || input.request_id || input.requestId || '').trim();
  if (!replayKey) return '';
  const scope = identityScopeFromInput(input);
  return crypto.createHash('sha256').update(JSON.stringify({
    replayKey,
    endpoint: interactionEndpointDomain(endpoint),
    scope: [scope.tenant_id, scope.account_id, scope.user_id]
  })).digest('hex');
}

function interactionRequestHash({ endpoint = '', input = {} } = {}) {
  return crypto.createHash('sha256')
    .update(JSON.stringify(stableInteractionValue({
      endpoint: interactionEndpointDomain(endpoint),
      input
    })))
    .digest('hex');
}

function stableInteractionValue(value, key = '') {
  if (['request_id', 'requestId', 'idempotency_key', 'idempotencyKey'].includes(key)) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value
      .map(item => stableInteractionValue(item))
      .filter(item => item !== undefined);
  }
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map(itemKey => [itemKey, stableInteractionValue(value[itemKey], itemKey)])
      .filter(([, itemValue]) => itemValue !== undefined)
  );
}

function localInteractionDuplicateError() {
  const error = new Error('local_interaction_duplicate');
  error.code = 'local_interaction_duplicate';
  error.statusCode = 409;
  return error;
}

function localStoreError(code, statusCode) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function safeValue(value) {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.slice(0, 50).map(safeValue);
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 120).map(([key, item]) => [key, safeValue(item)]));
  return typeof value === 'string' ? clean(value, 4_000) : value;
}

function clean(value, maxLength) {
  return sanitizeContextText(value, maxLength);
}

function clamp(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}
