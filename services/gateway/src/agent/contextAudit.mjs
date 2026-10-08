import { isCustomerVisibleKnowledge } from './knowledgeVisibility.mjs';
import {
  isSensitiveCredentialParameterName,
  normalizePublicDocumentationUrl
} from './publicSources.mjs';

const SAFE_CONTEXT_FIELDS = [
  'page_context.url',
  'page_context.title',
  'page_context.product_area',
  'page_context.entity_type',
  'page_context.entity_id',
  'page_context.visible_section',
  'page_context.scroll_percent',
  'page_context.visible_text',
  'page_context.safe_metadata'
];

const REQUIRED_CONTEXT_FIELDS = [
  'page_context.title',
  'page_context.product_area',
  'page_context.visible_section',
  'page_context.visible_text'
];

const SENSITIVE_KEY_RE = /(?:secret|token|password|passwd|cookie|authorization|api[_-]?key|signing|credential|otp|private[_-]?key|session|\bsid\b|(?:customer|user|contact|recipient|account[\s_-]?holder|applicant|full|first|middle|last|given|family|display)[\s_-]?(?:name|first[\s_-]?name|middle[\s_-]?name|last[\s_-]?name)|^name$|(?:email|e[\s_-]?mail|phone|mobile|telephone|tel|fax|address|ip[\s_-]?address|zip(?:[\s_-]?code)?|postal[\s_-]?code)|(?:mailing|billing|shipping|postal|street|home|work)[\s_-]?address|(?:date[\s_-]?of[\s_-]?birth|birth[\s_-]?date|birthdate|dob|ssn|social[\s_-]?security(?:[\s_-]?number)?|passport(?:[\s_-]?number)?|national[\s_-]?id|government[\s_-]?id|tax[\s_-]?id|drivers?[\s_-]?license)|(?:tenant|account|user|customer|client|contact|case|request|record|order|transaction|profile|subscription)[\s_-]?(?:id|no\.?|number))/i;
const SENSITIVE_VALUE_RE = /(bearer\s+[a-z0-9._~+/-]+=*|server_secret_|sk-proj-[a-z0-9_-]{12,}|sk-ant-[a-z0-9_-]{12,}|(?:sk|rk)_(live|test)_|pk_(live|test)_|github_pat_[a-z0-9_]{20,}|gh[pousr]_[a-z0-9]{20,255}|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|-----BEGIN\s+(?:[A-Z0-9-]+\s+)?PRIVATE\s+KEY-----)/i;
const SENSITIVE_TEXT_REPLACEMENTS = [
  [
    /(^|[^\w-])((?:["']?(?:proxy-authorization|authorization)["']?[ \t]*[:=][ \t]*))(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\r\n]*)/gimu,
    (match, boundary, prefix) => {
      const value = match.slice(boundary.length + prefix.length);
      return `${boundary}${prefix}${/^['"]/.test(value) ? `${value[0]}[redacted]${value[0]}` : '[redacted]'}`;
    }
  ],
  [
    /((?:["']?(?:set-cookie|cookie|proxy-authorization|authorization|session[\s_-]?(?:id|token)|sid|api[_-]?key|access[_-]?token|token|secret|password|otp|signing[_-]?key|credential|private[_-]?key)["']?)\s*[:=]\s*)(?:basic\s+[a-z0-9+/]+={0,2}|bearer\s+[a-z0-9._~+/-]+=*|(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&?#}\]]+))/giu,
    (match, prefix) => {
      const value = match.slice(prefix.length);
      return `${prefix}${/^['"]/.test(value) ? `${value[0]}[redacted]${value[0]}` : '[redacted]'}`;
    }
  ],
  [
    /((?:(?:my|your|the|account|login)\s+)?(?:password|passcode|passphrase|access[\s_-]?token|session[\s_-]?(?:id|token)|sid|token|api[\s_-]?key|secret[\s_-]?key|one[\s_-]?time[\s_-]?code|otp)\s+(?:is|was|equals?|[:=])\s*)(?!(?:sk|pk)_(?:live|test)_|server_secret_)(?:"[^"]*"|'[^']*'|[^\s,;，；。&?#]+)/gi,
    '$1[redacted]'
  ],
  [
    /(((?:我的|您的|账户|账号|登录)?(?:密码|口令|验证码|一次性密码|访问令牌|密钥))\s*(?:是|为|[:=])\s*)(?!(?:sk|pk)_(?:live|test)_|server_secret_)(?:"[^"]*"|'[^']*'|[^\s,;，；。]+)/gi,
    '$1[redacted]'
  ],
  [/bearer\s+[a-z0-9._~+/-]+=*/gi, 'Bearer [redacted]'],
  [/server_secret_(?!\[redacted\])[a-z0-9._-]+/gi, 'server_secret_[redacted]'],
  [/sk-proj-[a-z0-9_-]{12,}/gi, 'sk-proj-[redacted]'],
  [/sk-ant-[a-z0-9_-]{12,}/gi, 'sk-ant-[redacted]'],
  [/github_pat_[a-z0-9_]{20,}/gi, 'github_pat_[redacted]'],
  [/\bgh[pousr]_[a-z0-9]{20,255}\b/gi, '[redacted GitHub token]'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[redacted AWS access key]'],
  [/sk_(live|test)_[a-z0-9._-]+/gi, 'sk_$1_[redacted]'],
  [/pk_(live|test)_[a-z0-9._-]+/gi, 'pk_$1_[redacted]'],
  [/-----BEGIN\s+(?:[A-Z0-9-]+\s+)?PRIVATE\s+KEY-----[\s\S]*?-----END\s+(?:[A-Z0-9-]+\s+)?PRIVATE\s+KEY-----/gi, '[redacted private key]'],
  [/(^|[^\w-])((?:set-cookie|cookie)\s*[:=]\s*)[^\r\n]*/gim, '$1$2[redacted]'],
  [/(^|[^\w-])((?:proxy-authorization|authorization)\s*[:=]\s*)basic\s+[a-z0-9+/]+={0,2}/gim, '$1$2[redacted]'],
  [/((?:api[_-]?key|session[\s_-]?(?:id|token)|sid|token|secret|password|otp|authorization|signing[_-]?key|credential)\s*[:=]\s*)[^\s,;&?#]+/gi, '$1[redacted]']
];
const KNOWLEDGE_SENSITIVE_TEXT_REPLACEMENTS = [
  [
    /(^|[^\w-])((?:["']?(?:proxy-authorization|authorization)["']?[ \t]*[:=][ \t]*))(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\r\n]*)/gimu,
    (match, boundary, prefix) => {
      const value = match.slice(boundary.length + prefix.length);
      return `${boundary}${prefix}${/^['"]/.test(value) ? `${value[0]}[redacted]${value[0]}` : '[redacted]'}`;
    }
  ],
  [
    /(^|[^\w-])((?:proxy-authorization|authorization)\s*[:=]\s*)(?:basic\s+[a-z0-9+/]+={0,2}|bearer\s+[a-z0-9._~+/-]+=*)/gim,
    '$1$2[redacted]'
  ],
  [
    /((?:["']?(?:cookie|set-cookie|session[\s_-]?(?:id|token)|sid|authorization|proxy-authorization|api[_-]?key|token|secret|password|otp|signing[_-]?key|credential)["']?)\s*[:=]\s*)(?!\$\{[^}]+\}|process\.env\.|env:)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;&?#}\]]+)/giu,
    (match, prefix, value) => `${prefix}${/^['"]/.test(value) ? `${value[0]}[redacted]${value[0]}` : '[redacted]'}`
  ],
  [/bearer\s+[a-z0-9._~+/-]+=*/gi, 'Bearer [redacted]'],
  [/server_secret_(?!\[redacted\])[a-z0-9._-]+/gi, 'server_secret_[redacted]'],
  [/sk-ant-[a-z0-9_-]{12,}/gi, 'sk-ant-[redacted]'],
  [/sk-proj-[a-z0-9_-]{12,}/gi, 'sk-proj-[redacted]'],
  [/github_pat_[a-z0-9_]{20,}/gi, 'github_pat_[redacted]'],
  [/\bgh[pousr]_[a-z0-9]{20,255}\b/gi, '[redacted GitHub token]'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[redacted AWS access key]'],
  [/\b(?:sk|rk|pk)_(?:live|test)_[a-z0-9._-]+\b/gi, '[redacted]'],
  [/\bhttps?:\/\/[^\s/:@]+:[^\s/@]{4,}@[^ \s/]+/gi, '[redacted credential URL]'],
  [/-----BEGIN\s+(?:[A-Z0-9-]+\s+)?PRIVATE\s+KEY-----[\s\S]*?-----END\s+(?:[A-Z0-9-]+\s+)?PRIVATE\s+KEY-----/gi, '[redacted private key]'],
  [/(^|[^\w-])((?:set-cookie|cookie)\s*[:=]\s*)[^\r\n]*/gim, '$1$2[redacted]'],
  [/(^|[^\w-])((?:proxy-authorization|authorization)\s*[:=]\s*)basic\s+[a-z0-9+/]+={0,2}/gim, '$1$2[redacted]'],
  [/\bbasic\s+[a-z0-9+/]{4,}={0,2}/gi, 'Basic [redacted]'],
  [
    /((?:api[_-]?key|session[\s_-]?(?:id|token)|sid|token|secret|password|otp|authorization|cookie|signing[_-]?key|credential)\s*[:=]\s*)(?!(?:process\.env\.|env:|\$\{))[^\s,;&?#]+/gi,
    '$1[redacted]'
  ]
];
const PRIVATE_DATA_TEXT_REPLACEMENTS = [
  [/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi, '[redacted email]'],
  [/(?<!\d)(?:\+?86[\s-]?)?1[3-9](?:[\s-]?\d){9}(?!\d)/g, '[redacted phone]'],
  [/(?<!\d)(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?[2-9]\d{2}[\s.-]?\d{4}(?!\d)/g, '[redacted phone]'],
  [
    /(?<![\w])(?:\+\d{1,3}|00\d{1,3})(?:[ \t()./-]*\d){6,14}(?![ \t()./-]*\d)/g,
    candidate => {
      const digits = candidate.replace(/\D/g, '');
      return digits.length >= 8 && digits.length <= 15
        ? '[redacted phone]'
        : candidate;
    }
  ],
  [/(^|[^\w])((?:ssn|social[\s_-]+security(?:[\s_-]+(?:number|no\.?))?)\s*[:：=#]\s*)\d{3}[ -]?\d{2}[ -]?\d{4}(?!\d)/gi, '$1$2[redacted identifier]'],
  [/(^|[^\w])((?:date[\s_-]+of[\s_-]+birth|birth[\s_-]+date|dob|出生日期|生日)\s*[:：=]\s*)(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{8}|\d{4}年\d{1,2}月\d{1,2}日?)(?!\d)/gi, '$1$2[redacted date]'],
  [/(^|[|,;，；]\s*)((?:customer\s+name|user\s+name|full\s+name|contact\s+name|name|用户姓名|联系人|姓名)\s*[:：=]\s*)[^|,;，；]{2,80}/gi, '$1$2[redacted name]'],
  [/((?:tenant|account|user|profile|case|request|record|order|transaction)\s*(?:id|no\.?|number)|租户编号|账户(?:编号|id)|用户(?:编号|id)|记录编号|请求编号|工单号|订单号|交易号)\s*[:：=#]\s*[a-z0-9][a-z0-9_.:-]{3,}/gi, '$1: [redacted identifier]'],
  [/((?:tenant|account|user|profile|case|request|record|order|transaction)\s*(?:id|no\.?|number)|租户编号|账户(?:编号|id)|用户(?:编号|id)|记录编号|请求编号|工单号|订单号|交易号)\s+([a-z0-9_.:-]*\d[a-z0-9_.:-]{3,})/gi, '$1 [redacted identifier]'],
  [/\b(?:tenant|acct|account|user|usr|customer|cust|cus|profile|case|request|req|record|order|transaction)_(?=[a-z0-9_-]{4,}\b)(?=[a-z0-9_-]*\d)[a-z0-9_-]+\b/gi, '[redacted identifier]'],
  [/\b(?:cus|cust)_(?:live|test)_[a-z0-9_-]{4,}\b/gi, '[redacted identifier]'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi, '[redacted identifier]'],
  [/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, (candidate) => (
    isLuhnValidPaymentCard(candidate) ? '[redacted payment card]' : candidate
  )],
  [/(?<!\d)\d{12,}(?!\d)/g, '[redacted identifier]'],
  [/(?:USD|CNY|RMB|EUR|GBP|HKD|JPY|USDT|人民币|\$|¥|￥|€|£)\s*-?\d[\d,]*(?:\.\d{1,4})?/gi, '[redacted amount]'],
  [/-?\d[\d,]*(?:\.\d{1,4})?\s*(?:USD|CNY|RMB|EUR|GBP|HKD|JPY|USDT)\b/gi, '[redacted amount]'],
  [/((?:amount|total|balance|金额|总额|余额)\s*[:：=]\s*)-?\d[\d,]*(?:\.\d{1,4})?/gi, '$1[redacted amount]']
];
const KNOWLEDGE_CUSTOMER_DATA_REPLACEMENTS = [
  [
    /((?:["']?(?:customer|user|contact|recipient|account[\s_-]?holder|full|first|middle|last|given|family)[\s_-]?(?:name|first[\s_-]?name|middle[\s_-]?name|last[\s_-]?name|email|phone|mobile|telephone|address|id|number|date[\s_-]?of[\s_-]?birth|birthdate|dob)["']?)\s*[:：=]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[^,;\r\n}\]]+)/giu,
    '$1[redacted customer data]'
  ],
  [
    /((?:["']?(?:tenant|account|user|customer|client|contact|case|request|record|order|transaction|profile|subscription)[\s_-]?(?:id|no\.?|number)["']?)\s*[:：=#]\s*)(?:"[^"\r\n]*"|'[^'\r\n]*'|[a-z0-9][a-z0-9_.:-]{3,})/giu,
    '$1[redacted identifier]'
  ]
];
const MODEL_SAFE_BUSINESS_STATUSES = new Set([
  'active', 'cancelled', 'canceled', 'closed', 'complete', 'completed', 'failed',
  'inactive', 'open', 'paid', 'pending', 'processing', 'refunded', 'rejected',
  'requires_action', 'review', 'succeeded', 'unknown'
]);
const MODEL_SAFE_BUSINESS_CATEGORIES = new Set([
  'account', 'case', 'chargeback', 'delivery', 'dispute', 'invoice', 'order',
  'payment', 'payout', 'profile', 'refund', 'request', 'return', 'settlement',
  'shipment', 'subscription', 'transaction', 'verification'
]);

export function buildContextAudit({
  query = {},
  request = null,
  evidence = [],
  cards = [],
  skills = [],
  skillContext = null,
  assignment = null,
  detection = null,
  source = 'assistant_query'
} = {}) {
  const pageContext = query.page_context || request?.page_context || {};
  const conversation = query.conversation || request?.conversation || {};
  const metadata = query.metadata || request?.metadata || {};
  const quality = scorePageContext(pageContext, conversation);
  const redaction = summarizeRedaction({
    pageContext,
    metadata
  });

  return {
    schema_version: 'assistant.context_audit.v1',
    source,
    quality,
    used_context: buildUsedContext(pageContext, conversation),
    provenance: {
      accepted_fields: SAFE_CONTEXT_FIELDS,
      retrieval_query_fields: [
        'message',
        'page_context.title',
        'page_context.product_area',
        'page_context.visible_text'
      ],
      knowledge: summarizeEvidence(evidence),
      skills: summarizeSkills(skills),
      skill_context: summarizeSkillContext(skillContext),
      context_cards: summarizeCards(cards),
      assignment: assignment ? summarizeAssignment(assignment) : null,
      local_intent: detection ? {
        intent: detection.intent || '',
        confidence: detection.confidence ?? null
      } : null
    },
    redaction
  };
}

export function sanitizeContextString(value, maxLength) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizeContextText(value, maxLength) {
  const redacted = redactSensitiveText(String(value ?? ''));
  return redacted.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function sanitizePageContextText(value, maxLength) {
  const redacted = redactSensitiveText(String(value ?? ''));
  const normalized = redacted.replace(/\s+/g, ' ').trim();
  return redactCustomerContextText(normalized).slice(0, maxLength);
}

export function sanitizeKnowledgeText(value, maxLength) {
  const normalized = String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
  const safeSecrets = redactKnowledgeSensitiveText(normalized);
  return redactCustomerContextText(redactKnowledgeCustomerData(safeSecrets)).slice(0, maxLength);
}

export function sanitizeBusinessContextForModel(context = {}) {
  const records = (Array.isArray(context.records) ? context.records : [])
    .slice(0, 5)
    .map((record = {}) => {
      const safe = {};
      const category = safeBusinessEnum(
        record?.category ?? record?.type ?? record?.kind,
        MODEL_SAFE_BUSINESS_CATEGORIES
      );
      const status = safeBusinessEnum(
        record?.status ?? record?.state,
        MODEL_SAFE_BUSINESS_STATUSES
      );
      if (category) safe.category = category;
      if (status) safe.status = status;
      return safe;
    })
    .filter((record) => Object.keys(record).length > 0);
  return {
    source: safeBusinessContextSource(context.source),
    account_verified: context.account_verified === true,
    has_account_id: Boolean(context.account_id),
    records
  };
}

function safeBusinessContextSource(value) {
  const source = String(value ?? '').trim();
  if (
    !/^[a-z0-9_-]{1,40}(?::[a-z0-9_-]{1,40}){0,3}$/iu.test(source)
    || source.split(':').some((segment) => (
      /(?:^|[_-])(?:api[_-]?key|authorization|cookie|credential|password|passwd|private[_-]?key|secret(?:[_-]?key)?|token)(?:$|[_-])/iu.test(segment)
    ))
  ) {
    return 'unknown';
  }
  return SENSITIVE_VALUE_RE.test(source) ? 'unknown' : source;
}

function safeBusinessEnum(value, allowed) {
  const normalized = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/gu, '_');
  return allowed.has(normalized) ? normalized : '';
}

export function sanitizeSafeMetadata(metadata = {}) {
  const output = {};
  for (const [key, value] of Object.entries(metadata || {}).slice(0, 30)) {
    const safeKey = sanitizeContextString(key, 80);
    if (!safeKey) continue;
    output[safeKey] = sanitizeMetadataValue({ key: safeKey, value });
  }
  return output;
}

export function containsSensitiveContext(value) {
  if (SENSITIVE_KEY_RE.test(String(value?.key || ''))) return true;
  return SENSITIVE_VALUE_RE.test(String(value?.value ?? value ?? ''));
}

function scorePageContext(pageContext = {}, conversation = {}) {
  const visibleText = sanitizePageContextText(pageContext.visible_text, 2000);
  const scoreParts = [
    pageContext.title ? 0.16 : 0,
    pageContext.product_area ? 0.18 : 0,
    pageContext.visible_section ? 0.16 : 0,
    visibleTextScore(visibleText),
    pageContext.entity_type || pageContext.entity_id ? 0.08 : 0,
    hasFiniteContextNumber(pageContext.scroll_percent) ? 0.06 : 0,
    Object.keys(pageContext.safe_metadata || {}).length > 0 ? 0.08 : 0,
    hasStructuredContextHints(pageContext.safe_metadata) ? 0.06 : 0,
    conversation.last_intent || conversation.unresolved_issue ? 0.06 : 0
  ];
  const score = Number(Math.min(1, scoreParts.reduce((sum, value) => sum + value, 0)).toFixed(2));
  const missingFields = REQUIRED_CONTEXT_FIELDS.filter((field) => isMissingRequiredField(field, pageContext));
  const warnings = [];

  if (visibleText.length > 1600) warnings.push('visible_text_truncated_for_model_safety');
  if (Object.keys(pageContext.safe_metadata || {}).length === 0) warnings.push('safe_metadata_missing');
  if (!conversation.last_intent && !conversation.unresolved_issue) warnings.push('conversation_summary_missing');

  return {
    score,
    label: qualityLabel(score),
    missing_fields: missingFields,
    warnings,
    visible_text_chars: visibleText.length,
    safe_metadata_keys: Object.keys(pageContext.safe_metadata || {}).slice(0, 20)
  };
}

function hasStructuredContextHints(metadata = {}) {
  return Boolean(
    metadata.context_profile
      || metadata.topic_hint
      || metadata.workflow_step
      || metadata.primary_object
  );
}

function hasFiniteContextNumber(value) {
  if (value === null || value === undefined || value === '') return false;
  return Number.isFinite(Number(value));
}

function visibleTextScore(text) {
  if (text.length >= 240) return 0.24;
  if (text.length >= 80) return 0.2;
  if (text.length >= 20) return 0.14;
  if (text.length > 0) return 0.08;
  return 0;
}

function qualityLabel(score) {
  if (score >= 0.82) return 'rich';
  if (score >= 0.58) return 'usable';
  if (score >= 0.32) return 'thin';
  return 'missing';
}

function isMissingRequiredField(field, pageContext) {
  if (field === 'page_context.visible_text') {
    return sanitizePageContextText(pageContext.visible_text, 2000).length < 20;
  }
  const key = field.replace('page_context.', '');
  return !sanitizeContextString(pageContext[key], 200);
}

function buildUsedContext(pageContext = {}, conversation = {}) {
  return [
    usedField('page_context.title', pageContext.title, 'page title and answer grounding'),
    usedField('page_context.product_area', pageContext.product_area, 'product-area routing and retrieval'),
    usedField('page_context.visible_section', pageContext.visible_section, 'visible-region card ranking'),
    usedField('page_context.scroll_percent', pageContext.scroll_percent, 'scroll-aware card ranking', { numeric: true }),
    usedField('page_context.entity_type', pageContext.entity_type, 'entity-type routing hint'),
    usedField('page_context.entity_id', pageContext.entity_id, 'entity anchor presence only', { sensitive: true }),
    {
      field: 'page_context.visible_text',
      present: Boolean(sanitizePageContextText(pageContext.visible_text, 2000)),
      role: 'retrieval grounding text',
      char_count: sanitizePageContextText(pageContext.visible_text, 2000).length
    },
    {
      field: 'page_context.safe_metadata',
      present: Object.keys(pageContext.safe_metadata || {}).length > 0,
      role: 'safe flags for environment, role, recent visible error, and progress',
      keys: Object.keys(pageContext.safe_metadata || {}).slice(0, 20)
    },
    {
      field: 'conversation',
      present: Boolean(conversation.last_intent || conversation.unresolved_issue),
      role: 'short-lived context-card continuity',
      keys: Object.keys(conversation || {}).filter((key) => conversation[key]).slice(0, 10)
    }
  ];
}

function usedField(field, value, role, options = {}) {
  const present = options.numeric ? Number.isFinite(Number(value)) : Boolean(sanitizeContextString(value, 500));
  const output = {
    field,
    present,
    role
  };
  if (present && !options.numeric && !options.sensitive) {
    output.value_preview = sanitizePageContextText(value, 120);
  }
  if (present && options.numeric) {
    output.value = Number(value);
  }
  return output;
}

function summarizeEvidence(evidence = []) {
  return (evidence || [])
    .filter(isCustomerVisibleKnowledge)
    .slice(0, 8)
    .map((item) => ({
    source: sanitizePageContextText(item.source, 160),
    id: sanitizePageContextText(item.id, 160),
    ...(item.document_id
      ? { document_id: sanitizePageContextText(item.document_id, 300) }
      : {}),
    ...(item.mount_id
      ? { mount_id: sanitizePageContextText(item.mount_id, 120) }
      : {}),
    ...(item.canonical_id
      ? { canonical_id: sanitizePageContextText(item.canonical_id, 300) }
      : {}),
    title: sanitizePageContextText(item.title, 180),
    url: normalizePublicDocumentationUrl(item.url) || null
  }));
}

function summarizeCards(cards = []) {
  return (cards || []).slice(0, 6).map((card, index) => ({
    id: sanitizeContextString(card.id, 120),
    intent: sanitizeContextString(card.intent, 120),
    rank: index + 1,
    priority: Number.isFinite(Number(card.priority)) ? Number(card.priority) : null,
    reasons: Array.isArray(card.reasons) ? card.reasons.slice(0, 6) : []
  }));
}

function summarizeSkills(skills = []) {
  return (skills || []).slice(0, 6).map((skill) => ({
    id: sanitizeContextString(skill.id, 120),
    mount_mode: sanitizeContextString(skill.mount_mode, 40),
    branches: (skill.branches || []).slice(0, 12).map((branch) => (
      sanitizeContextString(branch.id, 100)
    )),
    source_commits: (skill.source_commits || []).slice(0, 6).map((commit) => (
      sanitizeContextString(commit, 80)
    )),
    context_chars: Number.isFinite(Number(skill.context_chars))
      ? Math.max(0, Math.round(Number(skill.context_chars)))
      : 0,
    execution_allowed: false
  }));
}

function summarizeSkillContext(value = null) {
  if (!value) return null;
  return {
    schema_version: sanitizeContextString(value.schema_version, 120),
    status: sanitizeContextString(value.status, 40),
    context_chars: Number.isFinite(Number(value.context_chars))
      ? Math.max(0, Math.round(Number(value.context_chars)))
      : 0,
    mounted_ids: (value.skills || []).slice(0, 6).map((skill) => (
      sanitizeContextString(skill.id, 120)
    )),
    mount_mode: sanitizeContextString(value.mount_mode, 40),
    rejected_profiles: (value.rejected_profiles || []).slice(0, 6).map((profile) => ({
      id: sanitizeContextString(profile.id, 120),
      reason: sanitizeContextString(profile.reason, 80)
    })),
    ...(value.reason ? { reason: sanitizeContextString(value.reason, 80) } : {}),
    execution_allowed: false
  };
}

function summarizeAssignment(assignment = {}) {
  return {
    route: sanitizeContextString(assignment.route, 120),
    task_type: sanitizeContextString(assignment.task_type, 160),
    owner_queue: sanitizeContextString(assignment.owner?.queue, 160),
    suggested_agent: sanitizeContextString(assignment.suggested_agent || assignment.owner?.agent, 160),
    priority: sanitizeContextString(assignment.priority, 80),
    handoff_recommended: Boolean(assignment.handoff_recommended)
  };
}

function summarizeRedaction({ pageContext = {}, metadata = {} }) {
  const metadataKeys = Object.keys(pageContext.safe_metadata || {});
  const redactedMetadataKeys = metadataKeys.filter((key) => (
    containsSensitiveContext({ key, value: pageContext.safe_metadata?.[key] })
      || /^\[redacted(?: [^\]]+)?\]$/.test(String(pageContext.safe_metadata?.[key] || ''))
  ));
  const forbiddenRequestKeys = Object.keys(metadata || {}).filter((key) => SENSITIVE_KEY_RE.test(key));
  const visibleText = sanitizeContextString(pageContext.visible_text, 2000);
  const redactedVisibleText = sanitizePageContextText(pageContext.visible_text, 2000);

  return {
    safe_metadata_keys: metadataKeys.slice(0, 20),
    redacted_metadata_keys: redactedMetadataKeys.slice(0, 20),
    forbidden_request_metadata_keys: forbiddenRequestKeys.slice(0, 20),
    visible_text_redacted: visibleText !== redactedVisibleText || /\[redacted(?: [^\]]+)?\]/.test(visibleText),
    visible_text_echoed: false,
    rule: 'Context audit reports field presence, length, ranking reasons, and citations; it does not echo full visible_text or secrets.'
  };
}

function sanitizeMetadataValue({ key, value }) {
  if (containsSensitiveContext({ key, value })) return '[redacted]';
  if (['string', 'number', 'boolean'].includes(typeof value)) {
    const text = sanitizePageContextText(value, 240);
    return containsSensitiveContext(text) ? '[redacted]' : text;
  }
  if (value == null) return null;
  return '[unsupported]';
}

function redactSensitiveText(text) {
  const withSafeQueryValues = redactSensitiveUrlQueryValues(String(text ?? ''));
  return SENSITIVE_TEXT_REPLACEMENTS.reduce(
    (output, [pattern, replacement]) => output.replace(pattern, replacement),
    withSafeQueryValues
  );
}

function redactSensitiveUrlQueryValues(text) {
  return text.replace(/([?&#])([^=?&#\s]+)=([^&#\s]*)/g, (match, separator, rawKey) => {
    let key;
    try {
      key = decodeURIComponent(rawKey.replace(/\+/g, ' '));
    } catch {
      return `${separator}${rawKey}=[redacted]`;
    }
    return isSensitiveCredentialParameterName(key)
      ? `${separator}${rawKey}=[redacted]`
      : match;
  });
}

function redactKnowledgeSensitiveText(text) {
  const withSafeQueryValues = redactSensitiveUrlQueryValues(String(text ?? ''));
  return KNOWLEDGE_SENSITIVE_TEXT_REPLACEMENTS.reduce(
    (output, [pattern, replacement]) => output.replace(pattern, replacement),
    withSafeQueryValues
  );
}

function redactKnowledgeCustomerData(text) {
  return KNOWLEDGE_CUSTOMER_DATA_REPLACEMENTS.reduce(
    (output, [pattern, replacement]) => output.replace(pattern, replacement),
    text
  );
}

function redactCustomerContextText(text) {
  return PRIVATE_DATA_TEXT_REPLACEMENTS.reduce(
    (output, [pattern, replacement]) => output.replace(pattern, replacement),
    String(text ?? '')
  );
}

function isLuhnValidPaymentCard(value) {
  const digits = String(value).replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;

  let sum = 0;
  const doubleAt = digits.length % 2;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[index]);
    if (index % 2 === doubleAt) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}
