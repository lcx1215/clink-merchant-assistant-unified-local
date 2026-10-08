import crypto from 'node:crypto';
import {
  buildContextAudit,
  sanitizeContextString,
  sanitizeContextText,
  sanitizePageContextText,
  sanitizeSafeMetadata
} from './contextAudit.mjs';
import { resolveResponseLanguage } from './language.mjs';

export function buildContextCardsEnvelope(input = {}) {
  const request = normalizeContextCardsRequest(input);
  const cards = selectContextCards(request);
  return {
    schema_version: 'assistant.context_cards.v1',
    request_id: request.request_id,
    cards,
    page_context_used: {
      title: request.page_context.title,
      product_area: request.page_context.product_area,
      visible_section: request.page_context.visible_section,
      scroll_percent: request.page_context.scroll_percent,
      entity_type: request.page_context.entity_type,
      entity_id: request.page_context.entity_id
    },
    context_audit: buildContextAudit({ request, cards, source: 'context_cards' }),
    source: 'native-assembled'
  };
}

export function selectContextCards(input = {}) {
  const request = input.page_context ? normalizeContextCardsRequest(input) : input;
  const page = request.page_context || {};
  const language = request.response_language || 'zh-CN';
  const hasContext = Boolean(
    page.title || page.product_area || page.visible_section || page.visible_text
  );
  const cards = hasContext
    ? [
        card({
          id: 'explain-current-page',
          label: language === 'en-US' ? 'Explain this page' : '解释当前页面',
          question: language === 'en-US'
            ? 'What does this page show, and what should I know?'
            : '这个页面展示了什么？有哪些需要注意的？',
          reason: 'current_page_context'
        }),
        card({
          id: 'suggest-next-step',
          label: language === 'en-US' ? 'Suggest a next step' : '建议下一步',
          question: language === 'en-US'
            ? 'Based on this page, what should I do next?'
            : '根据当前页面，我下一步应该做什么？',
          reason: 'current_page_context'
        })
      ]
    : [
        card({
          id: 'ask-a-question',
          label: language === 'en-US' ? 'Ask a question' : '咨询问题',
          question: language === 'en-US'
            ? 'Can you help me find an answer in the configured support information?'
            : '可以根据已配置的客服资料帮我解答一个问题吗？',
          reason: 'general_support_entry'
        })
      ];
  return cards.slice(0, clampNumber(request.limit, 1, 6, 4));
}

export function normalizeContextCardsRequest(input = {}) {
  const rawPage = input.page_context || input.pageContext || {};
  const rawMetadata = rawPage.safe_metadata || rawPage.safeMetadata || {};
  const conversation = normalizeConversation(input.conversation || {});
  const pageContext = {
    url: sanitizePageContextText(rawPage.url, 300),
    title: sanitizePageContextText(rawPage.title || rawPage.name, 120),
    product_area: sanitizePageContextText(rawPage.product_area || rawPage.area, 80),
    entity_type: sanitizePageContextText(rawPage.entity_type, 80),
    entity_id: sanitizeContextText(rawPage.entity_id || rawPage.account_id || rawPage.customer_id, 120),
    visible_section: sanitizePageContextText(rawPage.visible_section || rawPage.section, 120),
    visible_text: sanitizePageContextText(rawPage.visible_text || rawPage.summary, 1_600),
    scroll_percent: clampNumber(rawPage.scroll_percent ?? rawPage.scrollPercent, 0, 100, 0),
    safe_metadata: sanitizeSafeMetadata(rawMetadata)
  };
  return {
    request_id: sanitizeContextString(input.request_id || input.requestId || crypto.randomUUID(), 120),
    caller: sanitizeContextString(input.caller, 80),
    limit: clampNumber(input.limit, 1, 6, 4),
    page_context: pageContext,
    conversation,
    response_language: resolveResponseLanguage({
      message: input.message || input.question || '',
      conversation,
      pageContext,
      metadata: input.metadata || {}
    }),
    metadata: sanitizeSafeMetadata(input.metadata || {})
  };
}

function card({ id, label, question, reason }) {
  return {
    id,
    label,
    question,
    intent: 'general_support',
    priority: 80,
    relevance: 0.8,
    reasons: [reason],
    evidence: [],
    source_target: 'configured_knowledge',
    handoff_risk: 'low',
    action: { type: 'ask_assistant', label, question }
  };
}

function normalizeConversation(value = {}) {
  const conversation = value && typeof value === 'object' ? value : {};
  return {
    session_id: sanitizeContextString(conversation.session_id || conversation.sessionId, 120),
    last_intent: sanitizeContextString(conversation.last_intent || conversation.lastIntent, 80),
    unresolved_issue: sanitizePageContextText(conversation.unresolved_issue || conversation.unresolvedIssue, 300),
    recent_messages: Array.isArray(conversation.recent_messages)
      ? conversation.recent_messages.slice(-6).map((item) => sanitizePageContextText(item, 300))
      : []
  };
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.round(parsed))) : fallback;
}
