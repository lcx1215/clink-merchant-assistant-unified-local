import { attachPortMethods, createPortDescriptor } from '../ports.mjs';
import { createAnthropicCompatibleModelPort } from './anthropicCompatibleModel.mjs';
import {
  modelBatteryMetadata,
  providerToolResult
} from './common.mjs';
import { createOpenAICompatibleModelPort } from './openaiCompatibleModel.mjs';
import { localizedText } from '../../agent/language.mjs';
import { billingToolResult } from '../modelOutput.mjs';

const providerFactories = {
  'anthropic-compatible': createAnthropicCompatibleModelPort,
  'openai-compatible': createOpenAICompatibleModelPort
};

export function createModelProviderPort({
  config,
  knowledgePort,
  systemKnowledge
}) {
  if (config.model.provider === 'disabled') {
    return createDisabledModelPort({ config });
  }

  const factory = providerFactories[config.model.provider];
  if (!factory) {
    return createLocalRuleModelPort({ config });
  }

  return factory({ config, knowledgePort, systemKnowledge });
}

export function supportedModelProviders() {
  return [
    ...Object.keys(providerFactories),
    'local-rule',
    'disabled'
  ];
}

function createLocalRuleModelPort({ config }) {
  const metadata = {
    ...modelBatteryMetadata(),
    provider_id: 'local-rule',
    provider_slot: 'model_provider',
    runtime_label: 'local deterministic degraded model adapter',
    live_external_systems: false,
    api_style: 'local-rule',
    model: 'local-rule',
    tool: 'llm.localRule',
    source: 'runtime:model:local-rule-model',
    fallback_provider: config.model.fallbackProvider || 'local-rule'
  };
  return attachPortMethods(
    createPortDescriptor({
      kind: 'model_provider',
      name: 'local-rule-model',
      capabilities: ['controlled-degraded-response', 'stable-public-contract'],
      metadata
    }),
    {
      async generateAnswer(query, context = {}) {
        const grounding = context.grounding || {};
        const citations = localRuleCitations(grounding.knowledge);
        const reply = localRuleReply(query, grounding);
        return {
          reply,
          intent: grounding.detection?.intent || 'general_support',
          confidence: citations.length > 0 ? 0.86 : 0.74,
          needs_handoff: false,
          citations,
          audit_knowledge: grounding.knowledge || [],
          tool_results: [
            billingToolResult(grounding.billing),
            providerToolResult({
              metadata,
              status: 'ok',
              fallback: false
            })
          ],
          source: metadata.source,
          knowledge_base: config.assistant.knowledgeBase,
          response_strategy: grounding.response_strategy || {},
          model_gateway: {
            schema_version: 'model.gateway.v1',
            provider: 'local-rule-model',
            fallback: false,
            queued_ms: 0
          }
        };
      }
    }
  );
}

function localRuleReply(query = {}, grounding = {}) {
  const message = String(query.message || '').toLowerCase();
  if (/webhook|签名|验签|signature/.test(message)) {
    return 'Webhook 验签失败时，先确认服务端使用收到的原始请求体计算 HMAC，并按文档要求校验时间戳、签名格式和请求头。不要把签名密钥放在浏览器或日志中；如果仍然失败，请记录请求时间、响应状态和脱敏后的错误信息，再联系支持核对。';
  }
  if (/checkout|结账|支付链接|checkout session/.test(message)) {
    return '创建 Checkout Session 时，先确认商品、价格和币种配置有效，再让服务端创建会话并把返回的跳转地址交给前端。提交、处理中和最终支付结果是不同状态，不能只依据页面跳转判断支付已完成。';
  }
  if (/refund|退款|退费/.test(message)) {
    return '退款状态需要以后台或接口返回的最终状态为准。客服 Agent 可以说明状态和排查方向，但不会替你执行退款，也不会承诺审核或到账结果；涉及具体订单时，请联系支持核对账户和订单状态。';
  }
  if (/subscription|订阅|续费/.test(message)) {
    return '订阅问题先确认当前订阅状态、周期和下一次计费时间，再区分续费、取消和重试等不同操作。账户级状态需要由支持在登录范围内核对，Agent 不会直接修改订阅。';
  }
  if (/balance|余额|可用余额|payout|提现/.test(message)) {
    return '余额和可用金额需要区分当前余额、待处理金额以及已安排的出款。页面显示可能受结算或处理状态影响；如果数值与预期不一致，请提供页面位置、时间范围和脱敏后的状态信息给支持核对。';
  }
  if (/api|接口|endpoint|开发/.test(message)) {
    return '可以先按官方 Clink 文档确认接口路径、必填字段和鉴权边界，再用服务端请求验证返回状态。不要在浏览器、日志或工单中暴露 API 密钥、Cookie 或签名密钥；具体账户结果仍需要支持核对。';
  }
  if (/你好|您好|hello|hi\b/.test(message)) {
    return '你好，我可以帮你排查 Clink 商户后台、接口、Webhook、支付和订阅相关问题。';
  }
  if (grounding.knowledge?.length > 0) {
    return '我已根据当前页面和 Clink 支持资料整理了排查方向。请先确认页面显示的状态、发生时间和具体错误信息；如果问题涉及账户或资金状态，请把脱敏后的信息交给支持进一步核对。';
  }
  return '我可以协助排查 Clink 商户后台和接口问题。请补充发生问题的页面、时间、错误提示以及你期望的结果；不要发送密钥、Cookie、OTP 或完整卡号。';
}

function localRuleCitations(knowledge = []) {
  const citations = [];
  const seen = new Set();
  for (const item of Array.isArray(knowledge) ? knowledge : []) {
    const url = String(item?.url || '').trim();
    if (!/^https:\/\/docs\.clinkbill\.com(?:\/|$)/i.test(url) || seen.has(url)) continue;
    seen.add(url);
    citations.push({
      id: item.id || item.canonical_id || url,
      ...(item.document_id ? { document_id: item.document_id } : {}),
      ...(item.mount_id ? { mount_id: item.mount_id } : {}),
      ...(item.canonical_id ? { canonical_id: item.canonical_id } : {}),
      title: item.title || 'Clink Documentation',
      source: item.source || 'official_clink_docs',
      url
    });
    if (citations.length >= 2) break;
  }
  return citations;
}

function createDisabledModelPort({ config }) {
  return attachPortMethods(
    createPortDescriptor({
      kind: 'model_provider',
      name: 'disabled-model-provider',
      version: 'provider-slot.v1',
      status: 'missing_model_provider',
      capabilities: ['explicit-unavailable-state', 'stable-public-contract'],
      metadata: {
        ...modelBatteryMetadata(),
        provider_id: 'disabled',
        provider_slot: 'model_provider',
        runtime_label: 'model provider is not installed',
        live_external_systems: false,
        api_style: null,
        model: null,
        tool: 'llm.disabled',
        source: 'runtime:model:missing-provider'
      }
    }),
    {
      async generateAnswer(query) {
        return {
          reply: localizedText('provider_unavailable', query.response_language),
          intent: 'model_unavailable',
          confidence: 0,
          needs_handoff: true,
          citations: [],
          tool_results: [
            {
              tool: 'model.providerSlot',
              status: 'missing',
              provider: 'disabled',
              reason: 'model_provider_not_installed',
              fallback: false
            }
          ],
          source: 'runtime:model:missing-provider',
          knowledge_base: config.assistant.knowledgeBase,
          model_gateway: {
            schema_version: 'model.gateway.v1',
            provider: 'disabled-model-provider',
            fallback: false,
            queued_ms: 0
          },
          page_context_used: {
            title: query.page_context?.title || ''
          }
        };
      }
    }
  );
}
