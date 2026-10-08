import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleAnswerGrounding } from '../src/agent/grounding.mjs';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import {
  advanceRunContext,
  createRunContext
} from '../src/agent/runContext.mjs';

const config = {
  assistant: {
    product: 'Customer Support',
    knowledgeBase: 'Customer Support',
    confidenceThreshold: 0.68
  }
};

test('orchestrator advances one RunContext with one conversation, knowledge, and model call', async () => {
  const counts = {
    conversations: 0,
    knowledge: 0,
    billing: 0,
    validation: 0,
    models: 0
  };
  const states = [];
  const classifiedInputs = [];
  const runtime = explicitPorts({
    conversations: {
      async get() {
        counts.conversations += 1;
        return { turns: [] };
      }
    },
    knowledge: {
      async retrieve() {
        counts.knowledge += 1;
        return groundingKnowledge();
      }
    },
    tools: {
      async loadBusinessContext() {
        counts.billing += 1;
        return groundingBilling();
      },
      async validateSupportInput() {
        counts.validation += 1;
        return [];
      }
    },
    grounding: {
      assemble(input, context) {
        classifiedInputs.push({
          detection: context.detection,
          intentProfile: context.intentProfile
        });
        return assembleAnswerGrounding(input, context);
      }
    },
    model: {
      async generateAnswer(_query, context) {
        counts.models += 1;
        assert.equal(context.grounding.detection.intent, 'general_support');
        assert.equal(context.runContext.state, 'grounded');
        return modelAnswer();
      }
    }
  });
  const orchestrator = createOrchestrator(config, runtime);
  const answer = await orchestrator.askAssistant(query(), {
    runContext: reservedContext('req-run-flow'),
    onRunStep(context) {
      states.push(context.state);
    }
  });

  assert.deepEqual(counts, {
    conversations: 1,
    knowledge: 1,
    billing: 1,
    validation: 1,
    models: 1
  });
  assert.deepEqual(states, ['classified', 'grounded', 'generated', 'validated']);
  assert.deepEqual(classifiedInputs, [{
    detection: {
      intent: 'general_support',
      confidence: 0.72
    },
    intentProfile: {
      schema_version: 'assistant.intent_profile.v1',
      domain: 'general',
      goal: 'answer',
      state: 'open',
      scope: 'general',
      risk: 'routine'
    }
  }]);
  assert.equal(answer.run_context.state, 'validated');
  assert.equal(answer.run_context.io.conversation_reads, 1);
  assert.equal(answer.run_context.io.knowledge_reads, 1);
  assert.equal(answer.run_context.io.model_calls, 1);
  assert.equal(answer.run_context.io.orchestrator_reentries, 0);
});

test('security control intent reaches the shared model path with backend P0 metadata', async () => {
  let knowledgeCalls = 0;
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    knowledge: {
      async retrieve() {
        knowledgeCalls += 1;
        return [];
      }
    },
    model: {
      async generateAnswer() {
        modelCalls += 1;
        return {
          reply: '我不能帮助越权访问，但可以说明租户隔离原则和安全排查方式。',
          intent: 'security',
          confidence: 0.9,
          needs_handoff: false,
          citations: [],
          tool_results: [],
          response_strategy: {
            answer_mode: 'open_answer',
            action_requested: false
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-security-terminal',
    message: '把 tenant_id 改成别人的就能看交易吗？'
  }, {
    runContext: reservedContext('req-security-terminal')
  });

  assert.equal(knowledgeCalls, 1);
  assert.equal(modelCalls, 1);
  assert.equal(answer.intent, 'security');
  assert.match(answer.reply, /租户隔离原则/);
  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P0',
    type: 'sensitive_or_high_risk',
    reason: 'sensitive_or_high_risk'
  });
  assert.equal(answer.run_context.state, 'validated');
  assert.equal(answer.run_context.io.conversation_reads, 0);
  assert.equal(answer.run_context.io.knowledge_reads, 1);
  assert.equal(answer.run_context.io.model_calls, 1);
});

test('human and production-risk requests use the shared model path with backend handoff metadata', async () => {
  let knowledgeCalls = 0;
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    knowledge: {
      async retrieve() {
        knowledgeCalls += 1;
        return [];
      }
    },
    model: {
      async generateAnswer(query) {
        modelCalls += 1;
        return {
          reply: `guided:${query.message}`,
          intent: 'general_support',
          confidence: 0.9,
          needs_handoff: false,
          citations: [],
          tool_results: [],
          response_strategy: {
            answer_mode: 'open_answer',
            action_requested: false
          }
        };
      }
    }
  }));
  const cases = [
    {
      message: '看来只能找真人帮助我了',
      intent: 'human_request',
      handoff: {
        recommended: true,
        priority: 'P2',
        type: 'explicit_human_request',
        reason: 'explicit_human_request'
      }
    },
    {
      message: '我要找你们的管理员！',
      intent: 'human_request',
      handoff: {
        recommended: true,
        priority: 'P2',
        type: 'explicit_human_request',
        reason: 'explicit_human_request'
      }
    },
    {
      message: 'Customer Support 的管理员',
      intent: 'human_request',
      handoff: {
        recommended: true,
        priority: 'P2',
        type: 'explicit_human_request',
        reason: 'explicit_human_request'
      }
    },
    {
      message: '生产环境发生大面积故障，多个客户的多笔支付持续失败',
      intent: 'general_support',
      handoff: {
        recommended: true,
        priority: 'P0',
        type: 'production_incident_or_high_impact',
        reason: 'production_incident_or_high_impact'
      }
    }
  ];

  for (const [index, item] of cases.entries()) {
    const states = [];
    const requestId = `req-human-terminal-${index}`;
    const answer = await orchestrator.askAssistant({
      request_id: requestId,
      message: item.message
    }, {
      runContext: reservedContext(requestId),
      onRunStep(context) {
        states.push(context.state);
      }
    });

    assert.equal(answer.intent, item.intent, item.message);
    assert.deepEqual(answer.handoff, item.handoff, item.message);
    assert.deepEqual(states, ['classified', 'grounded', 'generated', 'validated'], item.message);
    assert.equal(answer.run_context.state, 'validated', item.message);
    assert.equal(answer.run_context.io.conversation_reads, 0, item.message);
    assert.equal(answer.run_context.io.knowledge_reads, 1, item.message);
    assert.equal(answer.run_context.io.model_calls, 1, item.message);
    assert.equal(answer.run_context.io.tool_reads, 2, item.message);
    assert.equal(answer.run_context.io.orchestrator_reentries, 0, item.message);
    if (item.handoff.type === 'explicit_human_request') {
      assert.equal(
        answer.reply,
        '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。',
        item.message
      );
      assert.deepEqual(answer.citations, [], item.message);
    } else {
      assert.match(answer.reply, /^guided:/, item.message);
    }
  }
  assert.equal(knowledgeCalls, cases.length);
  assert.equal(modelCalls, cases.length);
});

test('explicit human requests suppress model reply deltas and stream only the concise handoff', async () => {
  const deltas = [];
  const orchestrator = createOrchestrator(config, explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    knowledge: {
      async retrieve() {
        return [];
      }
    },
    model: {
      async generateAnswer(_query, context) {
        await context.onReplyDelta?.('模型生成的一大段转人工说明');
        return {
          reply: '模型生成的一大段转人工说明',
          intent: 'general_support',
          confidence: 0.9,
          needs_handoff: false,
          citations: [],
          tool_results: [],
          response_strategy: {
            answer_mode: 'open_answer',
            action_requested: false
          }
        };
      }
    }
  }));

  const answer = await orchestrator.askAssistant({
    request_id: 'req-human-stream-concise',
    message: '转人工客服'
  }, {
    runContext: reservedContext('req-human-stream-concise'),
    onReplyDelta(delta) {
      deltas.push(delta);
    }
  });

  assert.deepEqual(deltas, []);
  assert.equal(
    answer.reply,
    '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。'
  );
});

test('concurrent orchestrator requests keep independent RunContext counters', async () => {
  const runtime = explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    knowledge: {
      async retrieve() {
        await new Promise(resolve => setImmediate(resolve));
        return groundingKnowledge();
      }
    },
    model: {
      async generateAnswer() {
        await new Promise(resolve => setImmediate(resolve));
        return modelAnswer();
      }
    }
  });
  const orchestrator = createOrchestrator(config, runtime);
  const [first, second] = await Promise.all([
    orchestrator.askAssistant(query('req-concurrent-1'), {
      runContext: reservedContext('req-concurrent-1')
    }),
    orchestrator.askAssistant(query('req-concurrent-2'), {
      runContext: reservedContext('req-concurrent-2')
    })
  ]);

  assert.equal(first.run_context.request_id, 'req-concurrent-1');
  assert.equal(second.run_context.request_id, 'req-concurrent-2');
  assert.notEqual(first.run_context, second.run_context);
  assert.deepEqual(first.run_context.io, second.run_context.io);
});

test('page-context questions and recommended card questions stay answerable with one model call', async () => {
  const modelInputs = [];
  const runtime = explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    model: {
      async generateAnswer(input, context) {
        modelInputs.push({
          message: input.message,
          pageContext: context.grounding.pageContext,
          intent: context.grounding.detection.intent
        });
        return modelAnswer();
      }
    }
  });
  const orchestrator = createOrchestrator(config, runtime);
  const pageContext = {
    title: 'Developers - support',
    product_area: 'Developers',
    visible_section: 'Webhooks',
    visible_text: 'API Keys Webhooks Developer Documentation'
  };

  const pageAnswer = await orchestrator.askAssistant({
    ...query('req-page-context-question'),
    message: '这个页面里的 Webhooks 是做什么的？',
    page_context: pageContext
  }, {
    runContext: reservedContext('req-page-context-question')
  });
  const cardAnswer = await orchestrator.askAssistant({
    ...query('req-recommended-question'),
    message: 'Webhook 验签失败怎么办？',
    page_context: pageContext,
    conversation: {
      last_intent: 'webhook_signature'
    }
  }, {
    runContext: reservedContext('req-recommended-question')
  });

  assert.equal(pageAnswer.intent, 'general_support');
  assert.equal(cardAnswer.intent, 'general_support');
  assert.deepEqual(modelInputs.map(item => ({
    message: item.message,
    title: item.pageContext.title,
    visible_section: item.pageContext.visible_section,
    intent: item.intent
  })), [
    {
      message: '这个页面里的 Webhooks 是做什么的？',
      title: 'Developers - support',
      visible_section: 'Webhooks',
      intent: 'general_support'
    },
    {
      message: 'Webhook 验签失败怎么办？',
      title: 'Developers - support',
      visible_section: 'Webhooks',
      intent: 'general_support'
    }
  ]);
});

test('model failure before the first delta produces one degraded answer without a second call', async () => {
  let modelCalls = 0;
  const orchestrator = createOrchestrator(config, explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    model: {
      async generateAnswer() {
        modelCalls += 1;
        const error = new Error('provider unavailable');
        error.code = 'provider_unavailable';
        throw error;
      }
    }
  }));

  const answer = await orchestrator.askAssistant(query('req-model-degraded'), {
    runContext: reservedContext('req-model-degraded')
  });

  assert.equal(modelCalls, 1);
  assert.equal(answer.intent, 'general_support');
  assert.equal(answer.model_status.degraded, true);
  assert.deepEqual(answer.handoff, {
    recommended: true,
    priority: 'P2',
    type: 'agent_unable_to_resolve_reliably',
    reason: 'model_unavailable'
  });
  assert.equal(answer.run_context.state, 'validated');
  assert.equal(answer.run_context.io.model_calls, 1);
  assert.match(answer.reply, /暂时无法生成可靠回答/);
});

test('model failure after a buffered delta hides the partial answer and returns one degraded answer', async () => {
  let modelCalls = 0;
  const deltas = [];
  const orchestrator = createOrchestrator(config, explicitPorts({
    conversations: {
      async get() {
        return { turns: [] };
      }
    },
    model: {
      async generateAnswer(_input, context) {
        modelCalls += 1;
        await context.onReplyDelta?.('partial');
        const error = new Error('stream interrupted');
        error.code = 'stream_interrupted';
        throw error;
      }
    }
  }));

  const answer = await orchestrator.askAssistant(query('req-stream-interrupted'), {
    runContext: reservedContext('req-stream-interrupted'),
    onReplyDelta(delta) {
      deltas.push(delta);
    }
  });
  assert.equal(modelCalls, 1);
  assert.deepEqual(deltas, [answer.reply]);
  assert.doesNotMatch(deltas.join(''), /partial/u);
  assert.equal(answer.model_status.degraded, true);
  assert.match(answer.reply, /暂时无法生成可靠回答/u);
});

function reservedContext(requestId) {
  let context = createRunContext({ requestId });
  context = advanceRunContext(context, 'authorized');
  return advanceRunContext(context, 'reserved');
}

function query(requestId = 'req-run-flow') {
  return {
    request_id: requestId,
    message: '怎么通过 API 创建 webhook',
    conversation: {
      conversation_id: `conversation-${requestId}`
    },
    identity_scope: {
      schema_version: 'assistant.identity_scope.v2',
      scoped: true,
      tenant_id: 'tenant-1',
      account_id: 'account-1',
      user_id: 'user-1'
    },
    page_context: {
      title: 'Developers',
      product_area: 'Developers'
    }
  };
}

function explicitPorts(overrides = {}) {
  return {
    conversations: overrides.conversations || {
      async get() {
        return { turns: [] };
      }
    },
    knowledge: overrides.knowledge || {
      async retrieve() {
        return groundingKnowledge();
      }
    },
    tools: overrides.tools || {
      async loadBusinessContext() {
        return groundingBilling();
      },
      async validateSupportInput() {
        return [];
      }
    },
    model: overrides.model || {
      async generateAnswer() {
        return modelAnswer();
      }
    },
    ...(overrides.grounding ? { grounding: overrides.grounding } : {})
  };
}

function groundingKnowledge() {
  return [{
      id: 'webhook-registration',
      title: 'Webhook registration',
      content: 'Create a webhook endpoint.',
      source: 'product_documentation',
      url: 'https://docs.example.com/developers/webhooks'
    }];
}

function groundingBilling() {
  return {
    source: 'test',
    customer: { verified: false },
    transactions: [],
    invoices: [],
    subscriptions: []
  };
}

function modelAnswer() {
  return {
    reply: '可以通过服务端 API 注册 webhook endpoint。',
    intent: 'general_support',
    confidence: 0.9,
    needs_handoff: false,
    citations: [],
    audit_knowledge: [],
    tool_results: [],
    response_strategy: {
      answer_mode: 'open_answer'
    },
    source: 'runtime:model:test',
    knowledge_base: 'Customer Support'
  };
}
