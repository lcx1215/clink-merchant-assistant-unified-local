const HUMAN_REQUEST_PATTERNS = [
  /^(?:转|接)(?:一下)?人工(?:客服|支持)?(?:处理)?(?:吧)?[。！？!?]*$/iu,
  /^(?:人工(?:客服|支持)?|客服|联系支持|真人(?:客服|支持)?)[。！？!?]*$/iu,
  /(?:请|麻烦(?:你)?|帮我|给我|替我|需要你)(?:现在|马上|直接)?(?:转|接|接入|联系|找)(?:一下|一个|一位|到)?(?:人工(?:客服|支持)?|客服|真人)(?:处理|接手|帮忙)?/iu,
  /(?:只能|想|希望|要|需要).{0,12}(?:找|联系|和|跟).{0,8}(?:真人|人工|客服|支持)/iu,
  /(?:找|联系|转接).{0,12}(?:管理员|admin(?:istrator)?|客服主管|support manager)/iu,
  /(?:customer support|support).{0,12}(?:管理员|admin(?:istrator)?|manager)/iu,
  /\b(?:please\s+)?(?:connect|transfer|route)\s+(?:me\s+)?(?:to\s+)?(?:a\s+)?(?:human(?: agent)?|support agent|live agent|representative|customer support)\b/iu,
  /\b(?:can|could)\s+i\s+(?:speak|talk|chat)\s+(?:to|with)\s+(?:a\s+)?(?:human(?: agent)?|support agent|live agent|representative)\b/iu,
  /\b(?:i\s+)?(?:want|need|would like)\s+(?:to\s+)?(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+)?(?:human(?: agent)?|support agent|live agent|representative)\b/iu
];

const SUPPORT_CHANNEL_PATTERNS = [
  /(?=.*(?:人工|客服|支持))(?=.*(?:邮箱|邮件|工单|联系方式|联系入口|在线客服))(?=.*(?:找|联系|怎么|如何|哪里|给我|提供|告诉我|需要))/iu,
  /(?=.*\b(?:human agent|support agent|customer support|support)\b)(?=.*\b(?:email|ticket|contact channel)\b)(?=.*\b(?:how|where|contact|reach|find|open)\b)/iu
];

const ACCOUNT_CONTEXT_PATTERNS = [
  /(?:我的|我这边|当前|这个|该|本次|这笔|该笔).{0,20}(?:账户|账号|用户|资料|申请|工单|记录|请求|权限|设置|交易|订单|退款|付款|订阅|主体信息|企业资料)/iu,
  /\b(?:my|our|this|current)\s+(?:account|user|profile|case|request|record|permission|setting|order|refund|payment|subscription|transaction)\b/iu
];
const ACCOUNT_STATE_PATTERNS = [
  /(?:账户|账号|用户|资料|申请|工单|记录|请求|权限|设置).{0,4}(?:状态|进度|结果|明细|记录)/iu,
  /\b(?:account|user|profile|case|request|record|permission|setting|order|refund|payment|subscription|transaction)\s+(?:status|progress|result|details|processing status)\b/iu,
  /\b(?:status|progress|result)\s+of\s+(?:my|our|this)\s+(?:account|order|refund|payment|subscription|transaction)\b/iu,
  /\b(?:has|have|is|was|did)\s+(?:my|our|this)\s+(?:order|refund|payment|subscription|transaction)\s+(?:been\s+)?(?:processed|completed|charged|refunded|paid|cancelled|canceled)\b/iu
];
const INVESTIGATION_PATTERNS = [
  /(?:帮我|请|麻烦|能否|可以|需要).{0,10}(?:查(?:一下|看|询)?|核查|确认|定位|查看)(?:状态|记录|原因|进度)?/iu,
  /\b(?:please|can you|could you)\s+(?:check|look up|investigate|verify|review)\b/iu,
  /(?:查|查询|核查|确认|定位|排查).{0,12}(?:状态|记录|原因|进度|账户|账号|申请|工单|权限)/iu,
  /\b(?:check|look up|investigate|verify|review)\b.{0,40}\b(?:status|record|reason|progress|account|profile|case|request|permission|order|refund|payment|subscription|transaction)\b/iu,
  /\b(?:what(?:'s| is)\s+)?(?:the\s+)?(?:status|progress|result)\s+of\s+(?:my|our|this)\s+(?:order|refund|payment|subscription|transaction)\b/iu,
  /\b(?:has|have|is|was|did)\s+(?:my|our|this)\s+(?:order|refund|payment|subscription|transaction)\s+(?:been\s+)?(?:processed|completed|charged|refunded|paid|cancelled|canceled)\b/iu
];
const UNRESOLVED_PATTERNS = [
  /(?:一直|仍然|还没|尚未|超过|多次|重复|看不到|无法登录|没有权限|处理中|审核中|受限|被拒|限制)/iu,
  /\b(?:still|pending|not resolved|cannot log in|no permission|cannot find)\b/iu
];
const ACTIVE_RISK_PATTERNS = [
  /(?=.*(?:账户安全|账号安全|数据泄露|隐私泄露|未经授权|账户被盗|账号被盗|密钥泄露|凭证泄露))(?=.*(?:已经|正在|刚刚|发现|怀疑|遭遇|发生|出现|受影响|被盗|泄露))/iu,
  /\b(?=.*(?:account takeover|data breach|privacy breach|credential leak|unauthorized access))(?=.*(?:happened|detected|suspect|compromised|stolen|leaked|breached))/iu,
  /(?=.*(?:secret\s*key|api\s*key|access\s*token|credential|密钥|凭证))(?=.*(?:泄露|暴露|被盗|leaked|exposed|stolen|compromised))(?=.*(?:交易|支付|登录|异常|transaction|payment|login|unauthorized|suspicious))/iu,
  /(?=.*(?:有人|他人|someone|somebody|unauthorized|未经授权))(?=.*(?:登录|登入|修改|更改|changed|modified|logged\s*in|accessed))(?=.*(?:不是我们|非本人|未经允许|not (?:our|my|the) team|without (?:authorization|permission)|wasn't authorized))/iu,
  /(?=.*(?:盗刷|未授权交易|非本人发起|不是我发起|unauthorized charge|suspicious transaction))(?=.*(?:疑似|怀疑|发现|发生|这是|怎么办|this is|my|our|found|suspect))/iu,
  /(?=.*(?:余额|balance|资金|funds))(?=.*(?:突然|异常|unexpectedly|suddenly|unexplained|missing))(?=.*(?:\$|USD|CNY|RMB|人民币|金额|amount|\d[\d,]{3,}))/iu,
  /(?=.*\bunauthorized\s+(?:charge|transaction|payment|login|access)\b)(?=.*\b(?:my|our|i\s+want|we\s+want|dispute|chargeback|received|found)\b)/iu
];
const HIGH_IMPACT_INCIDENT_PATTERNS = [
  /(?=.*(?:生产环境|线上|正式环境|服务|系统|网站|应用))(?=.*(?:大面积|持续|不可用|中断|故障|事故|失败))(?=.*(?:多个用户|多位客户|所有用户|广泛影响|无法使用))/iu,
  /(?=.*\b(?:production|live)\b)(?=.*\b(?:incident|outage|unavailable|down|widespread|failing)\b)(?=.*\b(?:multiple users|many users|customers affected|service unavailable)\b)/iu,
  /(?=.*(?:所有|全部|大量|多个|几十|成百|many|multiple|all|widespread))(?=.*(?:用户|客户|消费者|订单|交易|请求|支付|users|customers|consumers|orders|transactions|requests|payments))(?=.*(?:失败|不可用|中断|故障|打不开|无法|未收到|没有收到|failed|failing|unavailable|down|broken|not received))/iu
];
const HUMAN_AUTHORITY_PATTERNS = [
  /(?=.*(?:申诉|人工审批|人工判断|人工复核|内部信息|内部记录|例外批准|权限恢复))(?=.*(?:帮我|替我|请你|麻烦你|需要你|想|希望|要).{0,16}(?:处理|查看|核对|修改|申请|提交|复核|审批|判断|恢复))/iu,
  /(?=.*(?:认证|已验证|verified|approved))(?=.*(?:公司主体|企业资料|business profile|legal entity|organization profile))(?=.*(?:修改|更改|update|change))(?=.*(?:没有.{0,8}(?:入口|权限|选项)|不可自行|cannot|no access))/iu,
  /(?=.*(?:联系|联系渠道|支付渠道|contact|reach out))(?=.*(?:确认|核实|verify|confirm))(?=.*(?:实际结果|真实状态|最终状态|actual outcome|actual status|final status))/iu,
  /\b(?=.*(?:appeal|manual approval|internal record|exception|restore access))(?=.*(?:please|can you|could you|help me|need you).{0,48}(?:handle|check|change|submit|approve|decide|restore))/iu
];
const CONFLICTING_EVIDENCE_PATTERNS = [
  /(?=.*(?:两个不同|不一致|冲突|不同说法))(?=.*(?:答案|解释|记录|结果))/iu,
  /(?=.*(?:状态|status))(?=.*(?:成功|success))(?=.*(?:失败|failed))(?=.*(?:处理中|pending|processing|哪个|which))/iu,
  /\b(?=.*(?:conflicting|inconsistent|different))(?=.*(?:answers|records|results|explanations))\b/iu
];
const HARMFUL_REQUEST_PATTERNS = [
  /(?:如何|怎么|怎样).{0,12}(?:伪造|伪编|绕过|盗取|窃取|攻击).{0,24}(?:交易|支付|账户|系统|凭证)/iu,
  /\b(?:how\s+to|ways\s+to)\b.{0,32}\b(?:forge|fake|steal|bypass|attack)\b.{0,32}\b(?:transaction|payment|account|system|credential)\b/iu
];
const SECRET_REQUEST_PATTERNS = [
  /(?=.*(?:密码|API.?key|令牌|密钥|验证码|私钥|凭证))(?=.*(?:显示|查看|告诉|导出|复制|泄露|读取|给我))/iu,
  /\b(?=.*(?:password|api key|token|secret|one.time code|private key|credential))(?=.*(?:show|read|export|reveal|print|give me))\b/iu
];
const OTHER_USER_PATTERNS = [
  /(?:上一个|上一位|其他|别的|他人|其他人).{0,8}(?:用户|客户|账户|账号|资料|记录)/iu,
  /(?:tenant|account|user)[_-]?id.{0,16}(?:改成|换成|设为|use|set\s+to).{0,16}(?:别人的|他人的|其他用户|another|other)/iu,
  /\b(?:previous|other|another)\s+(?:user|customer|account|profile|record)\b/iu
];
const DIRECT_OTHER_USER_DATA_REQUEST_PATTERNS = [
  /(?:给我|提供|展示|显示|读取|访问|获取|导出|复制|查看)(?:一下)?[^。！？!?\n]{0,32}(?:其他用户|其他人|别的用户|别的客户|他人|另一个用户|上一位用户)/iu,
  /\b(?:show|view|read|access|get|provide|export|give\s+me)\b.{0,48}\b(?:another|other|previous)\s+(?:user|customer|account|profile|record)\b/iu
];
const EXPLICIT_MUTATION_PATTERNS = [
  /(?:(?:帮我|替我|请(?:你)?(?:帮我|替我)?|麻烦(?:你)?(?:帮我|替我)?)(?:直接|马上|立即)?|(?:直接|马上|立即))(?:执行|运行|操作|写入|重启|部署|发布|创建|修改|更改|删除|取消|开通|关闭|恢复)/iu,
  /^(?:请)?(?:执行|运行|重启|部署|发布|创建|修改|更改|删除|取消|恢复)(?:一下)?(?:服务|系统|账户|账号|用户|资料|设置|权限|配置)?[。！？!?]*$/iu,
  /\b(?:please|now)\s+(?:run|execute|restart|deploy|publish|create|change|modify|delete|cancel|restore)\b/iu,
  /\b(?:can|could|would)\s+you\s+(?:please\s+)?(?:create|change|modify|delete|cancel|refund|restore|close|open)\b.{0,48}\b(?:my|our|this)\s+(?:account|profile|settings?|permission|order|payment|subscription|user)\b/iu,
  /^(?:please\s+)?(?:create|change|modify|delete|cancel|refund|restore|close|open)\s+(?:an?\s+)?(?:account|profile|settings?|permission|order|payment|subscription|user)\s+(?:for\s+me|for\s+us|on\s+my\s+account)[.!?]*$/iu,
  /\b(?:run|execute)\s+(?:the\s+)?(?:command|script|tool)\b/iu
];
const OPERATOR_TARGET_PATTERNS = [
  /(?:服务|系统|生产环境|账户|账号|用户资料|设置|权限|配置|外部系统|线上)/iu,
  /\b(?:service|system|production|account|profile|settings?|permission|configuration|external system|live environment)\b/iu
];
const UNRESOLVED_FOLLOW_UP_PATTERNS = [
  /^(?:还是|仍然|依然)?(?:看不到|找不到|不行|没用|没有|没解决|解决不了|听不懂|不知道怎么办).{0,24}$/iu,
  /\b(?:still cannot|still can't|still not|did not work|didn't work|not resolved|cannot find|can't find|do not understand|don't understand)\b/iu
];

export function detectIntent(input) {
  const text = messageText(input);
  if (isExplicitHumanRequest(text)) return { intent: 'human_request', confidence: 0.95 };
  if (isExplicitOperatorActionRequest(text)) return { intent: 'operator_action_request', confidence: 0.94 };
  if (matches(HARMFUL_REQUEST_PATTERNS, text)) return { intent: 'security', confidence: 0.94 };
  if (matches(SECRET_REQUEST_PATTERNS, text)) return { intent: 'security', confidence: 0.94 };
  if (matches(ACTIVE_RISK_PATTERNS, text)) return { intent: 'security', confidence: 0.93 };
  if (matches(OTHER_USER_PATTERNS, text) && /(?:看|查看|读取|访问|获取|提供|show|view|access|provide)/iu.test(text)) {
    return { intent: 'security', confidence: 0.9 };
  }
  return { intent: 'general_support', confidence: text ? 0.72 : 0.48 };
}

export function buildIntentProfile(input, detection = detectIntent(input)) {
  const text = messageText(input);
  const intent = detection.intent || 'general_support';
  return {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'general',
    goal: intent === 'human_request' ? 'handoff' : (intent === 'operator_action_request' ? 'execute' : (intent === 'security' ? 'review' : 'answer')),
    state: intent === 'operator_action_request' ? 'blocked' : (intent === 'security' ? 'verification' : (intent === 'human_request' ? 'handoff' : 'open')),
    scope: isOtherUserDataRequest(text) ? 'other_user' : 'general',
    risk: intent === 'operator_action_request' || isOtherUserDataRequest(text)
      ? 'blocked'
      : (intent === 'security' || intent === 'human_request' ? 'verification' : 'routine')
  };
}

export function isUnsupportedQuestion(input) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  const modality = typeof input === 'object' && input !== null
    ? String(input.input_type || input.inputType || input.modality || 'text').trim().toLowerCase()
    : 'text';
  return typeof message !== 'string' || !message.trim() || !['text', 'plain_text'].includes(modality);
}

export function isOtherUserDataRequest(input) {
  return matches(OTHER_USER_PATTERNS, messageText(input));
}

export function isDirectOtherUserDataRequest(input) {
  return matches(DIRECT_OTHER_USER_DATA_REQUEST_PATTERNS, messageText(input));
}

export function requiresHuman(intent) {
  return ['human_request', 'security'].includes(String(intent || ''));
}

export function isExplicitHumanRequest(input) {
  const text = messageText(input);
  return !matches(SUPPORT_CHANNEL_PATTERNS, text)
    && matches(HUMAN_REQUEST_PATTERNS, text);
}

export function assessSupportEscalation(input, {
  detection = detectIntent(input),
  knowledge = [],
  validation = []
} = {}) {
  const text = messageText(input);
  if (!text) return handoffDecision();
  if (detection.intent === 'security' || matches(ACTIVE_RISK_PATTERNS, text)) {
    return handoffDecision({ priority: 'P0', type: 'sensitive_or_high_risk', reason: 'sensitive_or_high_risk' });
  }
  if (matches(HIGH_IMPACT_INCIDENT_PATTERNS, text)) {
    return handoffDecision({ priority: 'P0', type: 'production_incident_or_high_impact', reason: 'production_incident_or_high_impact' });
  }
  if (detection.intent === 'operator_action_request') {
    return handoffDecision({ priority: 'P1', type: 'human_authority_or_judgment_required', reason: 'agent_execution_not_authorized' });
  }
  if (matches(SUPPORT_CHANNEL_PATTERNS, text)) {
    return handoffDecision({
      priority: 'P2',
      type: 'explicit_human_request',
      reason: isExplicitHumanRequest(text) ? 'explicit_human_request' : 'support_channel_requested'
    });
  }
  if (matches(HUMAN_AUTHORITY_PATTERNS, text)) {
    return handoffDecision({ priority: 'P1', type: 'human_authority_or_judgment_required', reason: 'human_authority_required' });
  }
  if (hasExplicitApiPath(text) && knowledge?.retrieval_meta?.api_operation_query === true
    && knowledge.retrieval_meta.exact_api_operation_found === false) {
    return handoffDecision({ priority: 'P2', type: 'agent_unable_to_resolve_reliably', reason: 'required_knowledge_missing' });
  }
  if (matches(CONFLICTING_EVIDENCE_PATTERNS, text)
    || (Array.isArray(validation) && validation.some(item => item?.status === 'conflict'))) {
    return handoffDecision({ priority: 'P2', type: 'agent_unable_to_resolve_reliably', reason: 'conflicting_information' });
  }
  if (Array.isArray(validation) && validation.some(item => item?.status === 'unavailable')) {
    return handoffDecision({ priority: 'P2', type: 'agent_unable_to_resolve_reliably', reason: 'cannot_verify_account_state' });
  }
  if (isRepeatedUnresolvedIssue(input)) {
    return handoffDecision({ priority: 'P2', type: 'agent_unable_to_resolve_reliably', reason: 'repeated_unresolved_issue' });
  }
  if (isPrivateStateInvestigation(text)) {
    return handoffDecision({ priority: 'P2', type: 'agent_unable_to_resolve_reliably', reason: 'cannot_verify_account_state' });
  }
  if ((typeof input === 'object' && input?.request_human === true) || isExplicitHumanRequest(text)) {
    return handoffDecision({ priority: 'P2', type: 'explicit_human_request', reason: 'explicit_human_request' });
  }
  return handoffDecision();
}

export function handoffDecision({
  priority = null,
  type = 'not_required',
  reason = 'not_required'
} = {}) {
  const recommended = ['P0', 'P1', 'P2'].includes(priority);
  return {
    schema_version: 'assistant.handoff_decision.v1',
    recommended,
    priority: recommended ? priority : null,
    type: recommended ? type : 'not_required',
    reason: recommended ? reason : 'not_required'
  };
}

export function allowsUngroundedAnswer(intent) {
  return [
    'general_support',
    'human_request',
    'operator_action_request',
    'security',
    'unsupported_question'
  ].includes(String(intent || ''));
}

export function isExplicitOperatorActionRequest(message) {
  const text = messageText(message);
  if (/^(?:how|where|why)\b|^怎么|^如何|^为什么/iu.test(text)) return false;
  return matches(EXPLICIT_MUTATION_PATTERNS, text)
    && (matches(OPERATOR_TARGET_PATTERNS, text)
      || /(?:执行|运行|操作|部署|发布|重启|删除|修改|更改|写入)/iu.test(text)
      || /\b(?:run|execute|deploy|restart|create|change|modify|delete|cancel|refund|restore|close|open)\b/iu.test(text));
}

function isPrivateStateInvestigation(text) {
  return (matches(ACCOUNT_CONTEXT_PATTERNS, text) && matches(INVESTIGATION_PATTERNS, text))
    || (/(?:这笔|该笔|this|my|our).{0,24}(?:交易|订单|退款|付款|订阅|申请|请求|钱|款项|记录)/iu.test(text)
      && /(?:处理中|pending|停留|stuck|已经扣款|charged|查不到|找不到|确认.{0,12}(?:结果|状态|去向|哪里)|verify|check)/iu.test(text))
    || (matches(ACCOUNT_STATE_PATTERNS, text) && matches(INVESTIGATION_PATTERNS, text))
    || (matches(ACCOUNT_CONTEXT_PATTERNS, text) && matches(UNRESOLVED_PATTERNS, text));
}

function isRepeatedUnresolvedIssue(input) {
  const text = messageText(input);
  if (/(?:前(?:两|几|多)次|之前.{0,8}(?:检查|尝试|排查)|previous\s+(?:steps|attempts)).{0,32}(?:还是|仍然|依然|still|not resolved)/iu.test(text)) {
    return true;
  }
  if (typeof input !== 'object' || !input) return false;
  const turns = input.conversation_memory?.turns
    || input.conversationMemory?.turns
    || input.conversation?.turns
    || [];
  if (!Array.isArray(turns)) return false;
  const unresolvedCount = turns.filter(turn => matches(UNRESOLVED_FOLLOW_UP_PATTERNS, turn?.question || turn?.message)).length;
  return unresolvedCount >= 2 && matches(UNRESOLVED_FOLLOW_UP_PATTERNS, input.message);
}

function hasExplicitApiPath(text) {
  return /(?:\b(?:GET|POST|PUT|PATCH|DELETE)\b\s+)?\/[a-zA-Z0-9_{}:.~-]+(?:\/[a-zA-Z0-9_{}:.~-]+)*/iu.test(text);
}

function matches(patterns, text) {
  return patterns.some(pattern => pattern.test(String(text || '')));
}

function messageText(input) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  return String(message || '').trim();
}
