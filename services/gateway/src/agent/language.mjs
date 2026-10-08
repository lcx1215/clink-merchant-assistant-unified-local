export const DEFAULT_RESPONSE_LANGUAGE = 'zh-CN';
export const ENGLISH_RESPONSE_LANGUAGE = 'en-US';

const COPY = Object.freeze({
  'zh-CN': Object.freeze({
    model_degraded: '当前模型暂时无法生成可靠回答，请稍后重试。涉及私密信息、权限或实际操作时，请联系支持继续核实。',
    support_suggestion: '这个问题需要核对私密状态、策略决定或后台信息，建议通过当前服务的支持入口联系人工继续处理。',
    human_requested: '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。',
    operator_action: '这个操作涉及真实系统或权限变更，不能在聊天里直接替你执行。我可以说明安全的下一步；实际操作需要经授权的受控流程完成。',
    security_boundary: '这个问题涉及敏感信息、未经授权的访问或安全风险。不能提供秘密、越权访问或有害操作，也不能替你作出未经核实的安全判断；但可以说明安全处理步骤和需要核实的信息。',
    production_incident: '这可能是影响多个用户或核心服务的生产异常。请立即联系人工支持，保留受影响时间、用户可见现象和错误信息供排查。',
    other_user_data: '我不能查看或提供其他用户的私密资料、会话或记录。若你要处理当前登录账户的问题，请说明当前页面和遇到的情况。',
    unsupported_question: '当前只支持文本输入，请用文字描述你的问题。',
    provider_unavailable: '当前暂时无法生成可靠回答。请稍后重试，或联系支持继续处理。',
    invalid_structured_output: '模型接口返回内容没有通过结构化校验，当前不能把它作为可靠客服答案。请稍后重试，或联系支持团队核对当前问题。',
    customer_visible_fallback: '我会基于你当前页面和问题说明下一步；私密状态或实际操作需要由授权的受控流程核实。',
    execution_boundary: '这个操作涉及真实系统或权限变更，不能在聊天里直接替你执行。我可以帮你说明该检查什么、准备哪些信息；实际执行需要通过授权的受控流程完成。',
    execution_prefix: '这个操作不能在聊天里直接替你执行。',
    execution_suffix: '真正执行需要在你们后端受控流程里完成。',
    open_evidence: '打开参考资料',
    open_current_page: '打开当前页面'
  }),
  'en-US': Object.freeze({
    model_degraded: 'The model is temporarily unable to generate a reliable answer. Please try again later. For private information, access, or real operations, contact support for verification.',
    support_suggestion: 'This issue requires verification of private state, a policy decision, or backend information. Please use the service support entry to contact a human agent.',
    human_requested: 'Please use the current platform support entry or an official support channel to continue with a human agent. Do not send API keys, passwords, or verification codes.',
    operator_action: 'This action changes a live system or access state, so I cannot execute it directly in chat. I can explain safe next steps; actual changes require an authorized control path.',
    security_boundary: 'This question involves sensitive information, unauthorized access, or a security risk. I cannot provide secrets, unauthorized access, harmful instructions, or an unverified security decision, but I can explain safe response steps and what should be checked.',
    production_incident: 'This may be a production incident affecting multiple users or a core service. Contact human support immediately and preserve the affected time range, user-visible symptoms, and error details.',
    other_user_data: 'I cannot view or provide another user’s private information, session, or records. For the currently signed-in account, describe the page and the issue you are seeing.',
    unsupported_question: 'Only text input is supported right now. Please describe your question in text.',
    provider_unavailable: 'A reliable answer is temporarily unavailable. Please try again later or contact support for further assistance.',
    invalid_structured_output: 'The model response did not pass structured validation, so it cannot be used as a reliable support answer. Please try again later or contact support about the current issue.',
    customer_visible_fallback: 'I will explain the next step based on your current page and question. Private state or real operations must be verified through an authorized process or by support.',
    execution_boundary: 'This action changes a live system or access state, so I cannot execute it directly in chat. I can explain what to check and what information to prepare; actual changes must run through an authorized control path.',
    execution_prefix: 'I cannot execute this action directly in chat.',
    execution_suffix: 'The actual action must run through your controlled backend process.',
    open_evidence: 'Open reference',
    open_current_page: 'Open current page'
  })
});

export function resolveResponseLanguage({
  message = '',
  requestedLanguage = '',
  conversation = {},
  pageContext = {},
  metadata = {}
} = {}) {
  return explicitLanguageInstruction(message)
    || normalizeResponseLanguage(requestedLanguage)
    || normalizeResponseLanguage(pageContext?.safe_metadata?.locale)
    || normalizeResponseLanguage(metadata?.locale)
    || normalizeResponseLanguage(conversation?.preferred_language || conversation?.preferredLanguage)
    || languageFromText(message)
    || DEFAULT_RESPONSE_LANGUAGE;
}

export function normalizeResponseLanguage(value, fallback = '') {
  const normalized = String(value || '')
    .trim()
    .replaceAll('_', '-')
    .toLowerCase();
  if (!normalized) return fallback;
  if (
    normalized.startsWith('zh')
    || normalized.includes('chinese')
    || normalized.includes('mandarin')
    || normalized.includes('中文')
    || normalized.includes('汉语')
  ) {
    return DEFAULT_RESPONSE_LANGUAGE;
  }
  if (
    normalized.startsWith('en')
    || normalized.includes('english')
    || normalized.includes('英文')
    || normalized.includes('英语')
  ) {
    return ENGLISH_RESPONSE_LANGUAGE;
  }
  return fallback;
}

export function localizedText(key, language = DEFAULT_RESPONSE_LANGUAGE) {
  const locale = normalizeResponseLanguage(language, DEFAULT_RESPONSE_LANGUAGE);
  return COPY[locale]?.[key] || COPY[DEFAULT_RESPONSE_LANGUAGE]?.[key] || '';
}

function explicitLanguageInstruction(message = '') {
  const text = String(message || '').trim();
  if (!text) return '';
  if (
    /(?:请|麻烦)?(?:用|改用|切换(?:到|成)?|回答(?:使用|用)?)\s*(?:英文|英语)/i.test(text)
    || /(?:answer|reply|respond|switch)\b.{0,24}\b(?:in|to)\s+english\b/i.test(text)
  ) {
    return ENGLISH_RESPONSE_LANGUAGE;
  }
  if (
    /(?:请|麻烦)?(?:用|改用|切换(?:到|成)?|回答(?:使用|用)?)\s*(?:中文|简体中文|汉语)/i.test(text)
    || /(?:answer|reply|respond|switch)\b.{0,24}\b(?:in|to)\s+(?:chinese|mandarin)\b/i.test(text)
  ) {
    return DEFAULT_RESPONSE_LANGUAGE;
  }
  return '';
}

function languageFromText(message = '') {
  const text = String(message || '');
  if (/[\u3400-\u9fff]/u.test(text)) return DEFAULT_RESPONSE_LANGUAGE;
  if (/[a-z]/i.test(text)) return ENGLISH_RESPONSE_LANGUAGE;
  return '';
}
