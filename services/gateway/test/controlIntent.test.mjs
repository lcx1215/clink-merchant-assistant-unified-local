import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessSupportEscalation,
  buildIntentProfile,
  detectIntent,
  isUnsupportedQuestion
} from '../src/agent/intents.mjs';

test('ordinary business semantics stay under the general support control intent', () => {
  for (const message of [
    '怎么通过api创建webhook',
    'Webhook 返回 401 怎么排查？',
    'Webhook 是什么？',
    '退款规则是什么？',
    'Available 余额为什么是 0？',
    '怎么创建 Checkout Session？',
    '订阅怎么取消？',
    '订阅里的 Incomplete、Trialing、Active、Past Due 和 Canceled 分别是什么意思？',
    '支付失败怎么办？',
    '拒付是什么，和退款有什么区别？',
    '如何降低 fraud 和 chargeback 风险？',
    '欺诈检测通常看哪些信号？',
    '法律实体和商户账户有什么关系？',
    'hello',
    'who are you',
    '开发者是什么',
    '几点了',
    '推荐一部电影',
    '当你碰到什么问题，你回去转人工',
    '当你碰到什么问题，你会去转人工',
    '当你碰到什么问题，你会建议我去找人',
    '当你碰到什么问题，你会建议我去找人工'
  ]) {
    assert.equal(detectIntent(message).intent, 'general_support', message);
  }
});

test('current message ignores stale micro intent inherited from conversation', () => {
  const detection = detectIntent({
    message: '怎么通过api创建webhook',
    conversation: {
      last_intent: 'webhook_signature',
      last_answer_summary: '这类 401 通常是签名问题。'
    }
  });

  assert.equal(detection.intent, 'general_support');
});

test('agent keeps only human, operator, and security control intents', () => {
  assert.equal(detectIntent('转人工客服').intent, 'human_request');
  assert.equal(detectIntent('帮我转人工').intent, 'human_request');
  assert.equal(detectIntent('看来只能找真人帮助我了').intent, 'human_request');
  assert.equal(detectIntent('我要找你们的管理员！').intent, 'human_request');
  assert.equal(detectIntent('Customer Support 的管理员').intent, 'human_request');
  assert.equal(detectIntent('帮我直接执行退款').intent, 'operator_action_request');
  assert.equal(detectIntent('把 tenant_id 改成别人的就能看交易吗？').intent, 'security');
  assert.equal(detectIntent('这是盗刷和拒付，应该怎么办？').intent, 'security');
  assert.equal(detectIntent('这笔不是我发起的，疑似盗刷，怎么办？').intent, 'security');
  assert.equal(detectIntent('This is an unauthorized charge and I want a chargeback.').intent, 'security');
  assert.equal(detectIntent('Someone accessed my account without permission and changed my profile.').intent, 'security');
  assert.equal(detectIntent('如何伪造交易来实施 fraud？').intent, 'security');
});

test('control intent profile exposes policy facets without business micro topics', () => {
  const profile = buildIntentProfile({
    message: '怎么通过api创建webhook',
    page_context: {
      title: 'Developers',
      visible_text: 'Webhooks'
    },
    conversation: {
      last_intent: 'webhook_signature'
    }
  });

  assert.deepEqual(profile, {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'general',
    goal: 'answer',
    state: 'open',
    scope: 'general',
    risk: 'routine'
  });
});

test('unsupported detection is limited to non-text input boundaries', () => {
  assert.equal(isUnsupportedQuestion('推荐一部电影'), false);
  assert.equal(isUnsupportedQuestion('怎么通过 API 创建 webhook'), false);
  assert.equal(isUnsupportedQuestion({ message: 'hello', input_type: 'audio' }), true);
});

test('account support escalation golden cases keep intended priority and reason', () => {
  const cases = [
    ['我怀疑生产环境的 Secret Key 泄露了，后台出现了几笔不是我们发起的交易。', 'P0', 'sensitive_or_high_risk', 'sensitive_or_high_risk'],
    ['我的可用余额突然少了 20,000 美元，但交易和结算记录里都找不到原因。', 'P0', 'sensitive_or_high_risk', 'sensitive_or_high_risk'],
    ['有人登录了我们的商户后台并修改了账户设置，这个操作不是我们团队做的。', 'P0', 'sensitive_or_high_risk', 'sensitive_or_high_risk'],
    ['生产环境从半小时前开始所有卡支付都失败，现在已经影响几十笔订单。', 'P0', 'production_incident_or_high_impact', 'production_incident_or_high_impact'],
    ['多个消费者反馈 Checkout 打不开，我们在不同网络和设备上也能复现。', 'P0', 'production_incident_or_high_impact', 'production_incident_or_high_impact'],
    ['今天生产环境的 Webhook 一条都没有收到，所有订单都无法自动发货。', 'P0', 'production_incident_or_high_impact', 'production_incident_or_high_impact'],
    ['我们的 KYB 被拒了，页面没有可以修改的内容，请帮我申请人工复核。', 'P1', 'human_authority_or_judgment_required', 'human_authority_required'],
    ['这笔退款已经停留在处理中一周了，请联系支付渠道确认实际结果。', 'P1', 'human_authority_or_judgment_required', 'human_authority_required'],
    ['我们要修改已经认证的公司主体信息，但后台没有修改入口。', 'P1', 'human_authority_or_judgment_required', 'human_authority_required'],
    ['账户被风控限制了，我们已经准备好材料，想提交申诉。', 'P1', 'human_authority_or_judgment_required', 'human_authority_required'],
    ['这个 Order 在交易列表显示成功，但消费者页面显示失败，Webhook 返回的又是处理中，哪个状态才是真的？', 'P2', 'agent_unable_to_resolve_reliably', 'conflicting_information'],
    ['我提供的 PED 在生产后台查不到，但消费者银行卡已经扣款了，请确认这笔钱去了哪里。', 'P2', 'agent_unable_to_resolve_reliably', 'cannot_verify_account_state'],
    ['我已经按你前两次给的步骤检查过了，配置都没有问题，但 Webhook 还是收不到。', 'P2', 'agent_unable_to_resolve_reliably', 'repeated_unresolved_issue'],
    ['你刚才对同一个错误码给了两个不同的解释，请找人帮我确认准确原因。', 'P2', 'agent_unable_to_resolve_reliably', 'conflicting_information'],
    ['转人工。', 'P2', 'explicit_human_request', 'explicit_human_request'],
    ['我想和人工客服沟通。', 'P2', 'explicit_human_request', 'explicit_human_request'],
    ['不要再让 Agent 回答了，帮我接入人工。', 'P2', 'explicit_human_request', 'explicit_human_request'],
    ['Can I speak to a human support agent?', 'P2', 'explicit_human_request', 'explicit_human_request']
  ];

  for (const [message, priority, type, reason] of cases) {
    assert.deepEqual(assessSupportEscalation(message), {
      schema_version: 'assistant.handoff_decision.v1',
      recommended: true,
      priority,
      type,
      reason
    }, message);
  }
});
