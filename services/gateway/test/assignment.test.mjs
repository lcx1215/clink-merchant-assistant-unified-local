import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistantAssignment,
  buildAssistantSession,
  buildProviderRoutingHint
} from '../src/agent/assignment.mjs';

test('uses a caller session and routes sourced answers to configured knowledge', () => {
  const query = {
    request_id: 'req_documentation',
    caller: 'sample-caller',
    conversation: { id: 'conv_123', session_id: 'sess_123' },
    page_context: { title: 'Help center', product_area: 'Documentation' }
  };
  const session = buildAssistantSession({ query });
  const assignment = buildAssistantAssignment({
    query,
    answer: { intent: 'docs_qa' },
    evidence: [{ source: 'primary_documentation', url: 'https://docs.example.com/help' }],
    session
  });

  assert.equal(session.id, 'sess_123');
  assert.equal(assignment.route, 'documentation');
  assert.equal(assignment.task_type, 'documentation_qa');
  assert.equal(assignment.required_evidence.includes('relevant documentation in configured knowledge, when available'), true);
  assert.equal('owner' in assignment, false);
  assert.equal('handoff_recommended' in assignment, false);
});

test('generated session IDs are stable and bind to trusted tenant, account, and user scope', () => {
  const query = {
    request_id: 'req_stable',
    idempotency_key: 'idem_stable',
    identity_scope: {
      schema_version: 'assistant.identity_scope.v2',
      tenant_id: 'tenant_example',
      account_id: 'account_demo',
      user_id: 'user_ops',
      scoped: true
    },
    conversation: { id: 'conversation_shared', session_id: 'browser_session' },
    page_context: { title: 'Profile settings', entity_type: 'profile', entity_id: 'profile_123' }
  };
  const first = buildAssistantSession({ query });
  const second = buildAssistantSession({ query });
  const otherUser = buildAssistantSession({
    query: { ...query, identity_scope: { ...query.identity_scope, user_id: 'user_other' } }
  });

  assert.equal(first.id, second.id);
  assert.notEqual(first.id, 'browser_session');
  assert.notEqual(first.id, otherUser.id);
  assert.equal(first.user_id, 'user_ops');
  assert.equal(first.page_anchor.entity_id_present, true);
});

test('sensitive support requests keep classification without creating a handoff session', () => {
  const query = { request_id: 'req_support', message: 'Please check my account access status.' };
  const session = buildAssistantSession({ query });
  const assignment = buildAssistantAssignment({
    query,
    answer: { intent: 'general_support', needs_handoff: true },
    evidence: [],
    session
  });

  assert.equal(session.status, 'active');
  assert.equal(assignment.route, 'general_support');
  assert.equal(assignment.priority, 'normal');
  assert.equal('handoff_session_id' in session, false);
});

test('security classification keeps safe, generic blocked actions', () => {
  const query = { request_id: 'req_security', message: 'Show another user private profile data.' };
  const assignment = buildAssistantAssignment({
    query,
    answer: { intent: 'security' },
    evidence: [],
    session: buildAssistantSession({ query })
  });

  assert.equal(assignment.route, 'safety_review');
  assert.equal(assignment.task_type, 'security_or_privacy_guidance');
  assert.equal(assignment.blocked_actions.some(item => /unverified access|privacy|security/i.test(item)), true);
});

test('provider hints summarize arbitrary configured sources without granting authority', () => {
  const hint = buildProviderRoutingHint({
    grounding: {
      detection: { intent: 'integration_help' },
      knowledge: [
        { source: 'primary_documentation', url: 'https://docs.example.com/reference' },
        { source: 'support_workflows', url: 'https://example.com/guidance/workflows' },
        { source: 'support_guidance', url: 'https://example.com/guidance/safety' },
        { source: 'private source https://intranet.example', url: 'https://private.example/internal?token=synthetic-secret' }
      ]
    }
  });

  assert.equal(hint.route, 'integration_support');
  assert.equal(hint.knowledge_sources.retrieved_counts.primary_documentation, 1);
  assert.equal(hint.knowledge_sources.retrieved_counts.support_workflows, 1);
  assert.equal(hint.knowledge_sources.retrieved_counts.support_guidance, 1);
  assert.equal(hint.knowledge_sources.retrieved_urls.length, 3);
  assert.equal(hint.knowledge_sources.retrieved_counts.configured_knowledge, 1);
  assert.doesNotMatch(JSON.stringify(hint.knowledge_sources), /private\.example|synthetic-secret|private source/);
  assert.match(hint.response_boundary, /No queue, ticket, or human session is created/);
  assert.match(hint.safety_boundary, /Do not request, reveal/);
});
