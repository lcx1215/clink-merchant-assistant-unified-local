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
import {
  compareTurns,
  decodeTurnCursor,
  encodeTurnCursor,
  firstNonEmptyString,
  isRouteSafeConversationId,
  safeCorrelationId
} from '../shared/strings.mjs';

const MAX_LOCAL_RECORDS = 20_000;
const MAX_LOCAL_RECORDS_PER_SCOPE = 2_000;
const MAX_LOCAL_MAP_RECORDS = 20_000;
const MAX_LOCAL_RECORD_BYTES = 128 * 1024;
const MAX_LOCAL_COLLECTION_BYTES = 16 * 1024 * 1024;
const MAX_LOCAL_MAP_BYTES = 16 * 1024 * 1024;
const MAX_LOCAL_INTERACTION_RESPONSE_BYTES = 256 * 1024;
const MAX_LOCAL_INTERACTION_CACHE_BYTES = 8 * 1024 * 1024;
const SENSITIVE_KEY_RE = /(secret|token|password|cookie|authorization|api[_-]?key|signing|credential|otp|private[_-]?key)/iu;
const PRIVATE_KEY_RE = /(?:^name$|email|phone|mobile|telephone|address|ssn|social[_-]?security(?:[_-]?number)?|dob|date[_-]?of[_-]?birth|(?:tenant|account|user|customer|client|contact|case|request|record|order|transaction|profile|subscription)[_-]?(?:id|no|number)|identity[_-]?scope|auth[_-]?context)/iu;

// This adapter is deliberately process-local. It makes the complete Agent
// package runnable on a laptop without silently pretending to be DynamoDB.
// Production keeps using the DynamoDB adapter selected by defaultRuntime.mjs.
export function createLocalRuntimeStorePorts(config = {}) {
  const state = {
    config,
    runs: new Map(),
    runsBytes: 0,
    runBytesByRecord: new WeakMap(),
    events: [],
    eventsBytes: 0,
    eventCountsByScope: new Map(),
    turns: [],
    turnsBytes: 0,
    turnCountsByScope: new Map(),
    recordBytesByObject: new WeakMap(),
    interactions: new Map(),
    interactionResponseBytes: 0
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
        const caller = sanitizeContextText(input.caller || '', 120);
        const identityScope = identityScopeFromInput(input);
        const scopeKey = JSON.stringify(identityScope);
        const existing = idempotencyKey
          ? [...state.runs.values()].find(run => (
              run.idempotency_key === idempotencyKey
              && sanitizeContextText(run.caller || '', 120) === caller
              && JSON.stringify(run.identity_scope || {}) === scopeKey
            ))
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
          caller: caller || null,
          identity_scope: identityScope,
          execution_context: {
            request_id: firstNonEmptyString(input.request_id, input.requestId)
              ? safeCorrelationId(input.request_id || input.requestId)
              : ''
          },
          input: safeValue(input),
          result: null,
          error: null
        };
        setBoundedMap(state, run.id, run);
        return { run, reused: false };
      },
      async get(id, options = {}) {
        const run = state.runs.get(String(id || '')) || null;
        const authContext = options.auth_context || options.authContext || {};
        return run && canReadExactRuntimeScopedRecord(run.identity_scope, authContext)
          ? run
          : null;
      },
      async execute(run, orchestrator) {
        const stored = state.runs.get(String(run?.id || ''));
        if (!stored) throw localStoreError('local_run_not_found', 404);
        if (stored.status !== 'queued') return structuredClone(stored);

        const current = structuredClone(stored);
        current.status = 'running';
        current.updated_at = new Date().toISOString();
        setBoundedMap(state, current.id, current);
        try {
          const executionInput = {
            ...current.input,
            request_id: current.execution_context?.request_id || current.id,
            auth_context: current.identity_scope,
            identity_scope: current.identity_scope
          };
          current.result = safeValue(await orchestrator.askAssistant(executionInput));
          current.status = 'succeeded';
          current.updated_at = new Date().toISOString();
          setBoundedMap(state, current.id, current);
          return current;
        } catch (error) {
          return this.fail(current, error);
        }
      },
      async fail(run, error) {
        const current = structuredClone(state.runs.get(run?.id) || run);
        current.status = 'failed';
        current.error = { message: sanitizePageContextText(error?.message || 'assistant_run_execute_failed', 500) };
        current.updated_at = new Date().toISOString();
        setBoundedMap(state, current.id, current);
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
        appendScopedRecords(state, 'events', 'eventCountsByScope', normalized.events);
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
        state.eventsBytes = 0;
        state.eventCountsByScope.clear();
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
        appendScopedRecords(state, 'turns', 'turnCountsByScope', [turn]);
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
        const limit = clamp(input.limit, 1, 100, 50);
        const cursor = decodeTurnCursor(input.cursor || '');
        const turns = state.turns
          .filter(turn => turn.conversation_id === conversationId)
          .filter(turn => canRead(turn.identity_scope, authContext))
          .sort(compareTurns);
        const paginated = input.page_direction === 'forward' || cursor !== null;
        const candidates = paginated
          ? turns.filter(turn => !cursor || compareTurns(turn, cursor) > 0).slice(0, limit + 1)
          : turns.slice(-limit);
        const selectedTurns = candidates.slice(0, limit);
        const hasMore = paginated && candidates.length > limit;
        return {
          schema_version: 'assistant.conversation.detail.v1',
          request_id: String(input.request_id || input.requestId || crypto.randomUUID()),
          conversation_id: conversationId,
          turns: selectedTurns.map(publicConversationTurn),
          pagination: {
            limit,
            returned: selectedTurns.length,
            has_more: hasMore,
            next_cursor: hasMore ? encodeTurnCursor(selectedTurns.at(-1)) : null
          },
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
        setBoundedInteraction(state, key, {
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
        if (key) {
          const active = state.interactions.get(key);
          if (
            !reservation
            || reservation.interactionKey !== key
            || active?.status !== 'processing'
            || active.reservation?.token !== reservation.token
            || active.requestHash !== reservation.requestHash
          ) {
            throw localStoreError('local_interaction_reservation_required', 409);
          }
        }
        if (key) assertBoundedInteractionResponse(conversation.public_response ?? {});
        const turn = normalizeConversationTurn(conversation);
        appendScopedRecords(state, 'turns', 'turnCountsByScope', [turn]);
        const normalizedEvents = normalizeAssistantEvents(input.event || {});
        appendScopedRecords(state, 'events', 'eventCountsByScope', normalizedEvents.events);
        if (key) {
          setBoundedInteraction(state, key, {
            status: conversation.terminal_status || 'completed',
            requestHash: reservation?.requestHash || interactionRequestHash({
              endpoint: conversation.endpoint,
              input: conversation.input
            }),
            reservation: null,
            response: conversation.public_response ?? {},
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
        deleteBoundedInteraction(state, reservation.interactionKey);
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
  const sessionId = firstNonEmptyString(rawInput.session_id, rawInput.sessionId, conversation.session_id, conversation.sessionId).trim();
  const explicitConversationId = firstNonEmptyString(
    rawInput.conversation_id,
    rawInput.conversationId,
    conversation.conversation_id,
    conversation.conversationId,
    conversation.id
  ).trim();
  const fallbackConversationId = isRouteSafeConversationId(sessionId)
    ? sessionId
    : isRouteSafeConversationId(requestId)
      ? requestId
      : crypto.randomUUID();
  const conversationId = explicitConversationId || fallbackConversationId;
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
    question: sanitizePageContextText(firstNonEmptyString(rawInput.message, rawInput.question, rawInput.quick_question), 4_000),
    answer: sanitizePageContextText(answer.reply || '', 4_000),
    intent: String(answer.intent || ''),
    mode: String(answer.mode || 'answer'),
    fallback: Array.isArray(answer.tool_results) && answer.tool_results.some(item => item?.fallback),
    model: latestModel(answer),
    answer_source: String(answer.source || ''),
    knowledge: collectEvidence(answer)
  };
}

function appendScopedRecords(state, recordsKey, countsKey, records) {
  const collection = state[recordsKey];
  const counts = state[countsKey];
  const bytesKey = `${recordsKey}Bytes`;
  const sizedRecords = records.map(record => ({ record, bytes: serializedBytes(record) }));
  if (sizedRecords.some(({ bytes }) => bytes > MAX_LOCAL_RECORD_BYTES)) {
    throw localStoreError('local_record_too_large', 413);
  }
  for (const { record, bytes } of sizedRecords) {
    const scopeKey = JSON.stringify(record.identity_scope || {});
    collection.push(record);
    state[bytesKey] += bytes;
    state.recordBytesByObject.set(record, bytes);
    counts.set(scopeKey, (counts.get(scopeKey) || 0) + 1);
    while ((counts.get(scopeKey) || 0) > MAX_LOCAL_RECORDS_PER_SCOPE) {
      const index = collection.findIndex(item => JSON.stringify(item.identity_scope || {}) === scopeKey);
      if (index < 0) break;
      removeScopedRecord(state, collection, counts, bytesKey, index);
    }
    while (collection.length > MAX_LOCAL_RECORDS || state[bytesKey] > MAX_LOCAL_COLLECTION_BYTES) {
      removeScopedRecord(state, collection, counts, bytesKey, 0);
    }
  }
}

function removeScopedRecord(state, collection, counts, bytesKey, index) {
  const [removed] = collection.splice(index, 1);
  state[bytesKey] = Math.max(0, state[bytesKey] - (state.recordBytesByObject.get(removed) || 0));
  const scopeKey = JSON.stringify(removed?.identity_scope || {});
  const remaining = (counts.get(scopeKey) || 1) - 1;
  if (remaining > 0) counts.set(scopeKey, remaining);
  else counts.delete(scopeKey);
}

function setBoundedMap(state, key, value) {
  const map = state.runs;
  const bytes = serializedBytes(value);
  if (bytes > MAX_LOCAL_RECORD_BYTES) {
    throw localStoreError('local_record_too_large', 413);
  }
  const existing = map.get(key);
  if (existing) {
    state.runsBytes = Math.max(0, state.runsBytes - (state.runBytesByRecord.get(existing) || 0));
  }
  map.delete(key);
  map.set(key, value);
  state.runBytesByRecord.set(value, bytes);
  state.runsBytes += bytes;
  while (map.size > MAX_LOCAL_MAP_RECORDS || state.runsBytes > MAX_LOCAL_MAP_BYTES) {
    const oldestKey = map.keys().next().value;
    const oldest = map.get(oldestKey);
    state.runsBytes = Math.max(0, state.runsBytes - (state.runBytesByRecord.get(oldest) || 0));
    map.delete(oldestKey);
  }
}

function serializedBytes(value) {
  try {
    return Buffer.byteLength(JSON.stringify(value) ?? 'null', 'utf8');
  } catch {
    throw localStoreError('local_record_not_serializable', 413);
  }
}

function setBoundedInteraction(state, key, value) {
  const responseBytes = assertBoundedInteractionResponse(value.response);

  deleteBoundedInteraction(state, key);
  const stored = { ...value, responseBytes };
  while (
    state.interactions.size >= MAX_LOCAL_MAP_RECORDS
    || state.interactionResponseBytes + responseBytes > MAX_LOCAL_INTERACTION_CACHE_BYTES
  ) {
    const oldestKey = state.interactions.keys().next().value;
    if (oldestKey === undefined) break;
    deleteBoundedInteraction(state, oldestKey);
  }
  state.interactions.set(key, stored);
  state.interactionResponseBytes += responseBytes;
}

function assertBoundedInteractionResponse(response) {
  if (response === null || response === undefined) return 0;
  let serialized;
  try {
    serialized = JSON.stringify(response);
  } catch {
    throw localStoreError('interaction_response_not_serializable', 413);
  }
  const bytes = Buffer.byteLength(serialized ?? 'null', 'utf8');
  if (bytes > MAX_LOCAL_INTERACTION_RESPONSE_BYTES) {
    throw localStoreError('interaction_response_too_large', 413);
  }
  return bytes;
}

function deleteBoundedInteraction(state, key) {
  const entry = state.interactions.get(key);
  if (!entry) return false;
  state.interactions.delete(key);
  state.interactionResponseBytes = Math.max(
    0,
    state.interactionResponseBytes - Number(entry.responseBytes || 0)
  );
  return true;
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
  const title = latest.question || latest.answer || latest.conversation_id;
  return {
    ...conversationTurnSummary(latest),
    conversation_id: latest.conversation_id,
    created_at: first.received_at,
    updated_at: latest.received_at,
    turn_count: ordered.length,
    title,
    summary: latest.answer || latest.question,
    question: title,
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

function safeValue(value, depth = 0) {
  if (depth > 64) return '[truncated]';
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.slice(0, 50).map(item => safeValue(item, depth + 1));
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).slice(0, 120).map(([key, item]) => [
    key,
    SENSITIVE_KEY_RE.test(key) || PRIVATE_KEY_RE.test(key) ? '[redacted]' : safeValue(item, depth + 1)
  ]));
  return typeof value === 'string' ? sanitizePageContextText(value, 4_000) : value;
}

function clean(value, maxLength) {
  return sanitizeContextText(value, maxLength);
}

function clamp(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}
