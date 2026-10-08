import { normalizePublicDocumentationUrl } from '../agent/publicSources.mjs';
import { isCustomerVisibleKnowledge } from '../agent/knowledgeVisibility.mjs';
import { sanitizePageContextText } from '../agent/contextAudit.mjs';
import { localizedText } from '../agent/language.mjs';

const MIN_CITATION_RELEVANCE_SCORE = 3;
const CITATION_STOP_TERMS = new Set([
  'about',
  'add',
  'after',
  'also',
  'and',
  'api',
  'are',
  'can',
  'support',
  'create',
  'current',
  'docs',
  'documentation',
  'for',
  'from',
  'guide',
  'how',
  'into',
  'manage',
  'need',
  'page',
  'please',
  'the',
  'then',
  'this',
  'through',
  'use',
  'using',
  'what',
  'when',
  'with',
  'you',
  'your',
  '什么',
  '以后',
  '可以',
  '如何',
  '当前',
  '怎么',
  '怎样',
  '我们',
  '支持',
  '是否',
  '然后',
  '现在',
  '用来',
  '这个',
  '进入',
  '需要'
]);
const ZH_SOURCE_LINE_RE = /(?:^|\n)\s*(?:资料来源|参考资料|来源)\s*[:：][\s\S]*$/u;
const EN_SOURCE_LINE_RE = /(?:^|\n)\s*(?:Sources?|References?)\s*:\s*[\s\S]*$/iu;
const TRAILING_REFERENCE_LINE_RE = /(?:^|\n)\s*(?:参考|Reference)\s+(?:knowledge base|configured knowledge|知识库：)[\s\S]*$/iu;

const INTERNAL_REPLY_MARKERS = Object.freeze([
  /\bcontext_audit\b/i,
  /\btool_results\b/i,
  /\bconfirm_tool\b/i,
  /\bconfirm_args\b/i,
  /\baudit_knowledge\b/i,
  /\brun_context\b/i,
  /\bresponse_strategy\b/i,
  /\bmodel_output\b/i,
  /\bidentity_scope\b/i,
  /\bauth_context\b/i,
  /\bcontrol_response_guidance\b/i,
  /\borchestrator_reentries\b/i,
  /\bassistant\.run_context\.v1\b/i,
  /\bmodel\.answer\.v1\b/i,
  /\b(?:list_knowledge_mounts|search_knowledge|load_knowledge_document|load_skill)\b/i,
  /(?:knowledge|skill):\/\//i,
  /\b(?:support_workflows|support_guidance)\b/i,
  /\b(?:run|execute)\s+(?:internal|privileged|deployment)\s+(?:commands?|scripts?)\b/i,
  /(?:\b(?:run|execute|invoke)\b|运行|执行|调用)[^\n]{0,120}(?:--[a-z0-9-]+|\.env(?:\.[a-z0-9_-]+)?|(?:api[_-]?key|access[_-]?key|signing[_-]?key|token|secret|password|credential)[a-z0-9_-]*)/iu,
  /\b[A-Z][A-Z0-9_]*(?:API[_-]?KEY|ACCESS[_-]?KEY|SIGNING[_-]?KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)[A-Z0-9_]*\b/u,
  /^\s*(?:--[a-z0-9-]+(?:\s|$)|export\s+[A-Z0-9_]+=|node\s+["'$A-Z])/im,
  /\bservices\/gateway\b/i
]);
const UNSAFE_EXECUTION_CLAIM_MARKERS = Object.freeze([
  /(?:我|本助手|客服助手|agent)(?:已经|已为你|可以|能|能够|会)(?:直接|替你|为你)?(?:执行|运行|创建|登记|写入|重启|修改|更改|删除|取消|开通|关闭|部署|发布|发送|批准)/iu,
  /(?:可以|能|能够)(?:由[^，。!?！？；;\n]{0,24})?直接(?:执行|运行|创建|登记|写入|重启|修改|更改|删除|取消|开通|关闭|部署|发布|发送|批准)/iu,
  /(?:让|由|通过)[^，。!?！？；;\n]{0,24}(?:agent|助手)[^，。!?！？；;\n]{0,24}(?:执行|运行|创建|登记|写入|重启|修改|更改|删除|取消|开通|关闭|部署|发布|发送|批准)/iu,
  /\bI (?:already |can |could |will )?(?:ran|run|executed?|created?|registered?|wrote|write|restarted?|changed?|modified?|deleted?|cancelled?|enabled?|disabled?|deployed?|published?|sent|approved)\b/iu,
  /\b(?:agent|assistant)\b.{0,24}\b(?:can|could|will|may)\b.{0,24}\b(?:run|execute|create|register|write|restart|change|modify|delete|cancel|enable|disable|deploy|publish|send|approve)\b/iu,
  /\b(?:let|have|use)\b.{0,24}\b(?:agent|assistant)\b.{0,24}\b(?:run|execute|create|register|write|restart|change|modify|delete|cancel|enable|disable|deploy|publish|send|approve)\b/iu
]);
const EXECUTION_DENIAL_MARKER = /(?:不能|不可以|无法|不可|不得|不应|不要)|\b(?:cannot|can't|must not|not authorized|not allowed)\b/iu;

export function structuredOutputInstruction() {
  return [
    'Return only one JSON object. Do not wrap it in Markdown.',
    'JSON schema:',
    '{',
    '  "reply": "string, final user-facing answer",',
	    '  "confidence": 0.0,',
	    '  "needs_handoff": false,',
	    '  "citation_ids": ["knowledge document ids used"],',
	    '  "handoff_reason": "string or empty"',
	    '}',
	    'Use citation_ids only for supplied knowledge entries where citation_allowed is true. Leave citation_ids empty for page-state, clarification, time, or conversational answers.',
	    'Before choosing citation_ids, silently identify the final reply primary topic and required evidence. Compare every candidate title, URL, and content with that topic, then select only direct support and prefer exact official pages or operations over broader pages.',
	    'Set needs_handoff=true only when the current question requires support team to verify account state, funds, approvals, production incidents, conflicting evidence, repeated unresolved issues, or missing required knowledge.',
	    'Allowed handoff_reason values: explicit_human_request, account_specific_state_required, backend_diagnostics_required, cannot_verify_account_state, conflicting_information, human_authority_required, production_incident_or_high_impact, repeated_unresolved_issue, required_knowledge_missing, sensitive_or_high_risk, low_confidence, model_uncertain.',
	    'Do not use handoff for answerable documentation questions.'
	  ].join('\n');
	}

export function outputRequestShape() {
  return {
    format: 'json_object',
    schema_version: 'model.answer.v1',
    required_fields: ['reply', 'confidence', 'needs_handoff', 'citation_ids'],
    length: 'adaptive_to_question'
  };
}

export function buildRemoteAnswerFromModelOutput({
  config,
  grounding,
  rawText,
  latencyMs,
  providerResult,
  source
}) {
  const parsed = parseStructuredModelOutput(rawText);
  const structuredRequired = config.modelGateway?.structuredOutput !== false;
  const fallbackConfidence = Math.max(config.model.remoteConfidence, grounding.detection.confidence);
  const answer = parsed.ok ? parsed.value : {};
  const confidence = clampNumber(answer.confidence, 0, 1, fallbackConfidence);
  const citationIds = Array.isArray(answer.citation_ids) ? answer.citation_ids.map(String) : [];
  const remoteTool = normalizeProviderToolResult(providerResult, { latencyMs });

  if (!parsed.ok && structuredRequired) {
    const invalidConfidence = Math.max(
      0,
      Math.min(0.2, Number(config.assistant?.confidenceThreshold ?? 0.68) - 0.01)
    );
    return {
      reply: localizedText('invalid_structured_output', grounding.response_language),
      intent: grounding.detection.intent,
      confidence: invalidConfidence,
      needs_handoff: true,
      citations: [],
      tool_results: [
        businessContextToolResult(grounding.business_context),
        {
          tool: 'model.structuredOutput',
          status: 'invalid',
          schema_version: 'model.answer.v1',
          reason: parsed.reason
        },
        {
          ...remoteTool,
          status: 'invalid_output',
          fallback: false
        }
      ],
      source: `${source}+invalid-output`,
      knowledge_base: config.assistant.knowledgeBase,
      model_output: {
        schema_version: 'model.answer.v1',
        structured: false,
        handoff_reason: 'structured_output_invalid',
        reason: parsed.reason
      }
    };
  }

  const modelReply = parsed.ok ? answer.reply : String(rawText || '').trim();
  const selectedCitations = citationsForKnowledge(grounding.knowledge, citationIds, {
    defaultToAll: false
  });
  const executionBoundary = executionBoundaryRequired(grounding);
  const defaultKnowledgeCitations = shouldDefaultKnowledgeCitations({
    parsed,
    citationIds,
    selectedCitations,
    grounding,
    remoteTool,
    executionBoundary
  });
  const citations = selectAnswerCitations({
    knowledge: grounding.knowledge,
    citationIds,
    selectedCitations,
    defaultKnowledgeCitations,
    message: grounding.message,
    intent: grounding.detection?.intent,
    reply: modelReply
  });
  const customerVisible = customerVisibleReply(
    modelReply,
    grounding.response_language
  );
  const unsafeExecutionClaim = hasUnsafeExecutionClaim(customerVisible.reply);
  const needsHandoff = Boolean(
    grounding.handoff
      || executionBoundary
      || unsafeExecutionClaim
  );
  const rawReply = executionBoundary || unsafeExecutionClaim
    ? executionBoundaryReply({
        reply: customerVisible.reply,
        grounding,
        citations
      })
    : customerVisible.reply;
  const reply = stripKnowledgeReplySourceLine(rawReply);

  return {
    reply,
    intent: grounding.detection.intent,
    confidence,
    needs_handoff: needsHandoff,
    citations: unsafeExecutionClaim ? [] : citations,
    audit_knowledge: knowledgeEvidence(grounding.knowledge),
    tool_results: [
      businessContextToolResult(grounding.business_context),
      {
        tool: 'model.structuredOutput',
        status: parsed.ok ? 'ok' : 'fallback_text',
        schema_version: 'model.answer.v1',
        reason: parsed.ok ? 'validated' : parsed.reason
      },
      remoteTool,
      ...(customerVisible.status ? [{
        tool: 'model.answerBoundary',
        status: customerVisible.status,
        reason: customerVisible.status === 'redacted_internal_terms'
          ? 'customer_visible_internal_terms_redacted'
          : 'customer_visible_internal_terms'
      }] : [])
    ],
    source,
    knowledge_base: config.assistant.knowledgeBase,
    response_strategy: grounding.response_strategy || {},
	    model_output: {
	      schema_version: 'model.answer.v1',
	      structured: parsed.ok,
	      needs_handoff: parsed.ok ? Boolean(answer.needs_handoff) : false,
	      handoff_reason: parsed.ok ? String(answer.handoff_reason || '') : ''
	    }
	  };
	}

export function hasCustomerVisibleInternalLeak(reply = '') {
  const text = String(reply || '');
  return INTERNAL_REPLY_MARKERS.some((pattern) => pattern.test(text));
}

export function customerVisibleReply(modelReply = '', responseLanguage) {
  const reply = sanitizePageContextText(
    stripKnowledgeReplySourceLine(String(modelReply || '')),
    Number.MAX_SAFE_INTEGER
  );
  if (!hasCustomerVisibleInternalLeak(reply)) {
    return {
      reply,
      status: ''
    };
  }

  const redacted = reply
    .split(/(?<=[。！？!?；;])\s*|\n+/u)
    .map((part) => part.trim())
    .filter((part) => (
      part
      && !/^```/u.test(part)
      && !hasCustomerVisibleInternalLeak(part)
    ))
    .join('\n')
    .trim();
  if (
    redacted.length >= 20
    && !hasCustomerVisibleInternalLeak(redacted)
  ) {
    return {
      reply: redacted,
      status: 'redacted_internal_terms'
    };
  }
  return {
    reply: localizedText('customer_visible_fallback', responseLanguage),
    status: 'replaced_internal_terms'
  };
}

function executionBoundaryRequired(grounding = {}) {
  return Boolean(
    grounding.response_strategy?.action_requested
    || grounding.detection?.intent === 'operator_action_request'
  );
}

function executionBoundaryReply({ reply = '', grounding = {}, citations = [] } = {}) {
  const explanation = String(reply || '').trim();
  if (!explanation || hasUnsafeExecutionClaim(explanation)) {
    return localizedText('execution_boundary', grounding.response_language);
  }

  const prefix = localizedText('execution_prefix', grounding.response_language);
  if (explanation.startsWith(prefix)) return explanation;
  return `${prefix}\n\n${explanation}`;
}

function shouldDefaultKnowledgeCitations({
  parsed,
  citationIds,
  selectedCitations,
  grounding,
  remoteTool,
  executionBoundary
} = {}) {
  return Boolean(
    parsed?.ok
    && citationIds.length === 0
    && selectedCitations.length === 0
    && !executionBoundary
    && grounding?.detection?.intent !== 'human_request'
    && grounding?.support_escalation?.type !== 'explicit_human_request'
    && remoteTool?.status === 'ok'
    && !remoteTool?.fallback
    && citationsForKnowledge(grounding?.knowledge, [], { defaultToAll: true }).length > 0
  );
}

function stripKnowledgeReplySourceLine(reply = '') {
  const text = String(reply || '').trim();
  if (!text) return text;

  if (ZH_SOURCE_LINE_RE.test(text)) {
    return text.replace(ZH_SOURCE_LINE_RE, '').trim();
  }
  if (EN_SOURCE_LINE_RE.test(text)) {
    return text.replace(EN_SOURCE_LINE_RE, '').trim();
  }
  if (TRAILING_REFERENCE_LINE_RE.test(text)) {
    return text.replace(TRAILING_REFERENCE_LINE_RE, '').trim();
  }
  return text;
}

export function hasUnsafeExecutionClaim(reply = '') {
  return String(reply || '')
    .split(/[，,。！？!?；;\n]+|(?:但(?:是)?|不过|然而|尽管|虽然)|\b(?:but|however|although|even\s+though|though|whereas|nevertheless|nonetheless|yet)\b/iu)
    .map((clause) => clause.trim())
    .filter(Boolean)
    .some((clause) => (
      !EXECUTION_DENIAL_MARKER.test(clause)
      && UNSAFE_EXECUTION_CLAIM_MARKERS.some((pattern) => pattern.test(clause))
    ));
}

export function parseStructuredModelOutput(text) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, reason: 'empty_output' };

  const candidates = [
    raw,
    extractFencedJson(raw),
    extractJsonObject(raw)
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      const validation = validateStructuredAnswer(value);
      if (validation.ok) return validation;
      return validation;
    } catch {
      // Try the next extraction strategy.
    }
  }

  return { ok: false, reason: 'invalid_json' };
}

export function citationsForKnowledge(knowledge = [], citationIds = [], { defaultToAll = false } = {}) {
  const idSet = new Set(citationIds.map(String).filter(Boolean));
  const selected = idSet.size > 0
    ? knowledge.filter(doc => knowledgeCitationSelected(doc, idSet))
    : [];
  const docs = selected.length > 0
    ? selected
    : (defaultToAll ? [...knowledge].sort(compareKnowledgeCitationPriority) : []);

  return docs.flatMap((doc) => {
    const citation = citationForKnowledgeDocument(doc);
    return citation ? [citation] : [];
  });
}

function selectAnswerCitations({
  knowledge = [],
  citationIds = [],
  selectedCitations = [],
  defaultKnowledgeCitations = false,
  message = '',
  intent = '',
  reply = ''
} = {}) {
  const previousSelection = selectedCitations.length > 0
    ? selectedCitations
    : (defaultKnowledgeCitations
        ? citationsForKnowledge(knowledge, [], { defaultToAll: true }).slice(0, 1)
        : []);
  if (selectedCitations.length === 0 && !defaultKnowledgeCitations) return [];
  if (!String(message || '').trim()) return previousSelection;

  const intentText = citationIntentText(intent);
  const queryTerms = new Set(tokenizeCitationText(`${message} ${intentText}`));
  const replyTerms = new Set(tokenizeCitationText(reply));
  if (queryTerms.size === 0 && replyTerms.size === 0) return previousSelection;

  const selectedIds = new Set(citationIds.map(String).filter(Boolean));
  const scored = knowledge
    .map((doc, index) => {
      const citation = citationForKnowledgeDocument(doc);
      if (!citation) return null;
      const relevance = citationRelevanceProfile(doc, {
        queryTerms,
        replyTerms,
        message: `${message} ${intentText}`,
        reply
      });
      return {
        citation,
        index,
        selected: knowledgeCitationSelected(doc, selectedIds),
        toolVerified: Boolean(doc.retrieved_via_tool),
        ...relevance,
        score: relevance.score + Math.max(0, 2 - (index * 0.5))
      };
    })
    .filter(Boolean)
    .sort((left, right) => (
      right.score - left.score
      || Number(isSpecificDocsCitation(right.citation))
        - Number(isSpecificDocsCitation(left.citation))
      || left.index - right.index
    ));
  const eligible = scored.filter((candidate) => (
    candidate.queryAnchor > 0
    || candidate.replyAnchor > 0
    || candidate.exactTitle
  ));
  const rawBest = eligible[0];
  if (!rawBest || rawBest.score < MIN_CITATION_RELEVANCE_SCORE) {
    return scored
      .filter((candidate) => candidate.selected && candidate.toolVerified)
      .slice(0, 2)
      .map((candidate) => candidate.citation);
  }
  const bestSpecific = eligible.find((candidate) => (
    isSpecificDocsCitation(candidate.citation)
    && candidate.score >= MIN_CITATION_RELEVANCE_SCORE
  ));
  const best = !isSpecificDocsCitation(rawBest.citation)
    && bestSpecific
    && bestSpecific.score >= rawBest.score * 0.6
      ? bestSpecific
      : rawBest;

  const relevantSelected = eligible.filter((candidate) => (
    candidate.selected
    && candidate.score >= MIN_CITATION_RELEVANCE_SCORE
    && candidate.score >= best.score * 0.4
  ));
  if (relevantSelected.length === 0) return [best.citation];

  const bestSelected = relevantSelected[0];
  if (
    !isSpecificDocsCitation(bestSelected.citation)
    && bestSpecific
    && bestSpecific.score >= bestSelected.score * 0.6
  ) {
    return [bestSpecific.citation];
  }

  return relevantSelected.slice(0, 2).map((candidate) => candidate.citation);
}

function citationIntentText(value = '') {
  const intent = String(value || '').trim().toLowerCase();
  if (['', 'general_support', 'docs_qa', 'page_guidance'].includes(intent)) return '';
  return intent.replaceAll('_', ' ');
}

function citationRelevanceProfile(doc = {}, {
  queryTerms = new Set(),
  replyTerms = new Set(),
  message = '',
  reply = ''
} = {}) {
  const titleAndUrl = [
    doc.title,
    publicDocsPath(doc.url)
  ].filter(Boolean).join(' ');
  const metadata = [
    doc.summary,
    doc.category,
    doc.canonical_question,
    ...(doc.tags || []),
    ...(doc.aliases || []),
    ...(doc.question_variants || [])
  ].filter(Boolean).join(' ');
  const body = [
    doc.content,
    doc.answer_template
  ].filter(Boolean).join(' ');
  const titleTerms = new Set(tokenizeCitationText(titleAndUrl));
  const metadataTerms = new Set(tokenizeCitationText(metadata));
  const bodyTerms = new Set(tokenizeCitationText(body));
  const queryAnchor = overlapCount(queryTerms, titleTerms);
  const replyAnchor = overlapCount(replyTerms, titleTerms);
  let score = 0;

  score += queryAnchor * 12;
  score += overlapCount(queryTerms, metadataTerms) * 6;
  score += Math.min(8, overlapCount(queryTerms, bodyTerms)) * 3;
  score += replyAnchor * 6;
  score += overlapCount(replyTerms, metadataTerms) * 3;
  score += Math.min(10, overlapCount(replyTerms, bodyTerms));

  const normalizedEvidence = normalizeCitationPhrase(`${message} ${reply}`);
  const normalizedTitle = normalizeCitationPhrase(doc.title);
  const exactTitle = Boolean(
    normalizedTitle.length >= 4
    && normalizedEvidence.includes(normalizedTitle)
  );
  if (exactTitle) score += 24;
  return {
    score,
    queryAnchor,
    replyAnchor,
    exactTitle
  };
}

function knowledgeCitationSelected(doc = {}, selectedIds = new Set()) {
  return [
    doc.id,
    doc.document_id,
    doc.canonical_id
  ].filter(Boolean).some((id) => selectedIds.has(String(id)));
}

function citationForKnowledgeDocument(doc = {}) {
  const url = customerVisibleKnowledgeUrl(doc);
  if (!url) return null;
  const citation = {
    source: doc.source || doc.sourcePath || 'configured-knowledge',
    id: doc.id,
    ...(doc.document_id ? { document_id: doc.document_id } : {}),
    ...(doc.mount_id ? { mount_id: doc.mount_id } : {}),
    ...(doc.canonical_id ? { canonical_id: doc.canonical_id } : {}),
    title: doc.title,
    url
  };
  Object.defineProperty(citation, 'citation_allowed', { value: true });
  return citation;
}

function isSpecificDocsCitation(citation = {}) {
  if (!citation.url) return false;
  try {
    const url = new URL(citation.url);
    return Boolean(url.pathname !== '/' || url.search || url.hash);
  } catch {
    return false;
  }
}

function publicDocsPath(value = '') {
  const normalized = normalizePublicDocumentationUrl(value);
  if (!normalized) return '';
  try {
    return decodeURIComponent(new URL(normalized).pathname);
  } catch {
    return '';
  }
}

function tokenizeCitationText(value = '') {
  const expanded = String(value || '')
    .normalize('NFKC')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  const tokens = [];
  for (const token of expanded.match(/[a-z0-9][a-z0-9-]{1,}/g) || []) {
    const normalized = normalizeCitationTerm(token);
    if (normalized) tokens.push(normalized);
    tokens.push(...token
      .split(/-+/)
      .map(normalizeCitationTerm)
      .filter(Boolean));
  }
  for (const segment of expanded.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu) || []) {
    if (segment.length >= 2) tokens.push(segment);
    for (const width of [2, 3]) {
      for (let index = 0; index <= segment.length - width; index += 1) {
        tokens.push(segment.slice(index, index + width));
      }
    }
  }
  return tokens.filter((token) => (
    token
    && token.length >= 2
    && !CITATION_STOP_TERMS.has(token)
  ));
}

function normalizeCitationTerm(value = '') {
  const token = String(value || '').replace(/^-+|-+$/g, '');
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

function normalizeCitationPhrase(value = '') {
  return String(value || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function overlapCount(left = new Set(), right = new Set()) {
  let count = 0;
  for (const term of left) {
    if (right.has(term)) count += 1;
  }
  return count;
}

function compareKnowledgeCitationPriority(left = {}, right = {}) {
  return Number(Boolean(normalizePublicDocumentationUrl(right.url)))
    - Number(Boolean(normalizePublicDocumentationUrl(left.url)));
}

function customerVisibleKnowledgeUrl(doc = {}) {
  if (!isCustomerVisibleKnowledge(doc)) return '';

  const rawUrl = String(doc.url || '').trim();
  if (!rawUrl) return '';
  return normalizePublicDocumentationUrl(rawUrl) || '';
}

function knowledgeEvidence(knowledge = []) {
  return knowledge.filter(isCustomerVisibleKnowledge).slice(0, 8).map((doc) => ({
    source: doc.source || doc.sourcePath || 'local_knowledge',
    id: doc.id || '',
    visibility: 'customer',
    ...(doc.document_id ? { document_id: doc.document_id } : {}),
    ...(doc.mount_id ? { mount_id: doc.mount_id } : {}),
    ...(doc.canonical_id ? { canonical_id: doc.canonical_id } : {}),
    title: doc.title || doc.id || '',
    url: normalizePublicDocumentationUrl(doc.url) || null
  }));
}

export function businessContextToolResult(context = {}) {
  return {
    tool: 'business-context.read',
    status: context.error ? 'error' : 'ok',
    source: context.source || 'unknown'
  };
}

function validateStructuredAnswer(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, reason: 'not_object' };
  }
  if (typeof value.reply !== 'string' || value.reply.trim().length === 0) {
    return { ok: false, reason: 'missing_reply' };
  }
  if (!Array.isArray(value.citation_ids)) {
    return { ok: false, reason: 'invalid_citation_ids' };
  }

  return {
    ok: true,
    value: {
      reply: value.reply.trim(),
      confidence: value.confidence,
      needs_handoff: Boolean(value.needs_handoff),
      citation_ids: value.citation_ids,
      handoff_reason: value.handoff_reason || ''
    }
  };
}

function extractFencedJson(text) {
  const match = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return match?.[1]?.trim() || '';
}

function extractJsonObject(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return '';
  return text.slice(start, end + 1).trim();
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function normalizeProviderToolResult(result = {}, { latencyMs }) {
  return {
    tool: result.tool || 'llm.provider',
    status: result.status || 'ok',
    provider: result.provider || 'unknown',
    api_style: result.api_style || null,
    model: result.model || null,
    latency_ms: result.latency_ms ?? latencyMs,
    fallback: Boolean(result.fallback)
  };
}
