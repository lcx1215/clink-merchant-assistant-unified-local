import { normalizePublicDocumentationUrl } from '../../agent/publicSources.mjs';
import { sanitizeKnowledgeText, sanitizePageContextText } from '../../agent/contextAudit.mjs';
import { isCustomerVisibleKnowledge } from '../../agent/knowledgeVisibility.mjs';
import {
  canReadIdentityScopedRecord,
  identityScopeFromRecord
} from '../../security/identityScope.mjs';

export const KNOWLEDGE_TOOL_LIMITS = Object.freeze({
  maxRounds: 4,
  maxCalls: 8
});
const MAX_TOOL_ARGUMENT_CHARS = 8_192;

const TOOL_DEFINITIONS = Object.freeze([
  {
    name: 'list_knowledge_mounts',
    description: 'List the configured read-only knowledge sources, versions, roles, provenance, and document counts.',
    input_schema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: 'search_knowledge',
    description: 'Search configured read-only knowledge sources for targeted evidence. Translate or paraphrase the user topic when initial candidates are broad, ambiguous, or in another language; use an exact source URL when the supplied corpus provides one.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', minLength: 1, maxLength: 2_000 },
        mount_ids: {
          type: 'array',
          items: { type: 'string', minLength: 1, maxLength: 160 },
          maxItems: 4
        },
        limit: { type: 'integer', minimum: 1, maximum: 12 }
      },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    name: 'load_knowledge_document',
    description: 'Load one read-only knowledge document by its returned ID, optionally with adjacent documents for continuation context.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', minLength: 1, maxLength: 300 },
        mount_id: {
          type: 'string',
          maxLength: 160
        },
        include_adjacent: { type: 'boolean' }
      },
      required: ['id'],
      additionalProperties: false
    }
  }
]);
const RECOVERABLE_KNOWLEDGE_TOOL_ERRORS = new Set([
  'knowledge_document_id_required',
  'knowledge_document_not_found',
  'knowledge_mount_invalid',
  'llm_knowledge_tool_arguments_invalid'
]);

export function openAIKnowledgeTools() {
  return TOOL_DEFINITIONS.map((tool) => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: strictOpenAIInputSchema(tool.input_schema),
    strict: true
  }));
}

export function anthropicKnowledgeTools() {
  return TOOL_DEFINITIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.input_schema
  }));
}

function strictOpenAIInputSchema(schema = {}) {
  const properties = schema.properties || {};
  return {
    ...schema,
    required: Object.keys(properties)
  };
}

export function createKnowledgeToolSession({
  knowledgePort,
  signal,
  identityScope = {},
  onToolCall,
  limits = KNOWLEDGE_TOOL_LIMITS
} = {}) {
  const cache = new Map();
  const evidence = new Map();
  const receipts = [];
  const searchDocumentIds = new Set();
  const searchDocuments = new Map();
  let calls = 0;
  let pendingRecoveryTool = '';

  return {
    get enabled() {
      return hasKnowledgeTools(knowledgePort);
    },
    get usage() {
      return Object.freeze({
        calls
      });
    },
    get evidence() {
      return Object.freeze([...evidence.values()]);
    },
    get trace() {
      return Object.freeze({
        receipts: Object.freeze(receipts.map((item) => Object.freeze({ ...item }))),
        search_document_ids: Object.freeze([...searchDocumentIds]),
        search_documents: Object.freeze(
          [...searchDocuments.values()].map((item) => Object.freeze({ ...item }))
        ),
        pending_recovery_tool: pendingRecoveryTool
      });
    },
    async execute(name, rawArguments) {
      if (!hasKnowledgeTools(knowledgePort)) {
        throw toolError('llm_knowledge_tools_unavailable');
      }
      if (!TOOL_DEFINITIONS.some((tool) => tool.name === name)) {
        throw toolError('llm_knowledge_tool_unknown');
      }
      if (calls >= limits.maxCalls) {
        throw toolError('llm_knowledge_tool_call_limit_exceeded');
      }
      throwIfAborted(signal);
      let args;
      try {
        args = parseToolArguments(name, rawArguments);
      } catch (error) {
        calls += 1;
        await onToolCall?.({ name, cached: false });
        return recoverableToolErrorResult({
          error,
          name,
          receipts,
          setPendingRecoveryTool(value) {
            pendingRecoveryTool = value;
          }
        });
      }
      const cacheKey = `${name}:${stableJson(args)}`;
      calls += 1;
      await onToolCall?.({ name, cached: cache.has(cacheKey) });

      if (cache.has(cacheKey)) {
        receipts.push({ name, cached: true });
        return cache.get(cacheKey);
      }
      let result;
      try {
        result = await executeKnowledgeTool(knowledgePort, name, {
          ...args,
          identity_scope: identityScope,
          signal
        });
        result = projectCustomerVisibleToolResult(name, result, identityScope);
      } catch (error) {
        return recoverableToolErrorResult({
          error,
          name,
          receipts,
          setPendingRecoveryTool(value) {
            pendingRecoveryTool = value;
          }
        });
      }
      if (name === pendingRecoveryTool) pendingRecoveryTool = '';
      rememberPublicKnowledgeEvidence(evidence, result);
      for (const item of Array.isArray(result?.results) ? result.results : []) {
        const id = String(item?.canonical_id || item?.id || '').trim();
        if (!id) continue;
        searchDocumentIds.add(id);
        const mountId = String(item?.mount_id || '');
        searchDocuments.set(knowledgeEvidenceKey({ mount_id: mountId }, id), {
          id,
          document_id: String(item?.document_id || item?.id || ''),
          canonical_id: id,
          mount_id: mountId
        });
      }
      receipts.push({ name, cached: false });
      const serialized = JSON.stringify(result);
      cache.set(cacheKey, serialized);
      return serialized;
    }
  };
}

export function mergeKnowledgeEvidence(primary = [], additional = []) {
  const merged = new Map();
  for (const document of primary) {
    const id = String(document?.id || document?.canonical_id || '').trim();
    const key = knowledgeEvidenceKey(document, id);
    if (!id || merged.has(key)) continue;
    merged.set(key, document);
  }
  for (const document of additional) {
    const id = String(document?.id || document?.canonical_id || '').trim();
    if (!id) continue;
    const key = knowledgeEvidenceKey(document, id);
    merged.set(key, {
      ...(merged.get(key) || {}),
      ...document,
      retrieved_via_tool: true
    });
  }
  return [...merged.values()];
}

export function shouldForceKnowledgeSearch(query = {}, grounding = {}) {
  const retrieval = grounding.knowledge_retrieval || {};
  return Boolean(
    knowledgeToolsAllowed(grounding)
    && (
      !isStronglyGrounded(retrieval)
      || (
        retrieval.api_operation_query === true
        && retrieval.exact_api_operation_found !== true
      )
    )
    && isKnowledgeQuestion(query, grounding)
  );
}

export function knowledgeToolLoopContract(
  query = {},
  grounding = {},
  { toolsAvailable = true } = {}
) {
  const eligible = knowledgeToolsAllowed(grounding)
    && isKnowledgeQuestion(query, grounding);
  const active = eligible && toolsAvailable;
  return Object.freeze({
    schema_version: 'assistant.knowledge_tool_loop.v1',
    eligible,
    active,
    tools_available: Boolean(toolsAvailable),
    max_rounds: KNOWLEDGE_TOOL_LIMITS.maxRounds,
    max_calls: KNOWLEDGE_TOOL_LIMITS.maxCalls,
    initial_search_required: active && shouldForceKnowledgeSearch(query, grounding),
    sequence: Object.freeze([
      'search_knowledge',
      'load_knowledge_document',
      'search_knowledge'
    ]),
    continue_when: Object.freeze([
      'the answer is generic uncertainty or a retry-later fallback',
      'confidence is below the reliable-answer threshold',
      'the model requests low-confidence handoff for an answerable knowledge question',
      'public evidence exists but the answer selects no direct citation'
    ]),
    completion_conditions: Object.freeze([
      'answer the current question directly',
      'use exact loaded customer/public evidence for product and API facts',
      'select only directly supporting public citation ids',
      'keep all tools read-only'
    ])
  });
}

async function executeKnowledgeTool(knowledgePort, name, args) {
  if (name === 'list_knowledge_mounts') return knowledgePort.listMounts(args);
  if (name === 'search_knowledge') return knowledgePort.search(args);
  if (name === 'load_knowledge_document') return knowledgePort.loadDocument(args);
  throw toolError('llm_knowledge_tool_unknown');
}

function hasKnowledgeTools(port) {
  return Boolean(
    port?.status !== 'disabled'
    &&
    typeof port?.listMounts === 'function'
    && typeof port?.search === 'function'
    && typeof port?.loadDocument === 'function'
  );
}

function projectCustomerVisibleToolResult(name, value = {}, identityScope = {}) {
  const canRead = (document) => isCustomerVisibleKnowledge(document)
    && canReadIdentityScopedRecord(
      identityScopeFromRecord(document),
      identityScope
    );
  if (name === 'list_knowledge_mounts') {
    const mounts = (Array.isArray(value.mounts) ? value.mounts : [])
      .filter(canRead)
      .map((mount) => ({
        id: sanitizePageContextText(mount.id, 160),
        name: sanitizePageContextText(mount.name, 160),
        visibility: 'public',
        version: sanitizePageContextText(mount.version, 80),
        document_count: boundedCount(mount.document_count)
      }));
    return {
      schema_version: sanitizePageContextText(value.schema_version, 80),
      mounts,
      document_count: mounts.reduce((total, mount) => total + mount.document_count, 0)
    };
  }
  if (name === 'search_knowledge') {
    const results = (Array.isArray(value.results) ? value.results : [])
      .filter(canRead)
      .map(safeCustomerVisibleDocument);
    return {
      schema_version: sanitizePageContextText(value.schema_version, 80),
      query: sanitizePageContextText(value.query, 2_000),
      results,
      result_count: results.length
    };
  }
  if (name === 'load_knowledge_document') {
    const document = canRead(value.document)
      ? safeCustomerVisibleDocument(value.document)
      : null;
    const adjacentDocuments = (Array.isArray(value.adjacent_documents) ? value.adjacent_documents : [])
      .filter(canRead)
      .map(safeCustomerVisibleDocument);
    return {
      schema_version: sanitizePageContextText(value.schema_version, 80),
      status: document ? 'loaded' : 'not_found',
      document,
      adjacent_documents: adjacentDocuments,
      document_count: document ? 1 + adjacentDocuments.length : 0
    };
  }
  throw toolError('llm_knowledge_tool_unknown');
}

function safeCustomerVisibleDocument(document = {}) {
  const url = normalizePublicDocumentationUrl(document.url) || null;
  return {
    id: sanitizePageContextText(document.id || document.canonical_id, 300),
    document_id: sanitizePageContextText(document.document_id || document.id, 300),
    canonical_id: sanitizePageContextText(document.canonical_id || document.id, 300),
    mount_id: sanitizePageContextText(document.mount_id, 160),
    title: sanitizePageContextText(document.title, 300),
    heading_path: (Array.isArray(document.heading_path) ? document.heading_path : [])
      .map((item) => sanitizePageContextText(item, 300)),
    content: sanitizeKnowledgeText(document.content, Number.MAX_SAFE_INTEGER),
    content_excerpt: sanitizeKnowledgeText(document.content_excerpt, Number.MAX_SAFE_INTEGER),
    summary: sanitizeKnowledgeText(document.summary, Number.MAX_SAFE_INTEGER),
    visibility: 'public',
    customer_visible: true,
    citation_allowed: Boolean(url && document.citation_allowed !== false),
    url
  };
}

function boundedCount(value) {
  const count = Number(value);
  return Number.isInteger(count) ? Math.max(0, Math.min(count, 100_000)) : 0;
}

function recoverableToolErrorResult({
  error,
  name,
  receipts,
  setPendingRecoveryTool
}) {
  const code = String(error?.code || error?.message || '');
  if (!RECOVERABLE_KNOWLEDGE_TOOL_ERRORS.has(code)) throw error;
  const nextTool = recoveryToolFor(name);
  setPendingRecoveryTool(nextTool);
  receipts.push({
    name,
    cached: false,
    status: 'recoverable_error'
  });
  return JSON.stringify({
    schema_version: 'assistant.knowledge_tool_error.v1',
    status: 'recoverable_error',
    tool: name,
    error_code: code,
    retryable: true,
    next_tool: nextTool,
    guidance: nextTool === 'search_knowledge'
      ? 'Search the mounted knowledge again and use an ID and mount_id returned by that search.'
      : 'Retry the indicated read-only tool with one of its declared values.'
  });
}

function recoveryToolFor(name) {
  if (name === 'load_knowledge_document') return 'search_knowledge';
  if (name === 'list_knowledge_mounts') return 'list_knowledge_mounts';
  return 'search_knowledge';
}

function rememberPublicKnowledgeEvidence(target, result = {}) {
  const candidates = [
    ...(Array.isArray(result.results) ? result.results : []),
    result.document,
    ...(Array.isArray(result.adjacent_documents) ? result.adjacent_documents : [])
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (!isCustomerVisibleKnowledge(candidate)) continue;
    const url = normalizePublicDocumentationUrl(candidate.url);
    const id = String(candidate.id || candidate.canonical_id || '').trim();
    if (!id || !url || candidate.citation_allowed === false) continue;
    const mountId = String(candidate.mount_id || 'support-knowledge');
    const key = knowledgeEvidenceKey({ ...candidate, mount_id: mountId }, id);
    target.set(key, Object.freeze({
      ...candidate,
      id,
      canonical_id: String(candidate.canonical_id || id),
      document_id: String(candidate.document_id || id),
      mount_id: mountId,
      title: String(candidate.title || id),
      content: String(candidate.content || candidate.content_excerpt || candidate.summary || ''),
      source: String(candidate.source || 'configured_knowledge'),
      source_kind: String(candidate.source_kind || 'knowledge_tool'),
      retrieved_via_tool: true,
      url
    }));
  }
}

export function isKnowledgeSeekingMessage(value = '') {
  const text = String(value || '').trim();
  if (text.length < 2) return false;
  return Boolean(
    /[?？]/u.test(text)
    || /^(?:how|what|why|when|where|which|can|could|does|do|is|are)\b/iu.test(text)
    || /(?:怎么|如何|为什么|为何|哪里|哪儿|哪些|什么|是否|能否|可以|怎么办|流程|步骤|区别|配置|查看|查询)/u.test(text)
  );
}

function isKnowledgeQuestion(query = {}, grounding = {}) {
  const retrieval = grounding.knowledge_retrieval || {};
  return Boolean(
    isKnowledgeSeekingMessage(query.message || grounding.message)
    || isStronglyGrounded(retrieval)
    || retrieval.api_operation_query === true
    || retrieval.exact_api_operation_found === true
  );
}

function isStronglyGrounded(retrieval = {}) {
  const strongSignalAvailable = Object.hasOwn(
    retrieval,
    'strong_message_grounded_count'
  ) || Object.hasOwn(retrieval, 'strong_message_grounded');
  return strongSignalAvailable
    ? (
        Number(retrieval.strong_message_grounded_count) > 0
        || retrieval.strong_message_grounded === true
      )
    : (
        Number(retrieval.message_grounded_count) > 0
        || retrieval.message_grounded === true
      );
}

function knowledgeToolsAllowed(grounding = {}) {
  const intent = String(grounding.detection?.intent || '');
  if (['human_request', 'operator_action_request', 'security'].includes(intent)) {
    return false;
  }

  const escalation = grounding.support_escalation || {};
  if (!grounding.handoff && escalation.recommended !== true) return true;
  return String(escalation.reason || '') === 'required_knowledge_missing';
}

function parseToolArguments(name, value) {
  try {
    let serialized;
    if (value == null || value === '') {
      serialized = '{}';
    } else if (typeof value === 'string') {
      serialized = value;
    } else {
      const prototype = Object.getPrototypeOf(value);
      if (
        !value
        || typeof value !== 'object'
        || Array.isArray(value)
        || (prototype !== Object.prototype && prototype !== null)
      ) throw new Error('invalid');
      serialized = JSON.stringify(value);
    }
    if (typeof serialized !== 'string' || serialized.length > MAX_TOOL_ARGUMENT_CHARS) {
      throw new Error('invalid');
    }
    const parsed = JSON.parse(serialized);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid');
    }
    return validateToolArguments(name, parsed);
  } catch {
    throw toolError('llm_knowledge_tool_arguments_invalid');
  }
}

function validateToolArguments(name, value) {
  const definition = TOOL_DEFINITIONS.find((tool) => tool.name === name);
  const schema = definition?.input_schema;
  if (!schema || Object.keys(value).some((key) => !Object.hasOwn(schema.properties, key))) {
    throw new Error('invalid');
  }
  for (const required of schema.required || []) {
    if (!Object.hasOwn(value, required)) throw new Error('invalid');
  }
  for (const [key, item] of Object.entries(value)) {
    const rule = schema.properties[key];
    if (rule.type === 'string') {
      if (
        typeof item !== 'string'
        || item.length < (rule.minLength || 0)
        || item.length > (rule.maxLength || Number.MAX_SAFE_INTEGER)
      ) throw new Error('invalid');
    } else if (rule.type === 'array') {
      if (!Array.isArray(item) || item.length > (rule.maxItems || Number.MAX_SAFE_INTEGER)) {
        throw new Error('invalid');
      }
      if (rule.items?.type === 'string' && item.some((entry) => (
        typeof entry !== 'string'
        || entry.length < (rule.items.minLength || 0)
        || entry.length > (rule.items.maxLength || Number.MAX_SAFE_INTEGER)
      ))) throw new Error('invalid');
    } else if (rule.type === 'integer') {
      if (
        !Number.isInteger(item)
        || item < (rule.minimum ?? Number.MIN_SAFE_INTEGER)
        || item > (rule.maximum ?? Number.MAX_SAFE_INTEGER)
      ) throw new Error('invalid');
    } else if (rule.type === 'boolean' && typeof item !== 'boolean') {
      throw new Error('invalid');
    }
  }
  return value;
}

function knowledgeEvidenceKey(document = {}, id = '') {
  const mount = String(
    document.mount_id || document.source || document.sourcePath || 'unmounted'
  ).trim();
  return JSON.stringify([mount, id]);
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => (
      `${JSON.stringify(key)}:${stableJson(value[key])}`
    )).join(',')}}`;
  }
  return JSON.stringify(value);
}

function throwIfAborted(signal) {
  if (!signal?.aborted) return;
  throw signal.reason || Object.assign(new Error('request_cancelled'), {
    name: 'AbortError',
    code: 'request_cancelled'
  });
}

function toolError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
