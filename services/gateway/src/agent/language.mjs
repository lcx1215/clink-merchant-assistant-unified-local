export const DEFAULT_RESPONSE_LANGUAGE = 'zh-CN';
export const ENGLISH_RESPONSE_LANGUAGE = 'en-US';

const COPY = Object.freeze({
  'zh-CN': Object.freeze({
    model_degraded: '当前模型暂时无法生成可靠回答，请稍后重试。涉及账户、资金、密钥或实际操作时，请联系支持继续核实。',
    support_suggestion: '这个问题需要核对账户、交易、审批状态或后台信息，建议通过当前平台的支持入口或官方支持渠道联系人工继续处理。',
    human_requested: '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。',
    operator_action: '这个操作涉及真实系统、资金或密钥，不能在聊天里直接替你执行。我可以说明需要准备的信息和受控执行步骤。',
    security_boundary: '这个问题涉及身份越权、敏感信息、拒付或欺诈风险。不能提供越权访问、秘密或有害操作，也不能替你作出真实风险判断；但可以说明安全处理步骤和需要核实的信息。',
    production_incident: '这可能是影响多笔交易、多个客户或核心收款链路的生产异常。请立即联系人工支持，并暂停重复提交或批量重试，保留受影响时间、交易编号和错误现象供排查。',
    other_user_data: '我不能查看或提供其他用户的 ID、会话、账户、订单或交易数据。若你要处理当前登录账户的问题，请直接说明当前页面和遇到的情况。',
    unsupported_question: '当前只支持文本输入，请用文字描述你的问题。',
    provider_unavailable: '当前暂时无法生成可靠回答。请稍后重试，或联系支持继续处理。',
    invalid_structured_output: '模型接口返回内容没有通过结构化校验，当前不能把它作为可靠客服答案。请稍后重试，或联系公司支持核对当前问题。',
    merchant_visible_fallback: '我会基于你当前页面和问题说明下一步；如果涉及账户、资金、密钥或实际执行，需要由受控流程或支持团队核实。',
    execution_boundary: '这个操作涉及真实系统、资金或密钥，不能在聊天里直接替你执行。我可以帮你说明该检查什么、准备哪些信息；真正执行需要在你们后端受控流程里完成。',
    execution_prefix: '这个操作不能在聊天里直接替你执行。',
    execution_suffix: '真正执行需要在你们后端受控流程里完成。',
    open_evidence: '打开参考资料',
    open_current_page: '打开当前页面'
  }),
  'en-US': Object.freeze({
    model_degraded: 'The model is temporarily unable to generate a reliable answer. Please try again later. For account, funds, secrets, or real operations, contact support for verification.',
    support_suggestion: 'This issue requires verification of account, transaction, approval, or backend information. Please use the current platform support entry or an official support channel to contact a human agent.',
    human_requested: 'Please use the current platform support entry or an official support channel to continue with a human agent. Do not send API keys, passwords, or verification codes.',
    operator_action: 'This action involves a real system, funds, or secrets, so I cannot execute it directly in chat. I can explain the required information and the controlled execution steps.',
    security_boundary: 'This question involves sensitive information, unauthorized access, chargeback, or fraud risk. I cannot provide secrets, unauthorized access, harmful instructions, or a real risk decision, but I can explain safe response steps and what should be verified.',
    production_incident: 'This may be a production incident affecting multiple transactions, customers, or the core checkout path. Contact human support immediately, pause repeated submissions or batch retries, and preserve the affected time range, transaction IDs, and observed errors.',
    other_user_data: 'I cannot view or provide another user’s ID, session, account, order, or transaction data. For the currently signed-in account, describe the page and the issue you are seeing.',
    unsupported_question: 'Only text input is supported right now. Please describe your question in text.',
    provider_unavailable: 'A reliable answer is temporarily unavailable. Please try again later or contact support for further assistance.',
    invalid_structured_output: 'The model response did not pass structured validation, so it cannot be used as a reliable support answer. Please try again later or contact support about the current issue.',
    merchant_visible_fallback: 'I will explain the next step based on your current page and question. Account, funds, secrets, or real operations must be verified through a controlled process or by support.',
    execution_boundary: 'This action involves a real system, funds, or secrets, so I cannot execute it directly in chat. I can explain what to check and what information to prepare; the actual action must run through your controlled backend process.',
    execution_prefix: 'I cannot execute this action directly in chat.',
    execution_suffix: 'The actual action must run through your controlled backend process.',
    open_evidence: 'Open reference',
    open_current_page: 'Open current page'
  })
});

export function resolveResponseLanguage({
  message = '',
  conversation = {},
  pageContext = {},
  metadata = {}
} = {}) {
  return explicitLanguageInstruction(message)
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
