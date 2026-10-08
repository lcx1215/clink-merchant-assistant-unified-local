import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertAssistantRequestEnvelope,
  buildOpenActions,
  normalizeAssistantQuery,
  stripBrowserIdentityFields
} from '../src/agent/assistantFlow.mjs';

test('assistant request validation rejects malformed aliases and oversized fields', () => {
  for (const [input, code] of [
    [null, 'request_body_must_be_object'],
    [{ request_human: 'yes', message: 'help' }, 'request_human_must_be_boolean'],
    [{ requestHuman: 1, message: 'help' }, 'request_human_must_be_boolean'],
    [{ request_id: 42, message: 'help' }, 'request_id_must_be_string'],
    [{ request_id: 'x'.repeat(121), message: 'help' }, 'request_id_too_long'],
    [{ pageContext: [], message: 'help' }, 'page_context_must_be_object'],
    [{ conversation: 'invalid', message: 'help' }, 'conversation_must_be_object'],
    [{ conversation: { conversation_id: 'not/a/route-id' }, message: 'help' }, 'conversation_id_invalid'],
    [{ conversation: { id: 42 }, message: 'help' }, 'conversation_id_must_be_string'],
    [{ metadata: null, message: 'help' }, 'metadata_must_be_object'],
    [{ user: [], message: 'help' }, 'user_must_be_object'],
    [{ message: '   ' }, 'message_required']
  ]) {
    assert.throws(
      () => assertAssistantRequestEnvelope(input),
      error => error.code === code && error.statusCode === 400
    );
  }

  assert.equal(
    assertAssistantRequestEnvelope({ requestHuman: false }, { requireMessage: false }).requestHuman,
    false
  );
});

test('assistant query uses the first non-empty question alias and bounds nested input depth', () => {
  assert.equal(normalizeAssistantQuery({
    message: '   ',
    question: '  How do I update my profile?  '
  }).message, 'How do I update my profile?');
  assert.equal(normalizeAssistantQuery({
    message: '   ',
    quick_question: '  Can I change my email?  '
  }).message, 'Can I change my email?');
  assert.doesNotMatch(
    normalizeAssistantQuery({ request_id: 'alice.customer@example.com', message: 'Help' }).request_id,
    /alice\.customer@example\.com/u
  );

  let deeplyNested = { value: 'bounded' };
  for (let index = 0; index < 70; index += 1) {
    deeplyNested = { child: deeplyNested };
  }
  assert.throws(
    () => stripBrowserIdentityFields(deeplyNested),
    error => error.code === 'request_body_too_deep' && error.statusCode === 400
  );

  assert.throws(
    () => stripBrowserIdentityFields(Array(50_001).fill(null)),
    error => error.code === 'request_body_too_complex' && error.statusCode === 400
  );
});

test('assistant query honors the explicit response language after message instructions', () => {
  assert.equal(normalizeAssistantQuery({
    message: 'Where is the setting?',
    response_language: 'en-US'
  }).response_language, 'en-US');
  assert.equal(normalizeAssistantQuery({
    message: '请用中文回答',
    response_language: 'en-US'
  }).response_language, 'zh-CN');
  assert.throws(
    () => assertAssistantRequestEnvelope({ message: 'Where is the setting?', response_language: 4 }),
    error => error.code === 'response_language_must_be_string'
  );
});

test('assistant query redacts contact details in user and conversation text', () => {
  const query = normalizeAssistantQuery({
    message: 'Call 4155552671 about this issue.',
    quick_question: 'Use 14155552671 if you need to reach me.',
    conversation: {
      unresolved_issue: 'The callback number is 4155552671.',
      last_answer_summary: 'Customer shared 14155552671.'
    }
  });

  for (const value of [
    query.message,
    query.quick_question,
    query.conversation.unresolved_issue,
    query.conversation.last_answer_summary
  ]) {
    assert.match(value, /\[redacted phone\]/u);
    assert.doesNotMatch(value, /4155552671|14155552671/u);
  }
});

test('browser identity stripping recurses through arrays without deleting business fields', () => {
  assert.deepEqual(stripBrowserIdentityFields({
    tenant: { display_name: 'Business tenant' },
    rows: [
      {
        tenant_id: 'spoofed',
        account: { name: 'Business account' },
        nested: {
          Authorization: 'Bearer secret',
          userId: 'spoofed-user',
          label: 'keep'
        }
      },
      'plain'
    ]
  }), {
    tenant: { display_name: 'Business tenant' },
    rows: [
      {
        account: { name: 'Business account' },
        nested: {
          label: 'keep'
        }
      },
      'plain'
    ]
  });
});

test('query normalization clamps scroll values and action building uses safe fallbacks', () => {
  const normalized = normalizeAssistantQuery({
    question: '  help  ',
    pageContext: {
      name: 'Page',
      scrollPercent: 150
    },
    conversation: {
      sessionId: 'session-1',
      lastIntent: 'docs_qa'
    }
  });

  assert.equal(normalized.message, 'help');
  assert.equal(normalized.page_context.scroll_percent, 100);
  assert.equal(normalized.conversation.session_id, 'session-1');
  assert.equal(normalized.conversation.last_intent, 'docs_qa');
  assert.equal(normalizeAssistantQuery({
    message: 'help',
    page_context: { scroll_percent: 'not-a-number' }
  }).page_context.scroll_percent, null);

  assert.deepEqual(buildOpenActions({
    citations: [{ id: 'no-url' }],
    pageContext: { url: '/current' }
  }), [{
    type: 'open_url',
    label: 'Open current page',
    url: '/current'
  }]);
  const credentialedUrl = new URL('https://example.com/path');
  credentialedUrl.username = 'fixture-user';
  credentialedUrl.password = 'fixture-password';
  for (const url of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '//attacker.example/path',
    credentialedUrl.toString()
  ]) {
    assert.deepEqual(buildOpenActions({
      citations: [],
      pageContext: { url }
    }), []);
  }
  assert.deepEqual(buildOpenActions({
    citations: [],
    pageContext: {}
  }), []);

  assert.deepEqual(buildOpenActions({
    citations: [
      { id: 'relative', title: 'Relative', url: '/docs/internal', citation_allowed: true },
      { id: 'github', title: 'Playbook', url: 'https://github.com/sample-service/support-workflows' },
      { id: 'dashboard', title: 'Dashboard', url: 'https://dashboard.example.com/docs/internal' },
      { id: 'untrusted', title: 'Untrusted', url: 'https://docs.example.com/internal' },
      { id: 'official', title: 'Webhook guide', url: 'https://docs.example.com/developers/webhooks', citation_allowed: true }
    ],
    pageContext: {}
  }), [{
    type: 'open_url',
    label: 'Webhook guide',
    url: 'https://docs.example.com/developers/webhooks'
  }]);
});
