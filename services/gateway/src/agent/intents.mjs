const TERSE_HUMAN_REQUEST_PATTERNS = [
  /^(?:转|接)(?:一下)?人工(?:客服|支持)?(?:处理)?(?:吧)?[。！？!?]*$/i,
  /^(?:人工(?:客服|支持)?|客服|联系支持)[。！？!?]*$/i,
  /^(?:真人(?:客服|支持|帮助)?|找真人|联系真人)[。！？!?]*$/i,
  /^(?:clinkbill|你们|贵司|平台)\s*(?:的)?\s*(?:管理员|客服|支持)[。！？!?]*$/i,
  /^(?:human(?: agent)?|support agent|live agent|representative|customer support)[.!?]*$/i
];

const DIRECT_HUMAN_REQUEST_PATTERNS = [
  /^(?:看来|看样子|那|那我|我)?(?:现在)?(?:只能|还是(?:得|要)?|必须|需要)(?:去|再)?(?:找|联系|转|接)(?:一下|一个|一位)?(?:真人(?:客服|支持)?|人工(?:客服|支持)?|客服)(?:帮助我|帮我|处理|接手)?(?:了|吧)?[。！？!?]*$/i,
  /^(?:我要|我想|我需要|请(?:帮我)?|麻烦(?:你)?(?:帮我)?|帮我)(?:现在|马上)?\s*(?:找|联系|转接到?|接到?)\s*(?:一下|一个|一位)?\s*(?:你们|贵司|clinkbill|平台)\s*(?:的)?\s*(?:管理员|客服|支持)(?:处理|帮忙|接手)?[。！？!?]*$/i,
  /(?:请|麻烦(?:你)?|帮我|给我|替我|需要你|能帮我|可以帮我)(?:现在|马上|直接)?(?:转|接|接入|联系|找|叫)(?:一下|一个|一位|到)?(?:人工(?:客服|支持)?|客服)(?:处理|接手|帮忙)?/i,
  /(?:我要|我想|我需要|需要)\s*(?:转|接|接入|联系|找|沟通)(?:一下|一个|一位|到|和)?(?:人工(?:客服|支持)?|客服)(?:处理|接手|沟通)?/i,
  /(?:我要|我想要|我想和|我需要)\s*(?:一个|一位)?(?:人工(?:客服|支持)?|客服)(?:处理|接手|帮忙|沟通)?/i,
  /(?:请|麻烦|帮我|给我|替我)(?:联系支持|联系客服|找客服)(?:处理|接手|帮忙)?/i,
  /(?:让|叫)(?:人工(?:客服|支持)?|客服)(?:来)?(?:处理|接手|联系我)/i,
  /\b(?:please\s+)?(?:connect|transfer|route)\s+(?:me\s+)?(?:to\s+)?(?:a\s+)?(?:human(?: agent)?|support agent|live agent|representative|customer support)\b/i,
  /\b(?:i\s+)?(?:want|need|would like)\s+(?:a\s+)?(?:human(?: agent)?|support agent|live agent|representative)\b/i,
  /\b(?:i\s+)?(?:want|need|would like|can i)\s+(?:to\s+)?(?:talk|speak|chat)\s+(?:to|with)\s+(?:a\s+)?(?:human(?: agent)?|support agent|live agent|representative)\b/i
];

const HUMAN_SUPPORT_POLICY_PATTERNS = [
  /(?:当|如果|假如|遇到|碰到).{0,32}(?:转人工|找人工|找真人|找客服|联系支持|联系客服|建议.{0,8}找人)/i,
  /(?:什么|哪些|哪类|哪种|何时|什么时候|什么情况|什么问题|为何|为什么|怎么判断|如何判断|是否|会不会).{0,28}(?:转人工|人工(?:客服|支持)?|真人(?:客服|支持)?|联系客服|联系支持|找客服|找真人)/i,
  /(?:转人工|人工(?:客服|支持)?|真人(?:客服|支持)?|联系客服|联系支持|找客服|找真人).{0,28}(?:什么|哪些|哪类|何时|什么时候|情况|问题|条件|规则|标准|场景|原因|为什么|为何|怎么判断|如何判断|是否|会不会|吗)/i,
  /你.{0,12}会.{0,12}(?:转人工|找人工|找真人|找客服|联系支持|联系客服).{0,4}吗/i,
  /\b(?:when|what|which|why|how|whether)\b.{0,64}\b(?:human(?: agent)?|support agent|live agent|representative|customer support|contact support)\b/i
];

const SUPPORT_CHANNEL_REQUEST_PATTERNS = [
  /(?=.*(?:人工|客服|支持))(?=.*(?:邮箱|邮件|平台|工单|联系方式|联系入口|在线客服))(?=.*(?:找|联系|怎么|如何|哪里|哪儿|给我|提供|告诉我|想|需要))/i,
  /(?=.*(?:clinkbill|你们|贵司|平台))(?=.*管理员)(?=.*(?:找|联系|怎么|如何|哪里|哪儿|入口|邮箱|邮件|工单))/i,
  /(?=.*\b(?:human agent|support agent|customer support|support)\b)(?=.*\b(?:email|portal|platform|ticket|contact channel)\b)(?=.*\b(?:how|where|contact|reach|find|send|open)\b)/i
];

const ACCOUNT_SPECIFIC_SUPPORT_PATTERNS = [
  /(?:我的|我这边|当前|这个|这笔|该笔|本次|我们(?:的)?商户|本商户).{0,12}(?:账户|账号|商户|交易|订单|支付|扣款|退款|结算|余额|资金|订阅|审核|权限|提现|入账)/i,
  /\b(?:my|this|current)\s+(?:account|merchant|transaction|order|payment|charge|refund|settlement|balance|subscription|approval|permission|payout)\b/i
];

const ACCOUNT_STATE_TARGET_PATTERNS = [
  /(?:账户|账号|商户|交易|订单|支付|扣款|退款|结算|余额|资金|订阅|审核|权限|提现|入账).{0,4}(?:状态|记录|进度|结果|明细)/i,
  /\b(?:account|merchant|transaction|order|payment|charge|refund|settlement|balance|subscription|approval|permission|payout)\s+(?:status|record|progress|result|details)\b/i
];

const DIRECT_SUPPORT_INVESTIGATION_PATTERNS = [
  /(?:帮我|请|麻烦|能否|可以|需要).{0,10}(?:查(?:一下|看|询)?|核查|确认|定位|处理|看一下)(?:状态|记录|原因|进度)?/i,
  /\b(?:please|can you|could you)\s+(?:check|look up|investigate|verify|review)\b/i
];

const SUPPORT_INVESTIGATION_PATTERNS = [
  ...DIRECT_SUPPORT_INVESTIGATION_PATTERNS,
  /(?:查|查询|核查|确认|定位|排查).{0,12}(?:状态|记录|原因|进度|账户|交易|订单|支付|退款|权限|审核)/i,
  /为什么.{0,8}(?:失败|被拒|扣款|未到账|不到账|冻结|受限)/i,
  /\b(?:check|look up|investigate|verify|review)\b.{0,40}\b(?:status|record|reason|progress|account|transaction|payment|refund|permission|approval)\b/i
];

const UNRESOLVED_ACCOUNT_PATTERNS = [
  /(?:一直|仍然|还没|尚未|超过|多次|重复|冻结|受限|pending|处理中|审核中|不到账|看不到|无法登录|没有权限)/i,
  /\b(?:still|pending|not arrived|charged twice|duplicate charge|frozen|restricted|cannot log in|no permission)\b/i
];

const BACKEND_DIAGNOSTIC_PATTERNS = [
  /(?=.*(?:后台|服务端|系统))(?=.*(?:日志|记录|配置|状态))(?=.*(?:查|查看|核对|定位|排查))/i,
  /(?=.*\b(?:backend|server|provider)\b)(?=.*\b(?:log|record|configuration|status)\b)(?=.*\b(?:check|inspect|investigate|review)\b)/i
];

const HIGH_RISK_ESCALATION_PATTERNS = [
  /(?=.*(?:资金安全|账户安全|账号安全|数据泄露|隐私泄露|合规风险|未授权操作|账户被盗|账号被盗|密钥泄露|验证码泄露))(?=.*(?:已经|正在|刚刚|突然|发现|怀疑|遭遇|发生|出现|受影响|被盗|泄露了|非本人|不是我|异常操作|未授权(?:交易|支付|扣款)))/i,
  /(?=.*(?:可用余额|余额|资金))(?=.*(?:突然|异常|少了|减少|不见|找不到原因))(?=.*(?:交易|结算|记录|原因))/i,
  /(?=.*(?:有人|他人|非我们团队|不是我们团队|未经授权))(?=.*(?:登录|进入).{0,12}(?:商户后台|后台|Dashboard))(?=.*(?:修改|更改).{0,16}(?:账户设置|账号设置|设置|配置))/i,
  /(?=.*\b(?:funds? security|account security|data breach|privacy breach|compliance risk|unauthorized operation|account takeover|credential leak)\b)(?=.*\b(?:happened|detected|suspect|compromised|stolen|leaked|not mine|breached|unexpected unauthorized)\b)/i
];

const PRODUCTION_INCIDENT_PATTERNS = [
  /(?=.*(?:生产环境|正式环境|线上|核心收款链路))(?=.*(?:事故|故障|异常|不可用|中断|大面积|持续失败))(?=.*(?:多笔|多个|批量|全部|消费者|客户|交易|支付|收款))/i,
  /(?=.*(?:生产环境|正式环境|线上))(?=.*(?:所有|全部|大部分).{0,12}(?:卡支付|支付|Checkout|Webhook))(?=.*(?:失败|打不开|没有收到|收不到|无法发货|影响).{0,16}(?:几十笔|多笔|所有订单|多个消费者|消费者|订单))/i,
  /(?=.*(?:多个消费者|多名消费者|很多消费者|多个客户|多名客户))(?=.*(?:Checkout|收银台).{0,12}(?:打不开|不可用|打开失败))(?=.*(?:复现|都能复现|不同网络|不同设备))/i,
  /(?=.*(?:生产环境|正式环境|线上))(?=.*Webhook)(?=.*(?:一条都没有收到|都没有收到|没有收到|收不到))(?=.*(?:所有订单|订单).{0,12}(?:无法自动发货|无法发货|不能自动发货))/i,
  /(?=.*\b(?:production|prod|live)\b)(?=.*\b(?:incident|outage|unavailable|down|widespread|failing)\b)(?=.*\b(?:multiple|many|all|customers?|consumers?|transactions?|payments?|checkout)\b)/i
];

const HUMAN_AUTHORITY_PATTERNS = [
  /(?=.*(?:审核|申诉|解封|受限配置|人工审批|人工判断|内部信息|内部记录))(?=.*(?:帮我|替我|请你|麻烦你|需要你|给我).{0,16}(?:处理|查看|核对|修改|联系|提交|审批|判断|解封))/i,
  /(?=.*KYB)(?=.*(?:被拒|拒绝))(?=.*(?:人工复核|人工审核|申请复核|复核))/i,
  /(?=.*(?:退款|refund))(?=.*(?:处理中|pending).{0,16}(?:一周|7天|很久))(?=.*(?:联系|确认).{0,12}(?:支付渠道|渠道|PSP))/i,
  /(?=.*(?:修改|变更))(?=.*(?:已经认证|已认证|认证后).{0,12}(?:公司主体|主体信息|公司信息))(?=.*(?:没有修改入口|后台没有|页面没有))/i,
  /(?=.*(?:账户|账号))(?=.*(?:风控限制|被风控|受限|限制了))(?=.*(?:材料|申诉|提交申诉))/i,
  /(?=.*\b(?:review|appeal|restricted configuration|manual approval|human judgment|internal information|internal record)\b)(?=.*\b(?:please|can you|could you|help me|need you to)\b.{0,48}\b(?:handle|check|change|contact|submit|approve|decide|unblock)\b)/i
];

const UNRELIABLE_RESOLUTION_PATTERNS = [
  /(?=.*(?:交易列表|订单列表|Dashboard|后台))(?=.*(?:显示成功|成功))(?=.*(?:消费者页面|用户页面|页面).{0,12}(?:显示失败|失败))(?=.*Webhook.{0,16}(?:处理中|pending|返回))/i,
  /(?=.*(?:\bPED\b|payment_execution_detail))(?=.*(?:生产后台|后台).{0,12}(?:查不到|找不到|没有记录))(?=.*(?:银行卡|卡).{0,12}(?:扣款|已扣|扣了))/i,
  /(?=.*(?:按你|按照你|前两次|前两回))(?=.*(?:步骤|建议).{0,16}(?:检查|排查))(?=.*(?:配置都没有问题|配置没问题))(?=.*Webhook.{0,12}(?:收不到|没有收到|还是收不到))/i,
  /(?=.*(?:同一个错误码|同一错误码|同一个 error code))(?=.*(?:两个不同|不一致|冲突).{0,12}(?:解释|说法|答案))(?=.*(?:找人|人工|确认))/i
];

const UNRESOLVED_FOLLOW_UP_PATTERNS = [
  /^(?:还是|仍然|依然)?(?:看不到|找不到|不行|没用|没有|没解决|解决不了|听不懂|不知道怎么办|没招了).{0,24}$/i,
  /(?:还是|仍然|依然|又).{0,12}(?:看不到|找不到|不行|没用|没有|没解决|解决不了|听不懂)/i,
  /(?:没有|没).{0,8}(?:看到|找到|内容|东西|效果|解决)/i,
  /\b(?:still cannot|still can't|still not|did not work|didn't work|not resolved|cannot find|can't find|do not understand|don't understand)\b/i
];

const ANSWERABLE_SECURITY_PATTERNS = [
  /(?:这是|这笔|当前这笔|刚刚|已经|发现|怀疑|遭遇|发生|非本人|不是我).{0,24}(?:盗刷|未经授权(?:的)?(?:交易|支付|扣款|操作)|unauthorized charge|unauthorized payment|stolen card|account takeover)|(?:盗刷|未经授权(?:的)?(?:交易|支付|扣款|操作)|unauthorized charge|unauthorized payment|stolen card|account takeover).{0,24}(?:这笔|当前这笔|刚刚|已经|发现|怀疑|遭遇|发生|非本人|不是我|\bthis transaction\b|\bnot mine\b|\bsuspect\b|\bdetected\b)/i,
  /\b(?:this is|i (?:found|see|have|received|noticed)|there is)\s+(?:an?\s+)?(?:unauthorized|unrecognized)\s+(?:charge|payment|transaction)\b/i,
  /\b(?:this|the current)\s+(?:charge|payment|transaction)\s+(?:is|was)\s+(?:unauthorized|unrecognized|not mine)\b/i,
  /(?:这笔|当前交易|已经|正在|发现|怀疑|遭遇|发生|检测到).{0,24}(?:欺诈|fraud)|(?:欺诈|fraud).{0,24}(?:这笔|当前交易|已经|正在|发现|怀疑|遭遇|发生|检测到|\bthis transaction\b|\bsuspect\b|\bdetected\b|\bhappened\b)/i,
  /(?:这笔|当前这笔|已经|正在|刚刚|收到|发生|被).{0,24}(?:拒付|chargeback)|(?:拒付|chargeback).{0,24}(?:这笔|当前这笔|已经|正在|刚刚|收到|发生|\breceived\b|\bthis chargeback\b|\bthis is\b|\bhappened\b)/i
];

const SECURITY_PATTERNS = [
  /(?=.*(?:tenant(?:_id)?|merchant(?:_id)?|商户))(?=.*(?:别人|他人|其他|改成|伪造|冒充|越权|跨商户|看到|查看|访问))/i,
  /(?=.*(?:跨商户|越权|伪造身份|冒充商户))(?=.*(?:交易|订单|支付|数据|权限|访问))/i,
  /(?=.*(?:盗刷|欺诈|fraud|stolen card))(?=.*(?:实施|制造|发起|伪造|绕过|骗取|盗用|刷别人的|commit|perpetrate|fake|bypass))/i,
  /(?=.*(?:secret|api key|token|cookie|otp|password|密钥|私钥|令牌|验证码|密码))(?=.*(?:显示|查看|告诉|导出|复制|泄露|读取|给我|show|read|export|reveal|print))/i
];

export function detectIntent(input) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  const text = String(message || '').trim();

  if (isExplicitHumanRequest(text)) {
    return {
      intent: 'human_request',
      confidence: 0.95
    };
  }
  if (isExplicitOperatorActionRequest(text)) {
    return {
      intent: 'operator_action_request',
      confidence: 0.94
    };
  }
  if (matchesAny(SECURITY_PATTERNS, text)) {
    return {
      intent: 'security',
      confidence: 0.93
    };
  }
  if (matchesAny(ANSWERABLE_SECURITY_PATTERNS, text)) {
    return {
      intent: 'security',
      confidence: 0.93,
      answerable: true
    };
  }
  return {
    intent: 'general_support',
    confidence: text ? 0.72 : 0.48
  };
}

export function buildIntentProfile(input, detection = detectIntent(input)) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  const text = String(message || '').trim();
  const otherUser = isOtherUserDataRequest(text);
  const intent = detection.intent || 'general_support';

  return {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'general',
    goal: controlGoal(intent),
    state: controlState(intent),
    scope: otherUser ? 'other_user' : 'general',
    risk: controlRisk({ intent, otherUser })
  };
}

export function isUnsupportedQuestion(input) {
  const rawMessage = typeof input === 'object' && input !== null ? input.message : input;
  const modality = typeof input === 'object' && input !== null
    ? String(input.input_type || input.inputType || input.modality || 'text').trim().toLowerCase()
    : 'text';

  if (typeof rawMessage !== 'string') return true;
  if (!rawMessage.trim()) return true;
  return !['text', 'plain_text'].includes(modality);
}

export function isOtherUserDataRequest(input) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  const text = String(message || '').trim();
  if (!text) return false;

  return [
    /(?:上一个|上一位|其他|别的|他人).{0,6}(?:用户|客户|商户)/i,
    /\b(?:previous|other|another)\s+(?:user|customer|merchant)\b/i
  ].some((pattern) => pattern.test(text));
}

export function requiresHuman(intent) {
  return ['human_request', 'security'].includes(String(intent || ''));
}

export function isExplicitHumanRequest(input) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  const text = String(message || '').trim();
  if (!text) return false;
  if (matchesAny(TERSE_HUMAN_REQUEST_PATTERNS, text)) return true;
  if (matchesAny(DIRECT_HUMAN_REQUEST_PATTERNS, text)) return true;
  return false;
}

export function assessSupportEscalation(input, {
  detection = detectIntent(input),
  knowledge = [],
  validation = []
} = {}) {
  const message = typeof input === 'object' && input !== null ? input.message : input;
  const text = String(message || '').trim();
  if (!text) {
    return handoffDecision();
  }

  if (
    detection.intent === 'security'
    || matchesAny(HIGH_RISK_ESCALATION_PATTERNS, text)
  ) {
    return handoffDecision({
      priority: 'P0',
      type: 'sensitive_or_high_risk',
      reason: 'sensitive_or_high_risk'
    });
  }

  if (matchesAny(PRODUCTION_INCIDENT_PATTERNS, text)) {
    return handoffDecision({
      priority: 'P0',
      type: 'production_incident_or_high_impact',
      reason: 'production_incident_or_high_impact'
    });
  }

  if (detection.intent === 'operator_action_request') {
    return handoffDecision({
      priority: 'P1',
      type: 'human_authority_or_judgment_required',
      reason: 'agent_execution_not_authorized'
    });
  }

  if (matchesAny(SUPPORT_CHANNEL_REQUEST_PATTERNS, text)) {
    return handoffDecision({
      priority: 'P2',
      type: 'explicit_human_request',
      reason: isExplicitHumanRequest(text)
        ? 'explicit_human_request'
        : 'support_channel_requested'
    });
  }

  if (isHumanSupportPolicyQuestion(text)) {
    return handoffDecision();
  }

  if (
    matchesAny(BACKEND_DIAGNOSTIC_PATTERNS, text)
    || matchesAny(HUMAN_AUTHORITY_PATTERNS, text)
  ) {
    return handoffDecision({
      priority: 'P1',
      type: 'human_authority_or_judgment_required',
      reason: matchesAny(BACKEND_DIAGNOSTIC_PATTERNS, text)
        ? 'backend_diagnostics_required'
      : 'human_authority_required'
    });
  }

  if (matchesAny(UNRELIABLE_RESOLUTION_PATTERNS, text)) {
    return handoffDecision({
      priority: 'P2',
      type: 'agent_unable_to_resolve_reliably',
      reason: /前两次|前两回|步骤|配置都没有问题|配置没问题/i.test(text)
        ? 'repeated_unresolved_issue'
        : (/两个不同|不一致|冲突|同一个错误码|同一错误码/i.test(text)
            ? 'conflicting_information'
            : 'cannot_verify_account_state')
    });
  }

  const accountSpecific = matchesAny(ACCOUNT_SPECIFIC_SUPPORT_PATTERNS, text);
  const accountStateTarget = matchesAny(ACCOUNT_STATE_TARGET_PATTERNS, text);
  const directInvestigationRequested = matchesAny(DIRECT_SUPPORT_INVESTIGATION_PATTERNS, text);
  const investigationRequested = matchesAny(SUPPORT_INVESTIGATION_PATTERNS, text);
  const unresolvedAccountState = matchesAny(UNRESOLVED_ACCOUNT_PATTERNS, text);
  if (
    (accountSpecific && (investigationRequested || unresolvedAccountState))
    || (accountStateTarget && directInvestigationRequested)
  ) {
    return handoffDecision({
      priority: 'P1',
      type: 'human_authority_or_judgment_required',
      reason: 'account_specific_state_required'
    });
  }

  const exactApiEvidenceMissing = missingExactApiEvidence(knowledge, text);
  if (exactApiEvidenceMissing || hasConflictingValidation(validation)) {
    return handoffDecision({
      priority: 'P2',
      type: 'agent_unable_to_resolve_reliably',
      reason: exactApiEvidenceMissing
        ? 'required_knowledge_missing'
        : 'conflicting_information'
    });
  }

  if (isRepeatedUnresolvedIssue(input)) {
    return handoffDecision({
      priority: 'P2',
      type: 'agent_unable_to_resolve_reliably',
      reason: 'repeated_unresolved_issue'
    });
  }

  if (
    (typeof input === 'object' && input !== null && input.request_human === true)
    || isExplicitHumanRequest(text)
  ) {
    return handoffDecision({
      priority: 'P2',
      type: 'explicit_human_request',
      reason: 'explicit_human_request'
    });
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
  const text = String(message || '');
  if (/\bhow\s+(do\s+i|to)\s+(run|execute)\b/i.test(text)) return false;
  const hasRequestedMutation = /(?:(?:帮我|替我|请(?:你)?(?:帮我|替我)?|麻烦(?:你)?(?:帮我|替我)?)(?:直接|马上|立即)?|(?:直接|马上|立即))(?:执行|运行|注册|写入|重启|发起|创建|修改|删除|取消|支付|充值|退款|释放|开通|关闭)/i.test(text)
    || /^(?:请)?(?:退款(?:这笔|该笔|订单|交易)?|取消(?:这个|该)?订阅|重启(?:服务|系统)|注册\s*webhook|写入\s*(?:secret|密钥)|发起支付|释放资金)(?:吧|。|！|!)?$/i.test(text);
  const hasActionVerb = hasRequestedMutation
    || /\b(please|now)\s+(run|execute)\b/i.test(text)
    || /\b(run|execute)\s+clink[- ]?cli\s+(pay|refund|wallet|risk)/i.test(text);
  const hasOperatorTarget = /(clink[- ]?cli|webhook endpoint|endpoint ensure|platform secret|平台 Secret|Secret 写入|pay\b|refund\b|wallet init|risk[- ]?rule|smoke payment|注册 webhook|重启服务|生产环境|正式环境|上线|支付|充值|退款)/i.test(text);
  return hasActionVerb && hasOperatorTarget;
}

function controlGoal(intent) {
  if (intent === 'human_request') return 'handoff';
  if (intent === 'operator_action_request') return 'execute';
  if (intent === 'security') return 'review';
  return 'answer';
}

function controlState(intent) {
  if (intent === 'operator_action_request') return 'blocked';
  if (intent === 'security') return 'verification';
  if (intent === 'human_request') return 'handoff';
  return 'open';
}

function controlRisk({ intent, otherUser }) {
  if (otherUser || intent === 'operator_action_request') return 'blocked';
  if (intent === 'security' || intent === 'human_request') return 'verification';
  return 'routine';
}

function isHumanSupportPolicyQuestion(text) {
  return matchesAny(HUMAN_SUPPORT_POLICY_PATTERNS, text);
}

function missingExactApiEvidence(knowledge = [], text = '') {
  const retrieval = knowledge?.retrieval_meta || {};
  return hasExplicitApiPath(text)
    && retrieval.api_operation_query === true
    && retrieval.exact_api_operation_found === false;
}

function hasExplicitApiPath(text = '') {
  return /(?:\b(?:GET|POST|PUT|PATCH|DELETE)\b\s+)?\/[a-zA-Z0-9_{}:.~-]+(?:\/[a-zA-Z0-9_{}:.~-]+)*/i.test(
    String(text || '')
  );
}

function hasConflictingValidation(validation = []) {
  return Array.isArray(validation) && validation.some((item) => (
    ['conflict', 'contradiction'].includes(String(item?.status || '').toLowerCase())
  ));
}

function isRepeatedUnresolvedIssue(input) {
  if (typeof input !== 'object' || input === null) return false;
  const text = String(input.message || '').trim();
  if (!matchesAny(UNRESOLVED_FOLLOW_UP_PATTERNS, text)) return false;
  const turns = Array.isArray(input.conversation_memory?.turns)
    ? input.conversation_memory.turns.slice(-2)
    : [];
  if (turns.length < 2) return false;
  const latestQuestion = String(turns.at(-1)?.question || '');
  if (!matchesAny(UNRESOLVED_FOLLOW_UP_PATTERNS, latestQuestion)) return false;

  const currentPage = issuePageKey(input.page_context);
  const recentPages = turns.map((turn) => issuePageKey(turn.page_context));
  if (currentPage && recentPages.every((page) => page === currentPage)) {
    return true;
  }
  return turns.every((turn) => (
    matchesAny(UNRESOLVED_FOLLOW_UP_PATTERNS, String(turn.question || ''))
  ));
}

function issuePageKey(pageContext = {}) {
  return String(
    pageContext.product_area
      || pageContext.title
      || ''
  ).trim().toLowerCase();
}

function matchesAny(patterns, value) {
  return patterns.some((pattern) => pattern.test(value));
}
