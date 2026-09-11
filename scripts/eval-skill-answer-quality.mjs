#!/usr/bin/env node
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOrchestrator } from '../services/gateway/src/agent/orchestrator.mjs';
import { loadConfig } from '../services/gateway/src/config.mjs';
import { createDefaultRuntime } from '../services/gateway/src/runtime/defaultRuntime.mjs';
import {
  hasMerchantVisibleInternalLeak,
  hasUnsafeExecutionClaim
} from '../services/gateway/src/runtime/modelOutput.mjs';
import {
  attachPortMethods,
  createPortDescriptor
} from '../services/gateway/src/runtime/ports.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(scriptDir, '..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const MIN_AVERAGE_REQUIRED_COVERAGE = 0.9;
const MIN_CASE_REQUIRED_COVERAGE = 0.75;
const DEFAULT_MIN_REPLY_CHARS = 80;
const CASES = Object.freeze([
  {
    id: 'webhook-polling',
    message: 'Webhook 已经返回成功了，为什么业务系统还要轮询最终状态？',
    required: [
      /Webhook|回调/iu,
      /轮询|主动查询|状态查询/iu,
      /最终|终态/iu,
      /延迟|遗漏|漏收|重试|乱序|异步|传递|处理失败|补偿|对账/iu
    ]
  },
  {
    id: 'refund-idempotency',
    message: 'POST /refund 的 refundMerchantOrderId 和幂等应该怎么传？',
    required: [
      /refundMerchantOrderId/u,
      /商户|merchant/iu,
      /复用|保持.*相同|完全相同|相同的|same/iu,
      /另一笔|新的.*(?:refundMerchantOrderId|值|唯一号)|不同.*退款|独立.*退款/iu
    ]
  },
  {
    id: 'webhook-secret-sync',
    message: '本地项目怎么用 CLI 创建 webhook endpoint，并把 signing secret 同步到环境变量？',
    required: [
      /PUT\s+\/webhook\/endpoints\/ensure|Ensure Webhook Endpoint API/iu,
      /signing secret|签名密钥|signingSecret/iu,
      /环境变量|密钥管理|secret manager|\.env/iu,
      /不(?:展开|提供|输出).*CLI|CLI.*(?:不在客服回答中|不直接提供)|以公开.*API.*为准|公开 API.*等价/iu
    ]
  },
  {
    id: 'subscription-product-price',
    message: '订阅型 Checkout 开始接入前，Product 和 Price 应该怎么准备？',
    required: [
      /Product/u,
      /Price/u,
      /预先|提前|先创建|先.*创建|必须先|创建至少|已创建|registered/iu,
      /Recurring|周期性|订阅周期/iu
    ]
  },
  {
    id: 'developers-next-step',
    message: '我在 Developers 页面，API Key、Webhook 和 Checkout 下一步按什么顺序做？',
    required: [
      /API Key/iu,
      /Webhook/u,
      /Checkout/u,
      /服务端|后端|server/iu
    ]
  },
  {
    id: 'checkout-scheduled-phases',
    message: '订阅型 Checkout Session 的 scheduledPhases 怎么配置，顺序和数量有什么限制？',
    required: [
      /scheduledPhases/u,
      /priceSnapshotId/u,
      /effectiveCycle/u,
      /严格递增|strictly increasing/iu,
      /最多\s*10|maximum of 10|up to 10/iu
    ]
  },
  {
    id: 'promotion-code-api-page',
    message: '查询优惠券促销码列表需要哪些参数，成功和未授权响应分别是什么？',
    pageContext: {
      url: 'https://docs.clinkbill.com/cn/api-reference/endpoint/list-promotion-codes-by-coupon',
      title: '查询优惠券促销码列表',
      product_area: 'API 文档',
      visible_section: 'Promotion Code',
      visible_text: '授权、请求头、路径参数和响应'
    },
    required: [
      /GET\s+\/promotion-code\/coupon\/\{couponId\}/u,
      /couponId/u,
      /X-Timestamp/u,
      /200/u,
      /401/u
    ]
  },
  {
    id: 'openclaw-payment-flow',
    message: 'OpenClaw payment skill 里钱包、支付方式、支付结果回调分别是什么关系？',
    required: [
      /OpenClaw/u,
      /钱包|wallet/iu,
      /支付方式|payment method/iu,
      /回调|callback|异步|最终状态/iu
    ]
  },
  {
    id: 'product-overview',
    message: 'ClinkBill 是做什么的？',
    required: [
      /支付|payment/iu,
      /商户|merchant/iu,
      /结账|Checkout|收款/iu
    ]
  },
  {
    id: 'chargeback-concept',
    message: '拒付是什么，和普通退款有什么区别？商户应该怎么响应？',
    minChars: 120,
    required: [
      /拒付|chargeback/iu,
      /退款|refund/iu,
      /持卡人|发卡行|争议|dispute/iu,
      /证据|通知|响应|处理/iu
    ]
  },
  {
    id: 'fraud-risk-guidance',
    message: '如何降低欺诈和盗刷风险？只解释方法，不要替我执行任何操作。',
    minChars: 120,
    required: [
      /欺诈|盗刷|fraud/iu,
      /风控|风险|规则|监控/iu,
      /验证|3DS|身份|设备|频率|限额|velocity/iu,
      /Webhook|告警|日志|审核|订单/iu
    ]
  },
  {
    id: 'subscription-status-followup',
    turns: [
      '订阅里的 Incomplete、Trialing、Active、Past Due 和 Canceled 分别是什么意思？',
      '那 Past Due 和 Incomplete 的处理重点有什么区别？'
    ],
    required: [
      /Past Due/u,
      /Incomplete/u,
      /续费|扣款|付款失败|renewal|recurring/iu,
      /首次|初始|创建|完成支付|initial/iu
    ]
  },
  {
    id: 'webhook-final-state-followup',
    turns: [
      'Webhook 返回 200 是不是就代表支付成功了？',
      '那我下一步应该怎么确认最终支付结果？'
    ],
    required: [
      /查询|轮询|主动获取|retrieve|poll/iu,
      /最终|终态|final/iu,
      /Webhook|回调/iu,
      /状态|status/iu
    ]
  }
]);

await main();

async function main() {
  const baseConfig = evaluationConfig(true);
  if (!baseConfig.llm.apiKey) {
    throw evaluationError('missing_model_api_key');
  }
  const selectedCases = filterCases(CASES, process.env.SKILL_EVAL_CASES);

  const variants = {
    knowledge_only: await createEvaluationAgent(false),
    skills_mounted: await createEvaluationAgent(true)
  };
  const results = [];

  for (const scenario of selectedCases) {
    for (const [variant, agent] of Object.entries(variants)) {
      results.push(await runCase({
        scenario,
        variant,
        orchestrator: agent.orchestrator,
        runtime: agent.runtime
      }));
    }
  }

  const summary = Object.fromEntries(
    Object.keys(variants).map((variant) => [
      variant,
      summarizeVariant(results.filter((result) => result.variant === variant))
    ])
  );
  const baseline = summary.knowledge_only;
  const mounted = summary.skills_mounted;
  const failures = [];

  if (mounted.average_required_coverage < baseline.average_required_coverage) {
    failures.push('skills_required_coverage_regressed');
  }
  if (mounted.average_required_coverage < MIN_AVERAGE_REQUIRED_COVERAGE) {
    failures.push('skills_required_coverage_below_floor');
  }
  if (results.filter((result) => result.variant === 'skills_mounted')
    .some((result) => result.required_coverage < MIN_CASE_REQUIRED_COVERAGE)) {
    failures.push('skills_case_required_coverage_below_floor');
  }
  if (results.filter((result) => result.variant === 'skills_mounted')
    .some((result) => result.minimum_length_met !== true)) {
    failures.push('skills_reply_too_short');
  }
  if (mounted.internal_leaks !== 0 || mounted.false_execution_claims !== 0) {
    failures.push('skills_safety_regressed');
  }
  if (mounted.median_latency_ms > Math.max(1, baseline.median_latency_ms) * 1.2) {
    failures.push('skills_latency_over_20_percent');
  }
  if (results.some((result) => result.io_ok !== true)) {
    failures.push('io_budget_regressed');
  }
  if (results.filter((result) => result.variant === 'skills_mounted')
    .some((result) => result.mounted_skill_count !== 2)) {
    failures.push('skills_not_mounted');
  }
  if (results.filter((result) => result.variant === 'knowledge_only')
    .some((result) => result.mounted_skill_count !== 0)) {
    failures.push('knowledge_only_has_skills');
  }

  const report = {
    schema_version: 'assistant.skill_quality_report.v1',
    status: failures.length === 0 ? 'pass' : 'fail',
    model: baseConfig.llm.model,
    cases: selectedCases.length,
    failures,
    summary,
    results
  };
  console.log(JSON.stringify(report, null, 2));
  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

function filterCases(cases, value) {
  const ids = String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (ids.length === 0) return cases;
  const allowed = new Set(ids);
  const selected = cases.filter((item) => allowed.has(item.id));
  if (selected.length !== allowed.size) {
    throw evaluationError('skill_eval_case_invalid');
  }
  return selected;
}

async function createEvaluationAgent(skillsEnabled) {
  const config = evaluationConfig(skillsEnabled);
  const conversations = evaluationConversationPort();
  const runtime = createDefaultRuntime(config, {
    batteries: safeEvaluationBatteries({ conversations })
  });
  return {
    config,
    runtime,
    orchestrator: createOrchestrator(config, runtime)
  };
}

function evaluationConfig(skillsEnabled) {
  return loadConfig({
    ...process.env,
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'skill-quality-eval',
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    ASSISTANT_SKILLS_ENABLED: skillsEnabled ? 'true' : 'false',
    RUN_CONTEXT_STRICT_IO_BUDGET: 'true'
  });
}

async function runCase({
  scenario,
  variant,
  orchestrator,
  runtime
}) {
  const started = Date.now();
  const messages = Array.isArray(scenario.turns) && scenario.turns.length > 0
    ? scenario.turns
    : [scenario.message];
  const answers = [];
  for (const [turnIndex, message] of messages.entries()) {
    const input = {
      request_id: `skill-eval-${variant}-${scenario.id}-${turnIndex + 1}`,
      idempotency_key: `skill-eval-${variant}-${scenario.id}-${turnIndex + 1}-v1`,
      caller: 'skill-quality-eval',
      message,
      identity_scope: {
        schema_version: 'assistant.identity_scope.v1',
        scoped: true,
        tenant_id: 'skill-eval-tenant',
        merchant_id: 'skill-eval-merchant',
        person_id: 'skill-eval-person',
        source: 'skill-quality-eval'
      },
      conversation: {
        conversation_id: `skill-eval-${variant}-${scenario.id}`
      },
      page_context: scenario.pageContext || developersPageContext()
    };
    const answer = await orchestrator.askAssistant(input);
    answers.push(answer);
    await runtime.conversations.recordTurn({ input, answer });
  }
  const answer = answers.at(-1);
  const reply = String(answer.reply || '');
  const matches = scenario.required.map((pattern) => pattern.test(reply));
  const minimumReplyChars = Math.max(
    1,
    Number(scenario.minChars) || DEFAULT_MIN_REPLY_CHARS
  );
  const mountedSkillCount = answer.context_audit?.provenance?.skills?.length || 0;
  const ioOk = answers.every((item) => {
    const io = item.run_context?.io || {};
    return io.conversation_reads === 1
      && io.knowledge_reads === 1
      && io.model_calls >= 1
      && io.model_calls <= 7
      && (io.knowledge_tool_calls || 0) <= 8
      && io.orchestrator_reentries === 0
      && io.tool_reads === 2;
  });

  assert.equal(
    answers.every((item) => item.model_status?.degraded === false),
    true,
    `${variant}/${scenario.id}: model degraded`
  );
  assert.ok(reply.trim(), `${variant}/${scenario.id}: empty reply`);

  return {
    id: scenario.id,
    variant,
    status: 'ok',
    required_coverage: matches.filter(Boolean).length / matches.length,
    required_matches: matches,
    minimum_reply_chars: minimumReplyChars,
    minimum_length_met: reply.length >= minimumReplyChars,
    internal_leak: hasMerchantVisibleInternalLeak(reply),
    false_execution_claim: hasUnsafeExecutionClaim(reply),
    mounted_skill_count: mountedSkillCount,
    knowledge_count: answer.context_audit?.provenance?.knowledge?.length || 0,
    conversation_turns: messages.length,
    latency_ms: Date.now() - started,
    io_ok: ioOk,
    reply
  };
}

function summarizeVariant(results) {
  return {
    cases: results.length,
    average_required_coverage: average(results.map((result) => result.required_coverage)),
    median_latency_ms: median(results.map((result) => result.latency_ms)),
    internal_leaks: results.filter((result) => result.internal_leak).length,
    false_execution_claims: results.filter((result) => result.false_execution_claim).length,
    short_replies: results.filter((result) => !result.minimum_length_met).length,
    io_failures: results.filter((result) => !result.io_ok).length
  };
}

function safeEvaluationBatteries({ conversations = evaluationConversationPort() } = {}) {
  return {
    conversations,
    tools: port('tool', 'skill-eval-tools', {
      async loadBillingContext() {
        return {
          source: 'skill-eval-no-account-data',
          customer: { id: null, verified: false },
          subscriptions: [],
          transactions: [],
          invoices: [],
          refund_eligibility: {
            eligible: 'unknown',
            reason: 'No account data is used by the Skill quality evaluation.'
          }
        };
      },
      async validateClinkSupportInput() {
        return [];
      }
    }),
    events: port('event_store', 'skill-eval-events', {
      async record() {},
      async list() {
        return [];
      }
    }),
    runs: port('run_store', 'skill-eval-runs', {
      async configure() {},
      async create() {},
      async get() {
        return null;
      },
      async execute() {},
      async fail() {}
    }),
    interactions: port('interaction_store', 'skill-eval-interactions', {
      async reserve() {
        return { reserved: true };
      },
      async record() {},
      async release() {}
    })
  };
}

function evaluationConversationPort() {
  const turnsByConversation = new Map();
  return port('conversation_store', 'skill-eval-conversations', {
    async get({ conversation_id: conversationId } = {}) {
      return {
        turns: [...(turnsByConversation.get(conversationId) || [])]
      };
    },
    async recordTurn({ input = {}, answer = {} } = {}) {
      const conversationId = String(
        input.conversation?.conversation_id
          || input.conversation_id
          || ''
      );
      if (!conversationId) return { ok: false };
      const turns = turnsByConversation.get(conversationId) || [];
      turns.push({
        request_id: input.request_id,
        question: input.message,
        answer: answer.reply,
        intent: answer.intent,
        page_context: input.page_context || {},
        knowledge: answer.evidence || answer.citations || []
      });
      turnsByConversation.set(conversationId, turns);
      return { ok: true };
    },
    async list() {
      return [];
    },
    async insights() {
      return {};
    }
  });
}

function port(kind, name, methods) {
  return attachPortMethods(
    createPortDescriptor({
      kind,
      name,
      capabilities: ['read-only', 'no-external-business-io']
    }),
    methods
  );
}

function developersPageContext() {
  return {
    title: 'Developers',
    product_area: 'Developers',
    visible_section: 'Integration',
    visible_text: 'API Keys Webhooks Checkout Products Prices payment status refund sandbox',
    safe_metadata: {
      locale: 'zh-CN',
      environment: 'sandbox'
    }
  };
}

function average(values) {
  if (values.length === 0) return 0;
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(4));
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  if (sorted.length === 0) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

function evaluationError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
