import {
  sanitizeContextText,
  sanitizePageContextText
} from './contextAudit.mjs';
import {
  canReadExactRuntimeScopedRecord,
  hasCompleteIdentityScope,
  identityScopeFromRecord
} from '../security/identityScope.mjs';

const MAX_MEMORY_TURNS = 20;
const MAX_MEMORY_CHARS = 12_000;

export async function hydrateConversationMemory(query = {}, runtime = {}) {
  const read = conversationMemoryReadRequest(query);
  if (!read || typeof runtime?.conversations?.get !== 'function') {
    return applyConversationMemoryResult(query, null, {
      status: 'skipped',
      conversationId: read?.conversation_id || ''
    });
  }

  try {
    const result = await runtime.conversations.get(read);
    return applyConversationMemoryResult(query, result, {
      status: 'loaded',
      conversationId: read.conversation_id
    });
  } catch {
    return applyConversationMemoryResult(query, null, {
      status: 'unavailable',
      conversationId: read.conversation_id
    });
  }
}

export function conversationMemoryReadRequest(query = {}) {
  const conversationId = conversationIdFor(query);
  const identityScope = query.identity_scope || query.auth_context || {};
  if (!conversationId || !hasCompleteIdentityScope(identityScope)) return null;
  return {
    conversation_id: conversationId,
    auth_context: identityScope,
    exact_identity_scope: true,
    limit: MAX_MEMORY_TURNS
  };
}

export function applyConversationMemoryResult(query = {}, result = null, {
  status = 'loaded',
  conversationId = ''
} = {}) {
  const identityScope = query.identity_scope || query.auth_context || {};
  const turns = status === 'loaded'
    ? (Array.isArray(result?.turns) ? result.turns : [])
        .filter((turn) => canReadExactRuntimeScopedRecord(
          identityScopeFromRecord(turn),
          identityScope
        ))
        .slice(-MAX_MEMORY_TURNS)
        .map(normalizeTurn)
    : [];
  return withConversationMemory(query, {
    status,
    conversation_id: conversationId,
    turns,
    text: compactTurns(turns)
  });
}

function conversationIdFor(query = {}) {
  const conversation = query.conversation || {};
  return sanitizeContextText(
    conversation.conversation_id
      || conversation.conversationId
      || conversation.id
      || conversation.session_id
      || conversation.sessionId
      || '',
    180
  );
}

function withConversationMemory(query, memory) {
  const latestTurn = memory.turns?.at(-1) || {};
  return {
    ...query,
    conversation: {
      ...(query.conversation || {}),
      ...(query.conversation?.last_answer_summary ? {} : { last_answer_summary: latestTurn.answer || '' })
    },
    conversation_memory: memory
  };
}

function normalizeTurn(turn = {}) {
  return {
    received_at: sanitizeContextText(turn.received_at, 40),
    request_id: sanitizeContextText(turn.request_id, 120),
    question: sanitizeContextText(turn.question, 4_000),
    answer: sanitizeContextText(
      turn.answer || turn.answer_preview,
      4_000
    ),
    intent: sanitizeContextText(turn.intent, 80),
    page_context: {
      title: sanitizePageContextText(turn.page_context?.title || turn.page?.title, 120),
      product_area: sanitizePageContextText(turn.page_context?.product_area || turn.page?.product_area, 80)
    },
    knowledge_refs: normalizeKnowledgeRefs(turn.knowledge)
  };
}

function compactTurns(turns = []) {
  if (turns.length === 0) return '';
  return turns.map((turn) => {
    const prefix = turn.page_context.title || turn.page_context.product_area;
    return [prefix, `用户:${turn.question}`, `助手:${turn.answer}`]
      .filter(Boolean)
      .join(' | ');
  }).join('\n').slice(-MAX_MEMORY_CHARS);
}

function normalizeKnowledgeRefs(knowledge = []) {
  return (Array.isArray(knowledge) ? knowledge : [])
    .map((item) => ({
      mount_id: sanitizeContextText(item.mount_id || item.mountId, 120),
      canonical_id: sanitizeContextText(item.canonical_id || item.canonicalId, 300),
      document_id: sanitizeContextText(
        item.document_id || item.documentId || item.id,
        300
      ),
      title: sanitizePageContextText(item.title, 200)
    }))
    .filter((item) => item.document_id || item.canonical_id);
}
