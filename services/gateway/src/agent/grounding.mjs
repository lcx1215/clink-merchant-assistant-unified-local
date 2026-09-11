import {
  assessSupportEscalation,
  buildIntentProfile,
  detectIntent,
  requiresHuman
} from './intents.mjs';
import { selectResponseStrategy } from './responseStrategy.mjs';

export function assembleAnswerGrounding(query, {
  knowledge = [],
  billing = unavailableBillingContext(),
  validation = [],
  pageContext = query.page_context || {},
  detection = detectIntent(query),
  intentProfile = buildIntentProfile({
    ...query,
    page_context: pageContext
  }, detection)
} = {}) {
  const message = String(query.message || '');
  const user = query.user || {};

  const responseStrategy = selectResponseStrategy({
    query: {
      ...query,
      page_context: pageContext
    },
    detection,
    knowledge,
    intentProfile
  });
  const supportEscalation = assessSupportEscalation(query, {
    detection,
    knowledge,
    validation
  });

  return {
    message,
    user,
    response_language: query.response_language,
    pageContext,
    conversationMemory: query.conversation_memory || {},
    detection,
    intent_profile: intentProfile,
    response_strategy: responseStrategy,
    knowledge,
    skills: knowledge?.skill_context?.skills || [],
    skill_context: knowledge?.skill_context || {
      schema_version: 'assistant.skill_context.v1',
      status: 'unavailable',
      available_ids: [],
      skills: [],
      context_chars: 0,
      execution_allowed: false
    },
    full_knowledge_context: knowledge?.full_knowledge_context || {
      schema_version: 'assistant.full_knowledge.v1',
      mode: 'unavailable',
      mounts: [],
      documents: [],
      document_count: 0,
      context_chars: 0
    },
    knowledge_retrieval: knowledge?.retrieval_meta || {
      schema_version: 'assistant.knowledge_retrieval.v2',
      candidate_count: 0,
      selected_count: knowledge.length,
      selected_ids: knowledge.map((doc) => doc.id).filter(Boolean),
      context_chars: knowledge.reduce((total, doc) => total + String(doc.content || '').length, 0),
      deduplicated_count: 0,
      message_grounded_count: 0,
      message_grounded: false,
      strong_message_grounded_count: 0,
      strong_message_grounded: false,
      api_operation_query: false,
      exact_api_operation_found: false,
      api_operation_found: false
    },
    billing,
    validation,
    support_escalation: supportEscalation,
    handoff: shouldHandoff({
      detection,
      intentProfile,
      responseStrategy,
      supportEscalation
    })
  };
}

export function minimalGrounding(query = {}) {
  return assembleAnswerGrounding(query, {
    knowledge: [],
    billing: unavailableBillingContext(),
    validation: []
  });
}

export const buildAnswerGrounding = assembleAnswerGrounding;

function shouldHandoff({
  detection,
  intentProfile,
  responseStrategy,
  supportEscalation
}) {
  return Boolean(
    requiresHuman(detection.intent)
    || detection.intent === 'operator_action_request'
    || intentProfile.risk === 'blocked'
    || responseStrategy.action_requested
    || supportEscalation?.recommended
  );
}

function unavailableBillingContext() {
  return {
    source: 'account-data-not-connected',
    customer: {
      id: null,
      verified: false
    },
    subscriptions: [],
    transactions: [],
    invoices: [],
    refund_eligibility: {
      eligible: 'unknown',
      reason: 'Account-specific data is not connected in the current release.'
    }
  };
}
