import { createDefaultRuntime } from '../runtime/defaultRuntime.mjs';
import {
  assessSupportEscalation,
  allowsUngroundedAnswer,
  buildIntentProfile,
  detectIntent,
  handoffDecision,
  isDirectOtherUserDataRequest,
  isUnsupportedQuestion
} from './intents.mjs';
import { assembleAnswerGrounding } from './grounding.mjs';
import {
  buildAssistantAssignment,
  buildAssistantSession
} from './assignment.mjs';
import {
  buildContextAudit,
  sanitizeBusinessContextForModel,
  sanitizeKnowledgeText,
  sanitizePageContextText
} from './contextAudit.mjs';
import {
  buildOpenActions,
  confidenceLabel,
  normalizeAssistantQuery
} from './assistantFlow.mjs';
import {
  applyConversationMemoryResult,
  conversationMemoryReadRequest
} from './conversationMemory.mjs';
import {
  advanceRunContext,
  createRunContext
} from './runContext.mjs';
import { localizedText } from './language.mjs';
import { normalizePublicDocumentationUrl } from './publicSources.mjs';
import { isCustomerVisibleKnowledge } from './knowledgeVisibility.mjs';
import {
  canReadIdentityScopedRecord,
  canReadExactRuntimeScopedRecord,
  identityScopeFromRecord
} from '../security/identityScope.mjs';
import {
  customerVisibleReply,
  hasUnsafeExecutionClaim
} from '../runtime/modelOutput.mjs';
import { createWorkflowIoTracker } from './workflowIo.mjs';
import { withOptionalAbortSignal } from '../shared/abort.mjs';

const MAX_MODEL_REPLY_CHARS = 64_000;
const MODEL_REPLY_DELTA_CHUNK_CHARS = 80;

export function createOrchestrator(config, runtime = createDefaultRuntime(config)) {
  return {
    async askAssistant(input, stream = {}) {
      const query = normalizeAssistantQuery(input);
      return answerAssistant(query, config, runtime, stream);
    },

    async suggestContextCards(input) {
      return runtime.contextCards.select(input);
    },

    async answer(query, stream = {}) {
      return answerAssistant(normalizeAssistantQuery(query), config, runtime, stream);
    }
  };
}

async function answerAssistant(query, config, runtime, stream = {}) {
  const workflowIo = stream.workflowIo || createWorkflowIoTracker({
    runContext: ensureReservedRunContext(
      stream.runContext,
      query.request_id,
      config.workflowEnhancements?.ioDetailEnabled
    ),
    onStep: stream.onRunStep
  });
  workflowIo.advance('classified');
  const controlDetection = detectIntent(query);
  const controlIntentProfile = buildIntentProfile(query, controlDetection);
  const controlHandoffDecision = assessSupportEscalation(query, {
    detection: controlDetection
  });
  const suppressModelReplyDeltas = controlHandoffDecision.type === 'explicit_human_request';
  let answer;
  let answerHandoffDecision = controlHandoffDecision;
  let effectiveQuery = query;
  let grounding = null;

  if (isUnsupportedQuestion(query)) {
    answerHandoffDecision = handoffDecision();
    answer = unsupportedQuestionAnswer(query, config);
  } else if (
    controlIntentProfile.scope === 'other_user'
    && isDirectOtherUserDataRequest(query)
  ) {
    answerHandoffDecision = handoffDecision({
      priority: 'P0',
      type: 'sensitive_or_high_risk',
      reason: 'other_user_data'
    });
    answer = otherUserDataBoundaryAnswer(query, config);
  } else {
    const groundingRead = await readGroundingPorts({
      query,
      runtime,
      workflowIo,
      includePrivateContext: controlIntentProfile.scope !== 'other_user',
      signal: stream.signal
    });
    effectiveQuery = groundingRead.query;
    grounding = typeof runtime.grounding?.assemble === 'function'
      ? runtime.grounding.assemble(effectiveQuery, {
          detection: controlDetection,
          intentProfile: controlIntentProfile,
          knowledge: groundingRead.knowledge,
          business_context: groundingRead.businessContext,
          validation: groundingRead.validation,
          pageContext: effectiveQuery.page_context
        })
      : assembleAnswerGrounding(effectiveQuery, {
          detection: controlDetection,
          intentProfile: controlIntentProfile,
          knowledge: groundingRead.knowledge,
          business_context: groundingRead.businessContext,
          validation: groundingRead.validation,
          pageContext: effectiveQuery.page_context
        });
    answerHandoffDecision = grounding.support_escalation;
    workflowIo.advance('grounded');
    let replyDeltaBuffer = '';
    let modelAnswer;
    let countedModelRequests = 0;
    const modelStarted = Date.now();
    const modelGrounding = customerModelGrounding(grounding);
    try {
      modelAnswer = await runtime.model.generateAnswer(effectiveQuery, withOptionalAbortSignal({
        config,
        grounding: modelGrounding,
        runContext: workflowIo.current(),
        page_context: effectiveQuery.page_context,
        onReplyDelta: typeof stream.onReplyDelta === 'function'
          ? async (delta) => {
              if (suppressModelReplyDeltas) return;
              const chunk = String(delta || '');
              if (replyDeltaBuffer.length + chunk.length > MAX_MODEL_REPLY_CHARS) {
                throw new Error('model_reply_too_large');
              }
              replyDeltaBuffer += chunk;
            }
          : undefined,
        onModelRequest() {
          countedModelRequests += 1;
          workflowIo.count('model_calls');
        },
        onKnowledgeToolCall() {
          workflowIo.count('knowledge_tool_calls');
        }
      }, stream.signal));
      if (countedModelRequests === 0) workflowIo.count('model_calls');
      workflowIo.record('model_generate', {
        status: 'ok',
        attempts: 1,
        latencyMs: Date.now() - modelStarted,
        queueMs: modelQueueMs(modelAnswer)
      });
    } catch (error) {
      if (countedModelRequests === 0) workflowIo.count('model_calls');
      workflowIo.record('model_generate', {
        status: isAbortError(error) ? 'cancelled' : 'error',
        attempts: 1,
        latencyMs: Date.now() - modelStarted,
        reason: safeModelFailureReason(error)
      });
      if (isAbortError(error)) {
        error.runContext = workflowIo.current();
        throw error;
      }
      modelAnswer = degradedModelAnswer({
        config,
        grounding: modelGrounding,
        error,
        responseLanguage: effectiveQuery.response_language
      });
    }
    if (!String(modelAnswer?.reply || '').trim() && replyDeltaBuffer) {
      modelAnswer = { ...modelAnswer, reply: replyDeltaBuffer };
    }
    modelAnswer = enforceModelPortOutputPolicy(
      modelAnswer,
      effectiveQuery.response_language
    );
    if (typeof stream.onReplyDelta === 'function' && !suppressModelReplyDeltas) {
      for (const chunk of replyChunks(modelAnswer.reply)) {
        await stream.onReplyDelta(chunk);
      }
    }
    recordAnswerBoundaryIo(workflowIo, modelAnswer);
    answer = {
      ...modelAnswer,
      intent: grounding.detection.intent,
      skill_context: grounding.skill_context
    };
    workflowIo.advance('generated');
  }

  if (workflowIo.current().state === 'classified') {
    workflowIo.advance('grounded');
    workflowIo.advance('generated');
  }
  answer = await filterCustomerAnswerEvidence(answer, grounding, {
    runtime,
    query: effectiveQuery,
    workflowIo,
    signal: stream.signal
  });
  answerHandoffDecision = resolveRecoveredKnowledgeHandoff({
    answer,
    decision: answerHandoffDecision,
    grounding,
    config
  });
  answer = withHandoffDecision(answer, answerHandoffDecision, config);
  answer = withConciseExplicitHandoffReply(answer, effectiveQuery.response_language);
  const effectiveAnswer = (!isReliable(answer, config) || answer.needs_handoff)
    ? withSupportSuggestion(answer, effectiveQuery.response_language)
    : answer;
  const envelope = withAssistantEnvelope({
    answer: effectiveAnswer,
    query: effectiveQuery,
    config
  });
  workflowIo.advance('validated');

  return {
    ...envelope,
    run_context: workflowIo.current()
  };
}

function customerModelGrounding(grounding = {}) {
  const fullKnowledge = grounding.full_knowledge_context || {};
  const knowledge = (Array.isArray(grounding.knowledge) ? grounding.knowledge : [])
    .filter(isCustomerVisibleKnowledge)
    .map(customerKnowledgeDocument);
  const mounts = (Array.isArray(fullKnowledge.mounts) ? fullKnowledge.mounts : [])
    .filter(isCustomerVisibleKnowledge)
    .map(customerKnowledgeMount);
  const documents = (Array.isArray(fullKnowledge.documents) ? fullKnowledge.documents : [])
    .filter(isCustomerVisibleKnowledge)
    .map(customerKnowledgeDocument);
  return {
    ...grounding,
    knowledge,
    knowledge_retrieval: customerKnowledgeRetrieval(
      grounding.knowledge_retrieval,
      knowledge
    ),
    skills: [],
    skill_context: {
      schema_version: 'assistant.skill_context.v1',
      status: 'unavailable',
      skills: [],
      available_ids: [],
      context_chars: 0
    },
    business_context: sanitizeBusinessContextForModel(grounding.business_context),
    full_knowledge_context: {
      schema_version: 'assistant.full_knowledge.v1',
      mode: fullKnowledge.mode === 'full_reassembled_context'
        ? 'full_reassembled_context'
        : 'unavailable',
      mounts,
      documents,
      document_count: documents.length,
      context_chars: documents.reduce(
        (total, document) => total + String(document.content || '').length,
        0
      )
    }
  };
}

function customerKnowledgeDocument(document = {}) {
  const url = normalizePublicDocumentationUrl(document.url) || null;
  return {
    id: sanitizePageContextText(document.id || document.canonical_id, 300),
    document_id: sanitizePageContextText(document.document_id || document.id, 300),
    canonical_id: sanitizePageContextText(document.canonical_id || document.id, 300),
    mount_id: sanitizePageContextText(document.mount_id, 160),
    source: sanitizePageContextText(document.source || document.sourcePath, 160),
    source_kind: sanitizePageContextText(document.source_kind || document.sourceKind, 120),
    title: sanitizePageContextText(document.title, 300),
    heading_path: (Array.isArray(document.heading_path) ? document.heading_path : [])
      .slice(0, 12)
      .map((item) => sanitizePageContextText(item, 200)),
    content: sanitizeKnowledgeText(document.content, 100_000),
    summary: sanitizeKnowledgeText(document.summary, 2_000),
    content_excerpt: sanitizeKnowledgeText(document.content_excerpt, 2_000),
    visibility: 'customer',
    customer_visible: true,
    evidence_role: 'public_reference',
    message_grounded: document.message_grounded === true,
    strong_message_match: document.strong_message_match === true,
    exact_api_match: document.exact_api_match === true,
    citation_allowed: Boolean(url && document.citation_allowed !== false),
    url
  };
}

function customerKnowledgeRetrieval(metadata = {}, documents = []) {
  const messageGroundedCount = documents.filter((document) => document.message_grounded).length;
  const strongMessageGroundedCount = documents.filter(
    (document) => document.strong_message_match
  ).length;
  return {
    schema_version: 'assistant.knowledge_retrieval.v2',
    candidate_count: documents.length,
    selected_count: documents.length,
    context_chars: documents.reduce(
      (total, document) => total + document.content.length,
      0
    ),
    deduplicated_count: 0,
    message_grounded_count: messageGroundedCount,
    message_grounded: messageGroundedCount > 0,
    strong_message_grounded_count: strongMessageGroundedCount,
    strong_message_grounded: strongMessageGroundedCount > 0,
    api_operation_query: metadata.api_operation_query === true,
    exact_api_operation_found: documents.some((document) => (
      document.source_kind === 'openapi' && document.exact_api_match
    )),
    api_operation_found: documents.some((document) => document.source_kind === 'openapi')
  };
}

function customerKnowledgeMount(mount = {}) {
  return {
    id: sanitizePageContextText(mount.id, 160),
    name: sanitizePageContextText(mount.name, 160),
    uri: sanitizePageContextText(mount.uri, 240),
    role: sanitizePageContextText(mount.role, 120),
    version: sanitizePageContextText(mount.version, 80),
    document_count: Number.isInteger(Number(mount.document_count))
      ? Math.max(0, Number(mount.document_count))
      : 0,
    visibility: 'customer',
    customer_visible: true
  };
}

async function filterCustomerAnswerEvidence(answer = {}, grounding = {}, {
  runtime,
  query,
  workflowIo,
  signal
} = {}) {
  const groundedKnowledge = [
    ...(Array.isArray(grounding?.knowledge) ? grounding.knowledge : []),
    ...(Array.isArray(grounding?.full_knowledge_context?.documents)
      ? grounding.full_knowledge_context.documents
      : []),
  ].filter(isCustomerVisibleKnowledge);
  const allowedKnowledge = [
    ...groundedKnowledge,
    ...await loadTrustedAdapterKnowledgeEvidence({
      candidates: answer.audit_knowledge,
      groundedKnowledge,
      knowledgePort: runtime?.knowledge,
      identityScope: query?.identity_scope || query?.auth_context || {},
      citations: answer.citations,
      workflowIo,
      signal
    })
  ];
  const citations = (Array.isArray(answer.citations) ? answer.citations : [])
    .flatMap((citation) => {
      if (!citation || typeof citation !== 'object') return [];
      const citationIds = new Set([
        citation.id,
        citation.document_id,
        citation.canonical_id
      ].map((value) => String(value || '').trim()).filter(Boolean));
      const citationUrl = normalizePublicDocumentationUrl(citation.url);
      const document = allowedKnowledge.find((item) => {
        const url = normalizePublicDocumentationUrl(item.url);
        if (!url || (citationUrl && citationUrl !== url)) return false;
        const ids = [item.id, item.document_id, item.canonical_id]
          .map((value) => String(value || '').trim())
          .filter(Boolean);
        return ids.some((id) => citationIds.has(id)) || citationUrl === url;
      });
      if (!document) return [];

      const url = normalizePublicDocumentationUrl(document.url);
      const safeCitation = {
        source: sanitizePageContextText(
          document.source || document.sourcePath || 'configured_knowledge',
          160
        ),
        id: sanitizePageContextText(
          document.id || document.canonical_id || document.document_id || url,
          300
        ),
        ...(document.document_id
          ? { document_id: sanitizePageContextText(document.document_id, 300) }
          : {}),
        ...(document.mount_id
          ? { mount_id: sanitizePageContextText(document.mount_id, 160) }
          : {}),
        ...(document.canonical_id
          ? { canonical_id: sanitizePageContextText(document.canonical_id, 300) }
          : {}),
        title: sanitizePageContextText(document.title || document.id || url, 300),
        url,
        citation_allowed: true,
        visibility: 'customer'
      };
      return [safeCitation];
    });
  return {
    ...answer,
    citations,
    audit_knowledge: allowedKnowledge,
    skill_context: {
      schema_version: 'assistant.skill_context.v1',
      status: 'unavailable',
      skills: [],
      available_ids: [],
      context_chars: 0,
      execution_allowed: false
    }
  };
}

async function loadTrustedAdapterKnowledgeEvidence({
  candidates,
  groundedKnowledge,
  knowledgePort,
  identityScope,
  citations,
  workflowIo,
  signal
} = {}) {
  if (!Array.isArray(candidates) || typeof knowledgePort?.loadDocument !== 'function') return [];
  const groundedIds = new Set(groundedKnowledge.flatMap(knowledgeRecordIds));
  const citedIds = new Set((Array.isArray(citations) ? citations : [])
    .flatMap(knowledgeRecordIds));
  const citedUrls = new Set((Array.isArray(citations) ? citations : [])
    .map(citation => normalizePublicDocumentationUrl(citation?.url))
    .filter(Boolean));
  const seenIds = new Set();
  const verified = [];
  for (const candidate of candidates.slice(0, 8)) {
    if (!candidate || typeof candidate !== 'object') continue;
    const candidateIds = knowledgeRecordIds(candidate);
    const candidateUrl = normalizePublicDocumentationUrl(candidate.url);
    if (!candidateIds.some(value => citedIds.has(value))
      && (!candidateUrl || !citedUrls.has(candidateUrl))) continue;
    const id = candidateIds.find(value => !groundedIds.has(value));
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    try {
      workflowIo?.count('knowledge_reads');
      const result = await knowledgePort.loadDocument(withOptionalAbortSignal({
        id,
        ...(typeof candidate.mount_id === 'string' && candidate.mount_id.trim()
          ? { mount_id: candidate.mount_id.trim().slice(0, 120) }
          : {}),
        identity_scope: identityScope
      }, signal));
      const document = result?.document;
      if (!isCustomerVisibleKnowledge(document)
        || !canReadIdentityScopedRecord(
          identityScopeFromRecord(document),
          identityScope
        )
        || document.citation_allowed === false
        || !normalizePublicDocumentationUrl(document.url)) continue;
      verified.push(document);
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  return verified;
}

function knowledgeRecordIds(record = {}) {
  return [record.id, record.document_id, record.canonical_id]
    .map(value => typeof value === 'string' ? value.trim().slice(0, 300) : '')
    .filter(Boolean);
}

async function readGroundingPorts({
  query,
  runtime,
  workflowIo,
  includePrivateContext = true,
  signal
}) {
  assertGroundingPorts(runtime);
  const message = String(query.message || '');
  const pageContext = query.page_context || {};
  const conversationRead = includePrivateContext
    ? conversationMemoryReadRequest(query)
    : null;
  const hasBusinessContextPort = includePrivateContext
    && typeof runtime?.tools?.loadBusinessContext === 'function';
  const hasSupportValidationPort = includePrivateContext
    && typeof runtime?.tools?.validateSupportInput === 'function';
  if (conversationRead && typeof runtime?.conversations?.get !== 'function') {
    throw runtimePortError('conversations.get');
  }
  const started = Array.from({ length: 4 }, () => Date.now());
  const reads = await Promise.allSettled([
    conversationRead
      ? runtime.conversations.get(withOptionalAbortSignal(conversationRead, signal))
      : Promise.resolve(null),
    runtime.knowledge.retrieve(withOptionalAbortSignal({
      message,
      path: undefined,
      identity_scope: query.identity_scope || query.auth_context,
      pageContext,
      conversation: query.conversation
    }, signal)),
    hasBusinessContextPort
      ? runtime.tools.loadBusinessContext(withOptionalAbortSignal({
      user: query.user || {},
      intent: 'general_support',
      message,
      authContext: query.auth_context
      }, signal))
      : Promise.resolve(unavailableBusinessContext()),
    hasSupportValidationPort
      ? runtime.tools.validateSupportInput(withOptionalAbortSignal({
          user: query.user || {},
          message,
          authContext: query.auth_context,
          pageContext
        }, signal))
      : Promise.resolve([])
  ]);
  workflowIo.count('knowledge_reads');
  if (hasBusinessContextPort) workflowIo.count('tool_reads');
  if (hasSupportValidationPort) workflowIo.count('tool_reads');
  if (conversationRead) {
    workflowIo.count('conversation_reads');
  }
  recordGroundingIo(workflowIo, 'conversation_read', reads[0], started[0], {
    skipped: !conversationRead
  });
  recordGroundingIo(workflowIo, 'knowledge_read', reads[1], started[1]);
  recordGroundingIo(workflowIo, 'business_context_read', reads[2], started[2]);
  recordGroundingIo(workflowIo, 'support_validation', reads[3], started[3], {
    skipped: !hasSupportValidationPort
  });
  const conversation = conversationRead
    ? applyConversationMemoryResult(query, settledValue(reads[0]), {
        status: reads[0].status === 'fulfilled' ? 'loaded' : 'unavailable',
        conversationId: conversationRead.conversation_id
      })
    : applyConversationMemoryResult(query, null, {
        status: 'skipped',
        conversationId: ''
      });
  const failed = reads[1].status === 'rejected' ? reads[1] : null;
  if (failed) {
    const error = failed.reason instanceof Error
      ? failed.reason
      : new Error('grounding_port_failed');
    error.runContext = workflowIo.current();
    throw error;
  }
  return {
    query: conversation,
    knowledge: filterKnowledgeForRequester(
      settledValue(reads[1]),
      query.identity_scope || query.auth_context || {}
    ),
    businessContext: reads[2].status === 'fulfilled'
      ? scopeBusinessContext(
          settledValue(reads[2]),
          query.identity_scope || query.auth_context || {}
        )
      : { ...unavailableBusinessContext(), error: 'adapter_unavailable' },
    validation: reads[3].status === 'fulfilled'
      ? normalizeSupportValidation(settledValue(reads[3]))
      : [{ status: 'unavailable' }]
  };
}

function scopeBusinessContext(context, requesterScope) {
  if (!canReadExactRuntimeScopedRecord(
    businessContextIdentityScope(context),
    requesterScope
  )) {
    return unavailableBusinessContext();
  }
  return context;
}

function businessContextIdentityScope(context) {
  if (!context || typeof context !== 'object' || Array.isArray(context)) return {};
  const metadata = context.metadata && typeof context.metadata === 'object'
    && !Array.isArray(context.metadata)
    ? context.metadata
    : {};
  const scopeAliases = [
    'identity_scope', 'identityScope', 'auth_context', 'authContext',
    'access_scope', 'accessScope'
  ];
  const declared = {};
  for (const key of scopeAliases) {
    if (Object.hasOwn(context, key)) declared[key] = context[key];
    if (Object.hasOwn(metadata, key)) {
      declared.metadata = { ...declared.metadata, [key]: metadata[key] };
    }
  }
  const scope = Object.keys(declared).length > 0
    ? identityScopeFromRecord(declared)
    : identityScopeFromRecord(context);
  for (const key of ['tenant_id', 'account_id', 'user_id']) {
    if (Object.hasOwn(context, key) && context[key] !== scope[key]) {
      return { scoped: true, source: 'conflicting_record_scope' };
    }
  }
  if (Object.hasOwn(context, 'scoped') && context.scoped !== scope.scoped) {
    return { scoped: true, source: 'conflicting_record_scope' };
  }
  return scope;
}

function filterKnowledgeForRequester(knowledge, requesterScope = {}) {
  if (!Array.isArray(knowledge)) return [];
  const canRead = (document) => {
    if (!document || typeof document !== 'object' || Array.isArray(document)) return false;
    return canReadIdentityScopedRecord(identityScopeFromRecord(document), requesterScope);
  };
  const filtered = knowledge.filter(canRead);
  const fullContext = knowledge.full_knowledge_context;
  if (fullContext && typeof fullContext === 'object' && !Array.isArray(fullContext)) {
    filtered.full_knowledge_context = {
      ...fullContext,
      mounts: (Array.isArray(fullContext.mounts) ? fullContext.mounts : []).filter(canRead),
      documents: (Array.isArray(fullContext.documents) ? fullContext.documents : []).filter(canRead)
    };
  }
  if (knowledge.retrieval_meta && typeof knowledge.retrieval_meta === 'object') {
    filtered.retrieval_meta = knowledge.retrieval_meta;
  }
  return filtered;
}

function enforceModelPortOutputPolicy(answer = {}, responseLanguage = 'zh-CN') {
  const safeAnswer = answer && typeof answer === 'object' && !Array.isArray(answer)
    ? answer
    : {};
  const rawReply = String(safeAnswer.reply || '');
  const customerVisible = rawReply.length > MAX_MODEL_REPLY_CHARS
    ? {
        reply: localizedText('customer_visible_fallback', responseLanguage),
        status: 'replaced_internal_terms'
      }
    : customerVisibleReply(rawReply, responseLanguage);
  const unsafeExecutionClaim = hasUnsafeExecutionClaim(customerVisible.reply);
  const toolResults = safeModelToolResults(safeAnswer.tool_results);
  return {
    ...safeAnswer,
    reply: unsafeExecutionClaim
      ? localizedText('execution_boundary', responseLanguage)
      : customerVisible.reply,
    confidence: Number.isFinite(Number(safeAnswer.confidence))
      ? Math.max(0, Math.min(1, Number(safeAnswer.confidence)))
      : 0,
    needs_handoff: Boolean(safeAnswer.needs_handoff
      || unsafeExecutionClaim
      || customerVisible.status),
    citations: unsafeExecutionClaim ? [] : safeAnswer.citations,
    source: safeModelLabel(safeAnswer.source, 'runtime:model:adapter'),
    knowledge_base: sanitizePageContextText(safeAnswer.knowledge_base || '', 160),
    tool_results: [
      ...toolResults,
      ...(customerVisible.status || unsafeExecutionClaim ? [{
        tool: 'model.answerBoundary',
        status: unsafeExecutionClaim ? 'replaced_internal_terms' : customerVisible.status,
        reason: unsafeExecutionClaim
          ? 'unsafe_execution_claim_replaced'
          : customerVisible.status === 'redacted_internal_terms'
            ? 'customer_visible_internal_terms_redacted'
            : 'customer_visible_internal_terms'
      }] : [])
    ]
  };
}

function safeModelToolResults(value) {
  return (Array.isArray(value) ? value : [])
    .slice(0, 32)
    .flatMap((result) => {
      if (!result || typeof result !== 'object' || Array.isArray(result)) return [];
      const tool = safeModelLabel(result.tool, '');
      const status = safeModelToken(result.status, 48);
      if (!tool || !status) return [];
      const safe = { tool, status };
      const schemaVersion = safeModelToken(result.schema_version, 80);
      const reason = safeModelToken(result.reason, 120);
      const apiStyle = safeModelToken(result.api_style, 40);
      if (schemaVersion) safe.schema_version = schemaVersion;
      if (reason) safe.reason = reason;
      if (apiStyle) safe.api_style = apiStyle;
      if (typeof result.fallback === 'boolean') safe.fallback = result.fallback;
      for (const key of ['queued_ms', 'latency_ms', 'attempts']) {
        const number = Number(result[key]);
        if (Number.isFinite(number) && number >= 0 && number <= 86_400_000) {
          safe[key] = number;
        }
      }
      return [safe];
    });
}

function safeModelLabel(value, fallback) {
  if (typeof value !== 'string' || value.length > 160) return fallback;
  const normalized = sanitizePageContextText(value, 160);
  return normalized === value && /^[a-z][a-z0-9:_.+-]*$/i.test(value)
    ? value
    : fallback;
}

function safeModelToken(value, maxLength) {
  if (typeof value !== 'string' || value.length > maxLength) return '';
  const normalized = sanitizePageContextText(value, maxLength);
  return normalized === value && /^[a-z][a-z0-9_.-]*$/i.test(value)
    ? value
    : '';
}

function replyChunks(reply = '') {
  const characters = Array.from(String(reply || ''));
  const chunks = [];
  for (let index = 0; index < characters.length; index += MODEL_REPLY_DELTA_CHUNK_CHARS) {
    chunks.push(characters.slice(index, index + MODEL_REPLY_DELTA_CHUNK_CHARS).join(''));
  }
  return chunks;
}

function normalizeSupportValidation(value) {
  return Array.isArray(value) ? value : [];
}

function assertGroundingPorts(runtime = {}) {
  if (typeof runtime?.knowledge?.retrieve !== 'function') {
    throw runtimePortError('knowledge.retrieve');
  }
}

function unavailableBusinessContext() {
  return {
    source: 'not-connected',
    account: null,
    records: [],
    note: 'No host business-data adapter is connected.'
  };
}

function settledValue(result) {
  return result.status === 'fulfilled' ? result.value : undefined;
}

function runtimePortError(port) {
  const error = new Error(`runtime_port_missing:${port}`);
  error.code = 'runtime_port_missing';
  return error;
}

function degradedModelAnswer({
  config,
  grounding,
  error,
  responseLanguage
} = {}) {
  const reason = safeModelFailureReason(error);
  const replyKey = degradedReplyKey(grounding);
  return {
    reply: localizedText(replyKey, responseLanguage || grounding?.response_language),
    intent: grounding?.detection?.intent || 'general_support',
    confidence: 0,
    needs_handoff: true,
    citations: degradedPublicCitations(grounding?.knowledge),
    audit_knowledge: grounding?.knowledge || [],
    tool_results: [{
      tool: 'model.gateway',
      status: 'error',
      fallback: true,
      reason
    }],
    source: 'runtime:model:degraded',
    knowledge_base: config.assistant.knowledgeBase,
    response_strategy: grounding?.response_strategy || {},
    model_gateway: {
      schema_version: 'model.gateway.v1',
      provider: 'configured-provider',
      fallback: true,
      reason
    }
  };
}

function degradedPublicCitations(knowledge = []) {
  const seenUrls = new Set();
  const citations = [];
  for (const item of Array.isArray(knowledge) ? knowledge : []) {
    if (!isCustomerVisibleKnowledge(item)) continue;
    const url = normalizePublicDocumentationUrl(item?.url);
    if (!url || seenUrls.has(url)) continue;
    seenUrls.add(url);
    const citation = {
      id: item.id || item.canonical_id || url,
      ...(item.document_id ? { document_id: item.document_id } : {}),
      ...(item.mount_id ? { mount_id: item.mount_id } : {}),
      ...(item.canonical_id ? { canonical_id: item.canonical_id } : {}),
      title: item.title || 'support Documentation',
      source: item.source || 'configured_knowledge',
      url
    };
    Object.defineProperty(citation, 'citation_allowed', { value: true });
    citations.push(citation);
    if (citations.length >= 2) break;
  }
  return citations;
}

function recordAnswerBoundaryIo(workflowIo, answer = {}) {
  const boundary = (answer.tool_results || []).find((result) => (
    result?.tool === 'model.answerBoundary'
  ));
  const modelFallback = (answer.tool_results || []).some((result) => (
    result?.fallback === true
    && /^(?:llm|model)\./i.test(String(result?.tool || ''))
  ));
  workflowIo.record('answer_boundary', {
    status: boundary?.status === 'replaced_internal_terms'
      ? 'error'
      : (modelFallback ? 'skipped' : 'ok'),
    attempts: 1,
    latencyMs: 0,
    reason: boundary?.reason || (modelFallback ? 'model_degraded' : '')
  });
}

function degradedReplyKey(grounding = {}) {
  const intent = String(grounding.detection?.intent || 'general_support');
  const scope = String(grounding.intent_profile?.scope || 'general');
  const escalationType = String(grounding.support_escalation?.type || '');

  if (scope === 'other_user') return 'other_user_data';
  if (intent === 'human_request') return 'human_requested';
  if (intent === 'operator_action_request') return 'operator_action';
  if (intent === 'security') return 'security_boundary';
  if (escalationType === 'production_incident_or_high_impact') {
    return 'production_incident';
  }
  return 'model_degraded';
}

function safeModelFailureReason(error) {
  if (error?.name === 'AbortError') return 'timeout';
  return String(error?.code || 'provider_error')
    .replace(/[^a-zA-Z0-9_.:-]/g, '_')
    .slice(0, 80);
}

function ensureReservedRunContext(value, requestId, ioDetailEnabled = false) {
  if (value) {
    if (value.state !== 'reserved') {
      const error = new Error(`run_context_expected_reserved:${value.state || 'missing'}`);
      error.code = error.message;
      throw error;
    }
    return value;
  }
  let context = createRunContext({ requestId, ioDetailEnabled });
  context = advanceRunContext(context, 'authorized');
  return advanceRunContext(context, 'reserved');
}

function recordGroundingIo(workflowIo, operation, result, started, {
  skipped = false
} = {}) {
  if (skipped) {
    workflowIo.record(operation, {
      status: 'skipped',
      attempts: 0,
      latencyMs: 0
    });
    return;
  }
  const error = result.status === 'rejected' ? result.reason : null;
  workflowIo.record(operation, {
    status: error ? (isAbortError(error) ? 'cancelled' : 'error') : 'ok',
    attempts: 1,
    latencyMs: Date.now() - started,
    reason: error ? safeModelFailureReason(error) : ''
  });
}

function modelQueueMs(answer = {}) {
  const gatewayResult = [...(answer.tool_results || [])]
    .reverse()
    .find(item => item?.tool === 'model.gateway');
  return Number.isFinite(Number(gatewayResult?.queued_ms))
    ? Number(gatewayResult.queued_ms)
    : 0;
}

function isAbortError(error) {
  return error?.name === 'AbortError'
    || ['request_cancelled', 'client_disconnected'].includes(String(error?.code || ''));
}

function isReliable(answer, config) {
  if (answer.needs_handoff) return false;
  if (answerBoundaryReplacement(answer)) return false;
  if (answer.response_strategy?.answer_mode === 'clarification') return true;
  if (answer.response_strategy?.answer_mode === 'knowledge_explanation') return true;
  if ((answer.confidence ?? 0) < config.assistant.confidenceThreshold) return false;
  if (answer.response_strategy?.answer_mode === 'open_answer') return true;
  if (hasDeterministicAnswerPolish(answer)) return true;
  if (allowsUngroundedAnswer(answer.intent)) return true;
  if (!Array.isArray(answer.citations) || answer.citations.length === 0) return false;
  return true;
}

function hasDeterministicAnswerPolish(answer = {}) {
  return (answer.tool_results || []).some((result) => result.tool === 'model.answerPolisher'
    && result.status === 'overrode_low_risk_reply');
}

function withAssistantEnvelope({ answer, query, config }) {
  const reliable = isReliable(answer, config);
  const mode = 'answer';
  const evidence = (answer.citations || []).map((citation) => ({
      source: citation.source || 'unknown',
      id: citation.id || citation.title || '',
      ...(citation.document_id ? { document_id: citation.document_id } : {}),
      ...(citation.mount_id ? { mount_id: citation.mount_id } : {}),
      ...(citation.canonical_id ? { canonical_id: citation.canonical_id } : {}),
      title: citation.title || citation.id || '',
      url: citation.url || null,
      citation_allowed: true,
      visibility: 'customer'
    }));
  const hasAuditKnowledge = Array.isArray(answer.audit_knowledge)
    && answer.audit_knowledge.length > 0;
  const auditEvidence = (hasAuditKnowledge
    ? answer.audit_knowledge.filter(isCustomerVisibleKnowledge)
    : answer.citations || []).map((citation) => ({
      source: citation.source || 'unknown',
      id: citation.id || citation.title || '',
      ...(citation.document_id ? { document_id: citation.document_id } : {}),
      ...(citation.mount_id ? { mount_id: citation.mount_id } : {}),
      ...(citation.canonical_id ? { canonical_id: citation.canonical_id } : {}),
      title: citation.title || citation.id || '',
      url: citation.url || null,
      citation_allowed: true,
      visibility: 'customer'
    }));
  const session = buildAssistantSession({ query });
  const assignment = buildAssistantAssignment({
    query,
    answer,
    evidence,
    session
  });
  const contextAudit = withoutLegacyAssignmentFields(buildContextAudit({
    query,
    evidence: auditEvidence,
    skills: answer.skill_context?.skills || [],
    skillContext: answer.skill_context,
    assignment,
    detection: {
      intent: answer.intent,
      confidence: answer.confidence
    },
    source: 'assistant_query'
  }));

  return {
    schema_version: 'assistant.response.v1',
    request_id: query.request_id,
    idempotency_key: query.idempotency_key || null,
    caller: query.caller || null,
    experiment: query.experiment || null,
    session,
    assignment,
    mode,
    product: config.assistant.product,
    knowledge_base: answer.knowledge_base || config.assistant.knowledgeBase,
    reply: answer.reply,
    intent: answer.intent,
    confidence: answer.confidence,
    confidence_label: confidenceLabel(answer.confidence ?? 0, config.assistant.confidenceThreshold),
    has_reliable_answer: reliable,
    evidence,
    citations: answer.citations || [],
    actions: buildOpenActions({
      citations: answer.citations || [],
      pageContext: query.page_context,
      responseLanguage: query.response_language
    }),
    model_status: modelStatus(answer),
    ...(handoffProjection(answer.handoff_decision)
      ? { handoff: handoffProjection(answer.handoff_decision) }
      : {}),
    tool_results: answer.tool_results || [],
    page_context_used: {
      title: query.page_context.title,
      product_area: query.page_context.product_area,
      entity_type: query.page_context.entity_type,
      entity_id: query.page_context.entity_id,
      visible_section: query.page_context.visible_section,
      scroll_percent: query.page_context.scroll_percent
    },
    context_audit: contextAudit,
    source: answer.source || 'native-assembled'
  };
}

function withSupportSuggestion(answer = {}, responseLanguage) {
  if (answer.handoff_decision?.type === 'explicit_human_request') return answer;
  const reply = String(answer.reply || '').trim();
  const suggestion = localizedText('support_suggestion', responseLanguage);
  if (!reply) {
    return {
      ...answer,
      reply: suggestion
    };
  }
  if (!answer.needs_handoff || mentionsHumanSupport(reply)) return answer;
  return {
    ...answer,
    reply: `${reply}\n\n${suggestion}`
  };
}

function withConciseExplicitHandoffReply(answer = {}, responseLanguage) {
  if (answer.handoff_decision?.type !== 'explicit_human_request') return answer;
  return {
    ...answer,
    reply: localizedText('human_requested', responseLanguage),
    citations: []
  };
}

function mentionsHumanSupport(reply = '') {
  return /(?:联系|咨询|转接|转到|寻找|找)(?:人工|客服|支持)|人工(?:客服|支持)|contact support|human agent|support agent|live agent|representative/i.test(
    String(reply || '')
  );
}

function withHandoffDecision(answer = {}, decision = handoffDecision(), config = {}) {
  const effectiveDecision = decision?.recommended
    ? decision
    : unreliableAnswerDecision(answer, config);
  return {
    ...answer,
    needs_handoff: effectiveDecision.recommended,
    handoff_decision: effectiveDecision
  };
}

function resolveRecoveredKnowledgeHandoff({
  answer = {},
  decision = handoffDecision(),
  grounding = {},
  config = {}
} = {}) {
  if (
    decision.recommended !== true
    || String(decision.reason || '') !== 'required_knowledge_missing'
    || answer.model_output?.structured !== true
    || answer.model_output?.needs_handoff === true
    || answerBoundaryReplacement(answer)
    || Number(answer.confidence ?? 0)
      < Number(config.assistant?.confidenceThreshold ?? 0.68)
  ) {
    return decision;
  }

  const initialIds = new Set(
    (grounding?.knowledge || []).map((item) => String(item?.id || '')).filter(Boolean)
  );
  const recoveredCitation = (answer.citations || []).some((citation) => (
    Boolean(normalizePublicDocumentationUrl(citation?.url))
    && Boolean(citation?.id)
    && !initialIds.has(String(citation.id))
  ));
  return recoveredCitation ? handoffDecision() : decision;
}

function unreliableAnswerDecision(answer = {}, config = {}) {
  if (answerBoundaryReplacement(answer)) {
    return handoffDecision({
      priority: 'P2',
      type: 'agent_unable_to_resolve_reliably',
      reason: 'answer_boundary_replaced'
    });
  }
  const modelOutputInvalid = answer.model_output?.handoff_reason === 'structured_output_invalid'
    || (answer.tool_results || []).some((result) => (
      result?.tool === 'model.structuredOutput'
      && ['invalid', 'invalid_output'].includes(String(result.status || ''))
    ));
  if (modelOutputInvalid) {
    return handoffDecision({
      priority: 'P2',
      type: 'agent_unable_to_resolve_reliably',
      reason: 'model_output_invalid'
    });
  }

  const modelUnavailable = answer.model_gateway?.fallback === true
    || /(?:missing-provider|model:degraded|\+degraded)$/i.test(String(answer.source || ''))
    || (answer.tool_results || []).some((result) => (
      /^(?:llm\.|model\.(?:gateway|providerSlot))/.test(String(result?.tool || ''))
      && (
        result?.fallback === true
        || ['error', 'missing', 'unavailable'].includes(String(result?.status || ''))
      )
    ));
  if (modelUnavailable) {
    return handoffDecision({
      priority: 'P2',
      type: 'agent_unable_to_resolve_reliably',
      reason: 'model_unavailable'
    });
  }

  const modelDecision = modelSuggestedHandoffDecision(answer, config);
  if (modelDecision.recommended) return modelDecision;

  return handoffDecision();
}

const MODEL_HANDOFF_REASON_ALIASES = Object.freeze({
  account_specific_state_required: 'account_specific_state_required',
  backend_diagnostics_required: 'backend_diagnostics_required',
  cannot_verify_account_state: 'cannot_verify_account_state',
  channel_confirmation_required: 'cannot_verify_account_state',
  conflicting_information: 'conflicting_information',
  evidence_conflict: 'conflicting_information',
  explicit_human_request: 'explicit_human_request',
  human_authority_required: 'human_authority_required',
  manual_review_required: 'human_authority_required',
  production_incident_or_high_impact: 'production_incident_or_high_impact',
  repeated_unresolved_issue: 'repeated_unresolved_issue',
  required_knowledge_missing: 'required_knowledge_missing',
  support_channel_requested: 'explicit_human_request',
  sensitive_or_high_risk: 'sensitive_or_high_risk'
});

const LOW_CONFIDENCE_MODEL_HANDOFF_REASONS = new Set([
  'low_confidence',
  'model_uncertain',
  'insufficient_evidence',
  'incomplete_evidence'
]);

function modelSuggestedHandoffDecision(answer = {}, config = {}) {
  if (!modelRequestedHandoff(answer)) return handoffDecision();
  const reason = normalizeModelHandoffReason(answer.model_output?.handoff_reason);
  if (!reason) return handoffDecision();
  const lowConfidenceReason = LOW_CONFIDENCE_MODEL_HANDOFF_REASONS.has(reason);
  const confidenceThreshold = Number(config.assistant?.confidenceThreshold ?? 0.68);
  const lowConfidence = Number(answer.confidence ?? 1) < confidenceThreshold;
  const hasCitations = Array.isArray(answer.citations) && answer.citations.length > 0;
  if (lowConfidenceReason && (!lowConfidence || hasCitations)) {
    return handoffDecision();
  }
  return handoffDecision(modelHandoffDecisionForReason(reason));
}

function modelRequestedHandoff(answer = {}) {
  return answer.model_output?.needs_handoff === true
    || (
      answer.needs_handoff === true
      && answer.model_output?.structured === true
    );
}

function normalizeModelHandoffReason(reason = '') {
  const normalized = String(reason || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!normalized) return '';
  return MODEL_HANDOFF_REASON_ALIASES[normalized]
    || (LOW_CONFIDENCE_MODEL_HANDOFF_REASONS.has(normalized) ? normalized : '');
}

function modelHandoffDecisionForReason(reason) {
  if (reason === 'sensitive_or_high_risk') {
    return {
      priority: 'P0',
      type: 'sensitive_or_high_risk',
      reason
    };
  }
  if (reason === 'production_incident_or_high_impact') {
    return {
      priority: 'P0',
      type: 'production_incident_or_high_impact',
      reason
    };
  }
  if ([
    'account_specific_state_required',
    'backend_diagnostics_required',
    'human_authority_required'
  ].includes(reason)) {
    return {
      priority: 'P1',
      type: 'human_authority_or_judgment_required',
      reason
    };
  }
  if (reason === 'explicit_human_request') {
    return {
      priority: 'P2',
      type: 'explicit_human_request',
      reason
    };
  }
  return {
    priority: 'P2',
    type: 'agent_unable_to_resolve_reliably',
    reason
  };
}

function handoffProjection(decision = {}) {
  if (decision.recommended !== true) return null;
  return {
    recommended: true,
    priority: decision.priority,
    type: decision.type,
    reason: decision.reason
  };
}

function withoutLegacyAssignmentFields(audit = {}) {
  const assignment = audit.provenance?.assignment;
  if (!assignment) return audit;
  const {
    owner_queue: _ownerQueue,
    suggested_agent: _suggestedAgent,
    handoff_recommended: _handoffRecommended,
    ...safeAssignment
  } = assignment;
  return {
    ...audit,
    provenance: {
      ...audit.provenance,
      assignment: safeAssignment
    }
  };
}

function modelStatus(answer = {}) {
  const gatewayStatus = answer.model_gateway || {};
  const providerTool = [...(answer.tool_results || [])]
    .reverse()
    .find(item => String(item?.tool || '').startsWith('llm.') && item.fallback);
  const gatewayTool = [...(answer.tool_results || [])]
    .reverse()
    .find(item => item?.tool === 'model.gateway');
  const boundaryTool = answerBoundaryReplacement(answer);
  const degraded = Boolean(
    gatewayStatus.fallback
    || providerTool?.fallback
    || gatewayTool?.fallback
    || boundaryTool
  );
  const reason = boundaryTool
    ? 'answer_boundary_replaced'
    : publicModelDegradationReason(
        providerTool?.reason || gatewayTool?.reason || gatewayStatus.reason || ''
      );

  return {
    schema_version: 'assistant.model_status.v1',
    degraded,
    ...(degraded ? { reason } : {})
  };
}

function answerBoundaryReplacement(answer = {}) {
  return [...(answer.tool_results || [])]
    .reverse()
    .find(item => (
      item?.tool === 'model.answerBoundary'
      && item?.status === 'replaced_internal_terms'
    ));
}

function publicModelDegradationReason(reason = '') {
  const text = String(reason || '').toLowerCase();
  if (/timeout/.test(text)) return 'timeout';
  if (/no_grounding/.test(text)) return 'no_grounding';
  if (/missing.*(api|key|base|model)|not_configured/.test(text)) return 'missing_model_config';
  if (/queue_full/.test(text)) return 'model_queue_full';
  if (/queue_timeout/.test(text)) return 'model_queue_timeout';
  if (/answer_boundary_replaced/.test(text)) return 'answer_boundary_replaced';
  return 'provider_error';
}

function unsupportedQuestionAnswer(query, config) {
  return {
    reply: localizedText('unsupported_question', query.response_language),
    intent: 'unsupported_question',
    confidence: 1,
    needs_handoff: false,
    citations: [],
    tool_results: [
      {
        tool: 'assistant.topicBoundary',
        status: 'blocked',
        reason: 'unsupported_question'
      }
    ],
    source: 'native-assembled',
    knowledge_base: config.assistant.knowledgeBase
  };
}

function otherUserDataBoundaryAnswer(query, config) {
  return {
    reply: localizedText('other_user_data', query.response_language),
    intent: 'security',
    confidence: 1,
    needs_handoff: true,
    citations: [],
    tool_results: [{
      tool: 'assistant.accessBoundary',
      status: 'blocked',
      reason: 'other_user_data'
    }],
    source: 'native-assembled',
    knowledge_base: config.assistant.knowledgeBase
  };
}
