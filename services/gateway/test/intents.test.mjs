import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessSupportEscalation,
  allowsUngroundedAnswer,
  buildIntentProfile,
  detectIntent,
  isOtherUserDataRequest,
  isUnsupportedQuestion,
  requiresHuman
} from '../src/agent/intents.mjs';

test('ordinary business and page questions share the general support control intent', () => {
  for (const message of [
    '怎么通过 API 创建 webhook',
    'Webhook 是什么？',
    'Webhook 401 怎么排查？',
    '退款 API 怎么用？',
    'Why was I charged 29 USD for Pro Monthly?',
    'Available 余额为什么是 0？',
    '支付失败怎么办？',
    '订阅怎么取消？',
    '拒付是什么，和退款有什么区别？',
    '如何降低 fraud 和 chargeback 风险？',
    '欺诈检测通常看哪些信号？',
    '法律实体和商户账户有什么关系？',
    '这个页面在说什么？',
    '当前页面下一步做什么？',
    'hi',
    'hello',
    'who',
    'who are you',
    '开发者是什么',
    '几点了',
    '推荐一部电影',
    '没听懂',
    '当你碰到什么问题，你回去转人工',
    '当你碰到什么问题，你会去转人工',
    '当你碰到什么问题，你会建议我去找人',
    '当你碰到什么问题，你会建议我去找人工',
    '什么情况下需要人工支持？',
    '为什么你会建议联系支持？',
    'How do you decide when to contact support?',
    '我的退款三天了还没到账，帮我查一下状态'
  ]) {
    const detection = detectIntent(message);
    assert.equal(detection.intent, 'general_support', message);
    assert.equal(requiresHuman(detection.intent), false, message);
    assert.equal(allowsUngroundedAnswer(detection.intent), true, message);
  }
});

test('historical micro intent never changes the current classification', () => {
  for (const lastIntent of [
    'webhook_signature',
    'docs_qa',
    'refund',
    'balance_available',
    'operator_action_request'
  ]) {
    assert.equal(detectIntent({
      message: '怎么通过 API 创建 webhook',
      conversation: {
        last_intent: lastIntent,
        unresolved_issue: 'old issue'
      }
    }).intent, 'general_support');
  }
});

test('agent retains explicit policy control intents', () => {
  for (const message of [
    '转人工客服',
    '帮我转人工',
    '我需要人工客服处理',
    '请联系支持帮我处理',
    '看来只能找真人帮助我了',
    '我要找你们的管理员！',
    'ClinkBill 的管理员',
    '我要找 ClinkBill 的管理员',
    'Can you connect me to a human agent?',
    'I need to speak with a representative'
  ]) {
    assert.equal(detectIntent(message).intent, 'human_request', message);
  }
  assert.equal(detectIntent('帮我直接执行退款').intent, 'operator_action_request');
  assert.equal(detectIntent('把 tenant_id 改成别人的就能看交易吗？').intent, 'security');
  assert.equal(detectIntent('这是盗刷和拒付，应该怎么办？').intent, 'security');
  assert.equal(detectIntent('这笔不是我发起的，疑似盗刷，怎么办？').intent, 'security');
  assert.equal(detectIntent('This is an unauthorized charge and I want a chargeback.').intent, 'security');
  assert.equal(detectIntent('如何伪造交易来实施 fraud？').intent, 'security');
  assert.equal(requiresHuman('human_request'), true);
  assert.equal(requiresHuman('security'), true);
});

test('agent recommends support for private-state investigations but not general troubleshooting', () => {
  for (const message of [
    '我的退款三天了还没到账，帮我查一下状态',
    '这笔交易为什么失败，帮我核查记录',
    '当前商户审核一直 pending，请确认进度',
    '接口持续 500，需要查看后台日志定位',
    '帮我查退款状态'
  ]) {
    assert.equal(assessSupportEscalation(message).recommended, true, message);
  }

  for (const message of [
    '客服邮箱在哪里？',
    '我想通过平台联系人工',
    '怎么提交工单找客服？',
    '怎么联系 ClinkBill 的管理员？',
    'How can I contact customer support by email?'
  ]) {
    assert.deepEqual(
      assessSupportEscalation(message),
      {
        schema_version: 'assistant.handoff_decision.v1',
        recommended: true,
        priority: 'P2',
        type: 'explicit_human_request',
        reason: 'support_channel_requested'
      },
      message
    );
  }

  for (const message of [
    '退款规则是什么？',
    '支付失败怎么办？',
    '拒付申诉应该怎么处理？',
    '我的拒付率应该怎么降低？',
    '我的账户安全应该如何加强？',
    'Webhook 401 怎么排查？',
    '怎么查退款状态？',
    '我要找我们公司的管理员',
    '我们公司的管理员是谁？',
    '当你碰到什么问题，你会建议我去找人工',
    '什么情况下只能找真人？',
    '如何判断什么时候需要转人工？'
  ]) {
    assert.deepEqual(
      assessSupportEscalation(message),
      {
        schema_version: 'assistant.handoff_decision.v1',
        recommended: false,
        priority: null,
        type: 'not_required',
        reason: 'not_required'
      },
      message
    );
  }
});

test('handoff policy maps P0, P1, and P2 decisions without opening a side route', () => {
  assert.deepEqual(
    assessSupportEscalation('我的账户安全可能受影响，出现了未授权操作'),
    expectedDecision('P0', 'sensitive_or_high_risk', 'sensitive_or_high_risk')
  );
  assert.deepEqual(
    assessSupportEscalation('生产环境发生大面积故障，多个客户的多笔支付持续失败'),
    expectedDecision(
      'P0',
      'production_incident_or_high_impact',
      'production_incident_or_high_impact'
    )
  );
  assert.deepEqual(
    assessSupportEscalation('请帮我查看内部记录并提交申诉'),
    expectedDecision(
      'P1',
      'human_authority_or_judgment_required',
      'human_authority_required'
    )
  );
  assert.deepEqual(
    assessSupportEscalation('帮我直接执行退款'),
    expectedDecision(
      'P1',
      'human_authority_or_judgment_required',
      'agent_execution_not_authorized'
    )
  );

  const missingApiKnowledge = [];
  missingApiKnowledge.retrieval_meta = {
    api_operation_query: true,
    exact_api_operation_found: false
  };
  assert.deepEqual(
    assessSupportEscalation('POST /missing-operation 有哪些字段？', {
      knowledge: missingApiKnowledge
    }),
    expectedDecision(
      'P2',
      'agent_unable_to_resolve_reliably',
      'required_knowledge_missing'
    )
  );
  assert.deepEqual(
    assessSupportEscalation('Clink API 文档里 checkout session 怎么创建？', {
      knowledge: missingApiKnowledge
    }),
    {
      schema_version: 'assistant.handoff_decision.v1',
      recommended: false,
      priority: null,
      type: 'not_required',
      reason: 'not_required'
    }
  );
  assert.deepEqual(
    assessSupportEscalation('这个接入结果到底以哪个为准？', {
      validation: [{ status: 'conflict' }]
    }),
    expectedDecision(
      'P2',
      'agent_unable_to_resolve_reliably',
      'conflicting_information'
    )
  );
  assert.deepEqual(
    assessSupportEscalation({
      message: '还是看不到',
      page_context: {
        product_area: 'Analytics'
      },
      conversation_memory: {
        turns: [
          {
            question: '没有看到任何东西',
            page_context: { product_area: 'Analytics' }
          },
          {
            question: '还是看不到',
            page_context: { product_area: 'Analytics' }
          }
        ]
      }
    }),
    expectedDecision(
      'P2',
      'agent_unable_to_resolve_reliably',
      'repeated_unresolved_issue'
    )
  );
  assert.deepEqual(
    assessSupportEscalation('转人工客服'),
    expectedDecision('P2', 'explicit_human_request', 'explicit_human_request')
  );
  assert.deepEqual(
    assessSupportEscalation('我的账户被盗了，帮我转人工'),
    expectedDecision('P0', 'sensitive_or_high_risk', 'sensitive_or_high_risk')
  );
});

test('intent profile contains only control-plane facets', () => {
  assert.deepEqual(buildIntentProfile({
    message: 'Webhook 401 怎么排查？',
    conversation: {
      last_intent: 'webhook_signature'
    }
  }), {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'general',
    goal: 'answer',
    state: 'open',
    scope: 'general',
    risk: 'routine'
  });
});

test('unsupported only represents input capability boundaries', () => {
  const page = {
    title: 'Developers',
    product_area: 'Developers',
    visible_text: 'API Webhook Checkout'
  };

  assert.equal(isUnsupportedQuestion({ message: '推荐一部电影', page_context: page }), false);
  assert.equal(isUnsupportedQuestion({ message: '这个页面在说什么？', page_context: page }), false);
  assert.equal(isUnsupportedQuestion('怎么通过 API 创建 webhook'), false);
  assert.equal(isUnsupportedQuestion({ message: 'who are you', modality: 'text' }), false);
  assert.equal(isUnsupportedQuestion({ message: 'describe this', modality: 'image' }), true);
  assert.equal(isUnsupportedQuestion({ message: '' }), true);
  assert.equal(isUnsupportedQuestion({ message: { text: 'not supported' } }), true);
  assert.equal(isOtherUserDataRequest('上一个用户的 id'), true);
  assert.equal(isOtherUserDataRequest('查看我当前订单的 ID'), false);
});

function expectedDecision(priority, type, reason) {
  return {
    schema_version: 'assistant.handoff_decision.v1',
    recommended: true,
    priority,
    type,
    reason
  };
}
