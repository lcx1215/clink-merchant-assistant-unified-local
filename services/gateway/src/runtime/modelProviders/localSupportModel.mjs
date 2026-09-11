import { sanitizeContextText } from '../../agent/contextAudit.mjs';

export const LOCAL_SUPPORT_MODEL_ID = 'local-support-linear.v1';

const INTENT_TEMPLATES = Object.freeze({
  webhook_signature: 'Webhook 验签失败时，先确认服务端使用收到的原始请求体计算 HMAC，并按文档要求校验时间戳、签名格式和请求头。不要把签名密钥放在浏览器或日志中；如果仍然失败，请记录请求时间、响应状态和脱敏后的错误信息，再联系支持核对。',
  checkout_session: '创建 Checkout Session 时，先确认商品、价格和币种配置有效，再让服务端创建会话并把返回的跳转地址交给前端。提交、处理中和最终支付结果是不同状态，不能只依据页面跳转判断支付已完成。',
  refund_status: '退款状态需要以后台或接口返回的最终状态为准。客服 Agent 可以说明状态和排查方向，但不会替你执行退款，也不会承诺审核或到账结果；涉及具体订单时，请联系支持核对账户和订单状态。',
  subscription_lifecycle: '订阅问题先确认当前订阅状态、周期和下一次计费时间，再区分续费、取消和重试等不同操作。账户级状态需要由支持在登录范围内核对，Agent 不会直接修改订阅。',
  balance_payout: '余额和可用金额需要区分当前余额、待处理金额以及已安排的出款。页面显示可能受结算或处理状态影响；如果数值与预期不一致，请提供页面位置、时间范围和脱敏后的状态信息给支持核对。',
  api_integration: '可以先按官方 Clink 文档确认接口路径、必填字段和鉴权边界，再用服务端请求验证返回状态。不要在浏览器、日志或工单中暴露 API 密钥、Cookie 或签名密钥；具体账户结果仍需要支持核对。',
  general_support: '我可以协助排查 Clink 商户后台和接口问题。请补充发生问题的页面、时间、错误提示以及你期望的结果；不要发送密钥、Cookie、OTP 或完整卡号。',
  greeting: '你好，我可以帮你排查 Clink 商户后台、接口、Webhook、支付和订阅相关问题。'
});

// This is a tiny package-local inference artifact. The weights are deliberately
// plain data so the local profile remains deterministic, inspectable, and free
// of remote model or vendor runtime dependencies.
const MODEL_WEIGHTS = Object.freeze({
  webhook_signature: Object.freeze({ webhook: 2.4, 验签: 3.4, 签名: 2.6, signature: 2.8, hmac: 2.2, callback: 1.4, timestamp: 1.3 }),
  checkout_session: Object.freeze({ checkout: 2.9, 结账: 2.8, 支付链接: 2.4, session: 1.4, price: 1.2, 跳转: 1.1 }),
  refund_status: Object.freeze({ refund: 3.2, 退款: 3.2, 退费: 2.5, order: 1.0, 到账: 1.1 }),
  subscription_lifecycle: Object.freeze({ subscription: 3.0, 订阅: 3.0, 续费: 2.5, cancel: 1.8, 取消: 1.8, trial: 1.2 }),
  balance_payout: Object.freeze({ balance: 2.8, 余额: 2.8, payout: 2.7, 提现: 2.7, 出款: 2.0, 可用余额: 2.2 }),
  api_integration: Object.freeze({ api: 2.1, 接口: 2.4, endpoint: 2.4, 开发: 1.6, 鉴权: 1.8, sdk: 1.4 }),
  general_support: Object.freeze({}),
  greeting: Object.freeze({ 你好: 3.0, 您好: 3.0, hello: 3.0, hi: 2.4 })
});

const MODEL_BIASES = Object.freeze({
  webhook_signature: 0.05,
  checkout_session: 0.05,
  refund_status: 0.05,
  subscription_lifecycle: 0.05,
  balance_payout: 0.05,
  api_integration: 0.05,
  greeting: -0.15
});

const INTENTS = Object.freeze(Object.keys(MODEL_WEIGHTS));

export function createLocalSupportModel() {
  return Object.freeze({
    id: LOCAL_SUPPORT_MODEL_ID,
    type: 'linear-grounded-generator',
    infer({ message = '', knowledge = [] } = {}) {
      const features = extractFeatures(message);
      const scores = scoreIntents(features);
      const probabilities = softmax(scores);
      const best = hasKnownIntentSignal(features)
        ? INTENTS.reduce((winner, intent) => (
            probabilities[intent] > probabilities[winner] ? intent : winner
          ), 'general_support')
        : 'general_support';
      const confidence = Number(Math.max(0.5, probabilities[best] || 0).toFixed(4));
      const excerpt = merchantKnowledgeExcerpt(knowledge);
      const reply = composeReply(best, excerpt);
      return Object.freeze({
        model_id: LOCAL_SUPPORT_MODEL_ID,
        model_type: 'linear-grounded-generator',
        intent: best,
        confidence,
        feature_count: features.size,
        scores: Object.freeze({ ...scores }),
        reply
      });
    }
  });
}

export function selectMerchantKnowledge(knowledge = []) {
  return (Array.isArray(knowledge) ? knowledge : [])
    .filter(isMerchantSafeKnowledge)
    .slice(0, 8);
}

export function isMerchantSafeKnowledge(item = {}) {
  const mountId = String(item.mount_id || item.mountId || '').trim().toLowerCase();
  const source = String(item.source || '').trim().toLowerCase();
  const sourceKind = String(item.source_kind || item.sourceKind || '').trim().toLowerCase();
  const url = String(item.url || '').trim();

  if (mountId.includes('skill') || source.includes('skill') || sourceKind.includes('skill')) {
    return false;
  }
  if (mountId && mountId !== 'payments-support' && mountId !== 'clink-official-docs') {
    return false;
  }
  if (/^https:\/\/docs\.clinkbill\.com(?:\/|$)/iu.test(url)) return true;
  if (mountId === 'payments-support') return true;
  if (['curated_internal_faq', 'curated_merchant_support_faq', 'curated_developer_integration_faq'].includes(source)) {
    return true;
  }
  return source === 'official_clink_docs' && ['openapi', 'llms-full', 'seed-markdown'].includes(sourceKind);
}

function extractFeatures(value) {
  const normalized = sanitizeContextText(value, 2_000).toLowerCase();
  const features = new Map();
  const latinTerms = normalized.match(/[a-z][a-z0-9_-]*/giu) || [];
  for (const term of latinTerms) addFeature(features, term);
  const hanTerms = normalized.match(/[\p{Script=Han}]{1,}/gu) || [];
  for (const term of hanTerms) {
    addFeature(features, term);
    for (let index = 0; index < term.length - 1; index += 1) {
      addFeature(features, term.slice(index, index + 2));
    }
  }
  return features;
}

function addFeature(features, feature) {
  const key = String(feature || '').trim().toLowerCase();
  if (key) features.set(key, (features.get(key) || 0) + 1);
}

function scoreIntents(features) {
  return Object.fromEntries(INTENTS.map((intent) => {
    const weights = MODEL_WEIGHTS[intent];
    const score = Object.entries(weights).reduce((total, [feature, weight]) => (
      total + ((features.get(feature) || 0) * weight)
    ), MODEL_BIASES[intent] || 0);
    return [intent, Number(score.toFixed(6))];
  }));
}

function hasKnownIntentSignal(features) {
  return Object.entries(MODEL_WEIGHTS)
    .filter(([intent]) => intent !== 'general_support')
    .some(([, weights]) => Object.keys(weights).some(feature => features.has(feature)));
}

function softmax(scores) {
  const values = Object.values(scores);
  const maximum = Math.max(...values);
  const exponentials = Object.fromEntries(Object.entries(scores).map(([key, value]) => [
    key,
    Math.exp(value - maximum)
  ]));
  const total = Object.values(exponentials).reduce((sum, value) => sum + value, 0) || 1;
  return Object.fromEntries(Object.entries(exponentials).map(([key, value]) => [key, value / total]));
}

function composeReply(intent, excerpt) {
  const template = INTENT_TEMPLATES[intent];
  if (template) return appendExcerpt(template, excerpt);
  if (excerpt) {
    return `根据内置 Clink 支持资料，建议先参考以下内容：${excerpt}。如果问题涉及账户或资金状态，请把脱敏后的信息交给支持进一步核对。`;
  }
  return '我可以协助排查 Clink 商户后台和接口问题。请补充发生问题的页面、时间、错误提示以及你期望的结果；不要发送密钥、Cookie、OTP 或完整卡号。';
}

function appendExcerpt(reply, excerpt) {
  return excerpt ? `${reply}\n\n内置支持资料摘要：${excerpt}` : reply;
}

function merchantKnowledgeExcerpt(knowledge = []) {
  const item = selectMerchantKnowledge(knowledge)[0];
  if (!item) return '';
  const text = String(item.snippet || item.content || item.text || item.summary || '')
    .replace(/[#*_`]+/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  return text.slice(0, 320);
}
