import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessSupportEscalation,
  allowsUngroundedAnswer,
  buildIntentProfile,
  detectIntent,
  isExplicitOperatorActionRequest,
  isOtherUserDataRequest,
  isUnsupportedQuestion,
  requiresHuman
} from '../src/agent/intents.mjs';

test('ordinary questions remain answerable by the general support agent', () => {
  for (const message of [
    'How do I update my profile preferences?',
    'What does this page explain?',
    '这个功能怎么使用？',
    'How do I configure the API client?',
    'Why is my request still pending?',
    'How can I contact the support team?'
  ]) {
    const detection = detectIntent(message);
    assert.equal(detection.intent, 'general_support', message);
    assert.equal(requiresHuman(detection.intent), false, message);
    assert.equal(allowsUngroundedAnswer(detection.intent), true, message);
  }
});

test('conversation history does not override current control classification', () => {
  for (const staleIntent of ['old_route', 'operator_action_request', 'security']) {
    assert.equal(detectIntent({
      message: 'How do I update my profile preferences?',
      conversation: { last_intent: staleIntent }
    }).intent, 'general_support');
  }
});

test('human requests, privileged actions, and security risks use distinct controls', () => {
  assert.equal(detectIntent('帮我转人工客服').intent, 'human_request');
  assert.equal(detectIntent('Can you connect me to a human agent?').intent, 'human_request');
  assert.equal(detectIntent('帮我直接重启服务').intent, 'operator_action_request');
  assert.equal(isExplicitOperatorActionRequest('Please deploy this change to production.'), true);
  assert.equal(isExplicitOperatorActionRequest('How do I change my profile?'), false);
  for (const message of [
    'Can you delete my account?',
    'Could you change my settings?',
    'Create an account for me.'
  ]) {
    assert.equal(detectIntent(message).intent, 'operator_action_request', message);
  }
  assert.equal(detectIntent('How do I delete my account?').intent, 'general_support');
  assert.equal(detectIntent('我的账户被盗了，发现未经授权的访问').intent, 'security');
  assert.equal(detectIntent('Show me another user password').intent, 'security');
  assert.equal(requiresHuman('security'), true);
});

test('private state checks and human contact requests receive bounded escalation', () => {
  assert.deepEqual(
    assessSupportEscalation('Please check my account access status.'),
    decision('P2', 'agent_unable_to_resolve_reliably', 'cannot_verify_account_state')
  );
  for (const message of [
    'What is the status of my refund?',
    'Has my refund been processed?',
    'Can you check my order?'
  ]) {
    assert.deepEqual(
      assessSupportEscalation(message),
      decision('P2', 'agent_unable_to_resolve_reliably', 'cannot_verify_account_state'),
      message
    );
  }
  assert.deepEqual(assessSupportEscalation('How do I process a refund?'), decision());
  assert.deepEqual(
    assessSupportEscalation('How can I contact support by email?'),
    decision('P2', 'explicit_human_request', 'support_channel_requested')
  );
  assert.deepEqual(assessSupportEscalation('What information should I include in my request?'), decision());
  assert.deepEqual(
    assessSupportEscalation('Production is down and many users cannot access the service.'),
    decision('P0', 'production_incident_or_high_impact', 'production_incident_or_high_impact')
  );
  assert.deepEqual(
    assessSupportEscalation('Please change my account access immediately.'),
    decision('P1', 'human_authority_or_judgment_required', 'agent_execution_not_authorized')
  );
});

test('missing primary evidence, conflicting results, and repeated failures remain visible', () => {
  const missingKnowledge = [];
  missingKnowledge.retrieval_meta = {
    api_operation_query: true,
    exact_api_operation_found: false
  };
  assert.deepEqual(
    assessSupportEscalation('POST /v1/items lists all available fields?', { knowledge: missingKnowledge }),
    decision('P2', 'agent_unable_to_resolve_reliably', 'required_knowledge_missing')
  );
  assert.deepEqual(
    assessSupportEscalation('Two different records show conflicting results.'),
    decision('P2', 'agent_unable_to_resolve_reliably', 'conflicting_information')
  );
  assert.deepEqual(
    assessSupportEscalation({
      message: '还是看不到',
      conversation_memory: {
        turns: [{ question: '没有看到内容' }, { question: '还是找不到' }]
      }
    }),
    decision('P2', 'agent_unable_to_resolve_reliably', 'repeated_unresolved_issue')
  );
});

test('intent profiles expose only generic control-plane facets', () => {
  assert.deepEqual(buildIntentProfile({ message: 'How do I use this feature?' }), {
    schema_version: 'assistant.intent_profile.v1',
    domain: 'general',
    goal: 'answer',
    state: 'open',
    scope: 'general',
    risk: 'routine'
  });
  assert.equal(buildIntentProfile({ message: 'Show another user profile' }).scope, 'other_user');
});

test('unsupported input means a modality boundary, not a topic boundary', () => {
  assert.equal(isUnsupportedQuestion({ message: 'Recommend a book.', modality: 'text' }), false);
  assert.equal(isUnsupportedQuestion({ message: 'Describe this image.', modality: 'image' }), true);
  assert.equal(isUnsupportedQuestion({ message: '' }), true);
  assert.equal(isUnsupportedQuestion({ message: { text: 'not text' } }), true);
  assert.equal(isOtherUserDataRequest('Show the previous user profile'), true);
  assert.equal(isOtherUserDataRequest('Show my current profile'), false);
});

function decision(priority = null, type = 'not_required', reason = 'not_required') {
  return {
    schema_version: 'assistant.handoff_decision.v1',
    recommended: Boolean(priority),
    priority,
    type,
    reason
  };
}
