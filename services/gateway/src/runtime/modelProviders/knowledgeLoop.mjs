import {
  citationsForKnowledge,
  parseStructuredModelOutput
} from '../modelOutput.mjs';
import { knowledgeToolLoopContract } from './knowledgeTools.mjs';

const GENERIC_KNOWLEDGE_FAILURE_RE = /(?:暂时无法生成可靠回答|无法生成可靠回答|当前模型[^。！？\n]{0,24}无法|请稍后重试|联系支持继续核实|unable to (?:provide|generate)[^.]{0,40}reliable|try again later|contact support to verify)/iu;
const RETRYABLE_HANDOFF_REASONS = new Set([
  '',
  'low_confidence',
  'model_uncertain',
  'insufficient_evidence',
  'incomplete_evidence',
  'required_knowledge_missing'
]);

export function evaluateKnowledgeLoopCompletion({
  config = {},
  query = {},
  grounding = {},
  text = '',
  toolTrace = {},
  publicEvidence = [],
  requestIndex = 0,
  toolCalls = 0,
  toolsAvailable = true
} = {}) {
  const contract = knowledgeToolLoopContract(query, grounding, {
    toolsAvailable
  });
  if (!contract.eligible) return noRecovery(contract);

  const parsed = parseStructuredModelOutput(text);
  if (!parsed.ok) return noRecovery(contract);

  const answer = parsed.value;
  const reason = recoveryReason({
    answer,
    config,
    publicEvidence
  });
  if (!reason) return noRecovery(contract);

  const exhausted = !contract.tools_available
    || toolCalls >= contract.max_calls
    || requestIndex >= Math.max(0, contract.max_rounds - 1);
  return Object.freeze({
    contract,
    retry: !exhausted,
    exhausted,
    reason,
    tool: nextRecoveryTool(toolTrace)
  });
}

export function knowledgeLoopEvidence(grounding = {}, toolEvidence = []) {
  const retrieval = grounding.knowledge_retrieval || {};
  const includeGrounding = retrieval.exact_api_operation_found === true
    || retrieval.strong_message_grounded === true
    || Number(retrieval.strong_message_grounded_count) > 0;
  const merged = new Map();

  for (const document of includeGrounding ? grounding.knowledge || [] : []) {
    rememberEvidence(merged, document);
  }
  for (const document of toolEvidence || []) {
    rememberEvidence(merged, document);
  }
  return Object.freeze([...merged.values()]);
}

export function knowledgeRecoveryInstruction(decision = {}) {
  return [
    'The previous terminal answer was not accepted by the bounded knowledge-quality loop.',
    `Reason: ${String(decision.reason || 'knowledge_answer_incomplete')}.`,
    `Continue with the forced read-only ${String(decision.tool || 'search_knowledge')} tool now.`,
    'Do not repeat generic uncertainty while tool budget remains.',
    'Use search results to load the exact document, load the relevant advisory Skill when workflow reasoning is still incomplete, and only then return the final structured answer with directly supporting public citation ids.'
  ].join('\n');
}

function recoveryReason({
  answer = {},
  config = {},
  publicEvidence = []
} = {}) {
  const reply = String(answer.reply || '').trim();
  if (GENERIC_KNOWLEDGE_FAILURE_RE.test(reply)) {
    return 'generic_knowledge_failure';
  }

  const threshold = Math.max(
    0.55,
    Math.min(0.95, Number(config.assistant?.confidenceThreshold ?? 0.68))
  );
  if (Number(answer.confidence) < threshold) {
    return 'knowledge_confidence_below_threshold';
  }

  const handoffReason = String(answer.handoff_reason || '').trim().toLowerCase();
  if (
    answer.needs_handoff === true
    && RETRYABLE_HANDOFF_REASONS.has(handoffReason)
  ) {
    return 'answerable_knowledge_handoff';
  }

  const publicCitations = citationsForKnowledge(
    publicEvidence,
    [],
    { defaultToAll: true }
  );
  const selectedPublicCitations = citationsForKnowledge(
    publicEvidence,
    Array.isArray(answer.citation_ids) ? answer.citation_ids : []
  );
  if (
    publicCitations.length > 0
    && selectedPublicCitations.length === 0
  ) {
    return 'direct_public_citation_missing';
  }

  return '';
}

function nextRecoveryTool(toolTrace = {}) {
  if (toolTrace.pending_recovery_tool) {
    return String(toolTrace.pending_recovery_tool);
  }
  const names = new Set(
    (toolTrace.receipts || [])
      .filter((item) => item?.status !== 'recoverable_error')
      .map((item) => String(item?.name || ''))
  );
  if (!names.has('search_knowledge')) return 'search_knowledge';
  if (
    Array.isArray(toolTrace.search_document_ids)
    && toolTrace.search_document_ids.length > 0
    && !names.has('load_knowledge_document')
  ) {
    return 'load_knowledge_document';
  }
  if (!names.has('load_skill')) return 'load_skill';
  return 'search_knowledge';
}

function rememberEvidence(target, document = {}) {
  const id = String(document.id || document.canonical_id || '').trim();
  if (!id) return;
  target.set(id, {
    ...(target.get(id) || {}),
    ...document,
    id
  });
}

function noRecovery(contract) {
  return Object.freeze({
    contract,
    retry: false,
    exhausted: false,
    reason: '',
    tool: ''
  });
}
