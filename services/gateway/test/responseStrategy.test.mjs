import test from 'node:test';
import assert from 'node:assert/strict';
import { assembleAnswerGrounding } from '../src/agent/grounding.mjs';
import { selectResponseStrategy } from '../src/agent/responseStrategy.mjs';

test('ordinary requests stay open for one model call regardless of business topic', () => {
  for (const message of [
    'Webhook 是什么？',
    'Webhook 401 怎么排查？',
    '退款 API 怎么用？',
    '当前页面下一步做什么？',
    '没听懂'
  ]) {
    const strategy = selectResponseStrategy({
      query: {
        message,
        page_context: {
          title: 'Developers',
          visible_text: 'Webhook API'
        },
        conversation_memory: {
          turns: [{
            intent: 'webhook_signature',
            question: 'old question',
            answer: 'old answer'
          }]
        }
      },
      detection: {
        intent: 'general_support',
        confidence: 0.72
      },
      knowledge: [{ id: 'doc' }]
    });

    assert.deepEqual(strategy, {
      answer_mode: 'open_answer',
      action_requested: false,
      knowledge_specificity: 'retrieved',
      effective_intent: 'general_support'
    });
  }
});

test('control intents remain model-answerable and operator requests stay non-executable', () => {
  const human = selectResponseStrategy({
    query: { message: '转人工' },
    detection: { intent: 'human_request', confidence: 0.95 }
  });
  const operator = selectResponseStrategy({
    query: { message: '帮我直接执行退款' },
    detection: { intent: 'operator_action_request', confidence: 0.94 }
  });
  const security = selectResponseStrategy({
    detection: { intent: 'security', confidence: 0.93 }
  });

  assert.equal(human.answer_mode, 'open_answer');
  assert.equal(human.action_requested, false);
  assert.equal(operator.answer_mode, 'open_answer');
  assert.equal(operator.action_requested, true);
  assert.equal(security.answer_mode, 'open_answer');
  assert.equal(security.action_requested, false);
});

test('answerable security metadata does not create a separate response path', () => {
  const strategy = selectResponseStrategy({
    detection: {
      intent: 'security',
      confidence: 0.93,
      answerable: true
    },
    knowledge: []
  });

  assert.deepEqual(strategy, {
    answer_mode: 'open_answer',
    action_requested: false,
    knowledge_specificity: 'none',
    effective_intent: 'security'
  });
});

test('grounding and response strategy trust the classified control intent without rereading the message', () => {
  const detection = {
    intent: 'general_support',
    confidence: 0.72
  };
  const intentProfile = {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'general',
    goal: 'answer',
    state: 'open',
    scope: 'general',
    risk: 'routine'
  };
  const query = {
    message: '帮我直接执行退款',
    response_language: 'zh-CN'
  };
  const strategy = selectResponseStrategy({
    query,
    detection,
    knowledge: []
  });
  const grounding = assembleAnswerGrounding(query, {
    detection,
    intentProfile,
    knowledge: []
  });

  assert.equal(strategy.action_requested, false);
  assert.equal(strategy.answer_mode, 'open_answer');
  assert.deepEqual(grounding.detection, detection);
  assert.deepEqual(grounding.intent_profile, intentProfile);
  assert.equal(grounding.response_strategy.action_requested, false);
  assert.equal(grounding.handoff, false);
});
