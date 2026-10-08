import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import { normalizeAssistantQuery } from '../src/agent/assistantFlow.mjs';
import { buildContextCardsEnvelope } from '../src/agent/contextCards.mjs';
import {
  buildContextAudit,
  sanitizeBusinessContextForModel,
  sanitizeContextText,
  sanitizeKnowledgeText,
  sanitizePageContextText
} from '../src/agent/contextAudit.mjs';
import { loadConfig } from '../src/config.mjs';
import { buildProviderInput } from '../src/runtime/modelProviders/common.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const config = loadConfig({
  WORKSPACE_ROOT: workspaceRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_ENGINE: 'local',
  ASSISTANT_KNOWLEDGE_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_MODE: 'retrieval',
  KNOWLEDGE_PATH: path.join(packageRoot, 'knowledge/support-knowledge.example.json')
});

test('runtime text sanitization removes complete Basic and Proxy-Authorization values', () => {
  const marker = 'dXNlcjpwYXNzLXNlbnNpdGl2ZQ==';
  const text = [
    `Authorization: Basic ${marker}`,
    `PROXY-AUTHORIZATION: Basic ${marker}`
  ].join('\n');

  for (const sanitized of [
    sanitizeContextText(text, 1_000),
    sanitizePageContextText(text, 1_000)
  ]) {
    assert.match(sanitized, /Authorization: \[redacted\]/i);
    assert.match(sanitized, /Proxy-Authorization: \[redacted\]/i);
    assert.doesNotMatch(sanitized, new RegExp(marker));
  }
});

test('runtime text sanitization removes complete authorization values for every scheme', () => {
  const text = [
    'Authorization: AWS4-HMAC-SHA256 Credential=aws-access-secret, SignedHeaders=host, Signature=aws-signature-secret',
    'Proxy-Authorization: Digest username="user", realm="support", nonce="digest-nonce-secret", response="digest-response-secret"',
    'Authorization: Negotiate gssapi-token-secret trailing-token-secret',
    'Authorization: ApiKey custom-api-key-secret trailing-secret',
    '{"authorization":"AWS4-HMAC-SHA256 Credential=quoted-secret, Signature=quoted-signature","other":"safe"}'
  ].join('\n');

  for (const sanitized of [
    sanitizeContextText(text, 2_000),
    sanitizePageContextText(text, 2_000),
    sanitizeKnowledgeText(text, 2_000)
  ]) {
    for (const secret of [
      'aws-access-secret', 'aws-signature-secret', 'digest-nonce-secret',
      'digest-response-secret', 'gssapi-token-secret', 'trailing-token-secret',
      'custom-api-key-secret', 'trailing-secret', 'quoted-secret', 'quoted-signature'
    ]) {
      assert.doesNotMatch(sanitized, new RegExp(secret, 'u'));
    }
    assert.match(sanitized, /"other":"safe"/u);
  }
});

test('runtime and knowledge sanitizers redact GitHub tokens and AWS access key IDs', () => {
  const secrets = [
    ['ghp', '0123456789abcdefghijklmnopqrstuv'].join('_'),
    ['github', 'pat', '1234567890abcdefghijklmnopqrstuvwxyz'].join('_'),
    ['AKIA', 'IOSFODNN7EXAMPLE'].join(''),
    ['ASIA', 'IOSFODNN7EXAMPLE'].join('')
  ];
  const text = `GitHub ${secrets[0]} and ${secrets[1]} AWS ${secrets[2]} ${secrets[3]}`;

  for (const sanitized of [
    sanitizeContextText(text, 1_000),
    sanitizePageContextText(text, 1_000),
    sanitizeKnowledgeText(text, 1_000)
  ]) {
    for (const secret of secrets) assert.equal(sanitized.includes(secret), false);
    assert.match(sanitized, /\[redacted/u);
  }
});

test('business context exposes only a safe adapter identifier as source metadata', () => {
  const safe = sanitizeBusinessContextForModel({
    source: 'runtime:model:test',
    records: []
  });
  assert.equal(safe.source, 'runtime:model:test');

  for (const source of [
    'https://' + 'user:' + 'synthetic-password' + '@internal.example.test/api',
    'runtime:password:synthetic-password-value',
    'storage:db-password',
    'billing:api_secret',
    'runtime:api_key:synthetic-api-key-value',
    'Authorization: Bearer synthetic-access-token',
    ['github', 'pat', 'a'.repeat(28)].join('_')
  ]) {
    const sanitized = sanitizeBusinessContextForModel({ source, records: [] });
    assert.equal(sanitized.source, 'unknown');
    assert.doesNotMatch(JSON.stringify(sanitized), /synthetic-password|synthetic-access-token|github_pat_/u);
  }
});

test('knowledge sanitization redacts Anthropic and provider URL credentials', () => {
  const anthropicKey = ['sk', 'ant', 'api03', 'syntheticAnthropicSecretValue123'].join('-');
  const stripeRestrictedKey = ['rk', 'live', 'syntheticRestrictedSecret123456'].join('_');
  const password = 'syntheticUrlPassword123';
  const credentialUrl = 'https://' + 'service:' + password + '@models.example.test/v1';
  const sanitized = sanitizeKnowledgeText(
    ['Use', anthropicKey, 'or', stripeRestrictedKey, 'endpoint', credentialUrl].join(' '),
    2_000
  );

  assert.doesNotMatch(sanitized, new RegExp([anthropicKey, stripeRestrictedKey, password].join('|'), 'u'));
  assert.match(sanitized, /sk-ant-\[redacted\]/u);
  assert.match(sanitized, /\[redacted credential URL\]/u);
});

test('runtime text sanitization redacts credentials inside JSON-like strings', () => {
  const secrets = [
    'json-password-secret-74219',
    'json-api-key-secret-74219',
    'json-cookie-secret-74219',
    'dXNlcjpwYXNz'
  ];
  const text = JSON.stringify({
    password: secrets[0],
    api_key: secrets[1],
    cookie: secrets[2],
    authorization: `Basic ${secrets[3]}`
  });
  const sanitized = sanitizeContextText(text, 1_000);

  assert.match(sanitized, /"password":"\[redacted\]"/u);
  assert.match(sanitized, /"api_key":"\[redacted\]"/u);
  assert.match(sanitized, /"cookie":"\[redacted\]"/u);
  assert.match(sanitized, /"authorization":"\[redacted\]"/u);
  assert.doesNotMatch(sanitized, new RegExp(secrets.join('|'), 'u'));
});

test('runtime text sanitization redacts contiguous North American phone numbers without partial matches', () => {
  for (const text of [
    'Call 4155552671 for support.',
    'Call 14155552671 for support.',
    'Call +1 (415) 555-2671 for support.'
  ]) {
    for (const sanitize of [sanitizePageContextText, sanitizeKnowledgeText]) {
      const sanitized = sanitize(text, 1_000);
      assert.match(sanitized, /\[redacted phone\]/u);
      assert.doesNotMatch(sanitized, /4155552671|14155552671|415\) 555-2671/u);
    }
  }
  assert.doesNotMatch(
    sanitizePageContextText('Reference 123415555267123 is not a phone number.', 1_000),
    /\[redacted phone\]/u
  );
});

test('runtime text sanitization redacts international phone numbers without partial matches', () => {
  for (const text of [
    'Call +44 7700 900123 for support.',
    'Call 0044 (0)20 7946 0958 for support.'
  ]) {
    for (const sanitize of [sanitizePageContextText, sanitizeKnowledgeText]) {
      const sanitized = sanitize(text, 1_000);
      assert.match(sanitized, /\[redacted phone\]/u);
      assert.doesNotMatch(sanitized, /7700 900123|20 7946 0958/u);
    }
  }

  assert.equal(
    sanitizePageContextText('Reference +12345 is not a phone number.', 1_000),
    'Reference +12345 is not a phone number.'
  );
});

test('assistant response includes context audit without echoing full visible text', async () => {
  const orchestrator = createOrchestrator(config);
  const answer = await orchestrator.askAssistant({
    page_context: {
      title: 'Support Center',
      product_area: 'Customer Support',
      visible_section: 'help-panel',
      scroll_percent: 42,
      visible_text: 'This page provides configured support guidance, help options, and clear next steps.',
      safe_metadata: {
        workspace: 'demo',
        environment: 'local',
        view: 'help'
      }
    },
    conversation: {
      last_intent: 'general_support',
      unresolved_issue: 'Where can I find support guidance?'
    },
    message: 'What can this assistant answer?'
  });

  assert.equal(answer.context_audit.schema_version, 'assistant.context_audit.v1');
  assert.equal(answer.context_audit.source, 'assistant_query');
  assert.equal(answer.context_audit.quality.label, 'rich');
  assert.equal(answer.context_audit.quality.missing_fields.length, 0);
  assert.equal(answer.context_audit.provenance.assignment.route, 'general_support');
  assert.equal(answer.context_audit.provenance.knowledge.length > 0, true);
  assert.equal(answer.context_audit.used_context.find((item) => item.field === 'page_context.visible_text').char_count > 20, true);
  assert.equal(JSON.stringify(answer.context_audit).includes('configured support guidance, help options'), false);
  assert.equal(answer.context_audit.redaction.visible_text_echoed, false);
});

test('context cards use a generic page explanation with ranking provenance', () => {
  const result = buildContextCardsEnvelope({
    page_context: {
      title: 'Support request details',
      product_area: 'Customer Support',
      visible_section: 'request-details',
      visible_text: 'The page shows the current request summary, its status, and available next steps.',
      safe_metadata: {
        environment: 'demo'
      }
    },
    conversation: {
      last_intent: 'general_support'
    }
  });

  assert.equal(result.schema_version, 'assistant.context_cards.v1');
  assert.equal(result.cards[0].id, 'explain-current-page');
  assert.equal(result.cards[0].intent, 'general_support');
  assert.equal(result.context_audit.schema_version, 'assistant.context_audit.v1');
  assert.equal(result.context_audit.source, 'context_cards');
  assert.equal(result.context_audit.provenance.context_cards[0].id, 'explain-current-page');
  assert.equal(result.context_audit.provenance.context_cards[0].rank, 1);
  assert.equal(result.context_audit.quality.label, 'rich');
});

test('business topic hints do not turn generic context cards into product-specific actions', () => {
  const result = buildContextCardsEnvelope({
    page_context: {
      title: 'Home',
      product_area: 'Overview',
      visible_section: 'main-content',
      visible_text: 'This page contains a summary and links to configured support resources.',
      safe_metadata: {
        environment: 'demo',
        context_profile: 'overview.custom-domain',
        topic_hint: 'domain-specific-topic'
      }
    }
  });

  assert.equal(result.cards[0].id, 'explain-current-page');
  assert.equal(result.cards[0].intent, 'general_support');
  assert.deepEqual(result.context_audit.provenance.context_cards[0].reasons, ['current_page_context']);
});

test('empty context offers a generic support question and follows the request language', () => {
  const result = buildContextCardsEnvelope({
    message: 'How can you help me?',
    metadata: { locale: 'en-US' }
  });

  assert.equal(result.cards[0].id, 'ask-a-question');
  assert.equal(result.cards[0].intent, 'general_support');
  assert.match(result.cards[0].question, /configured support information/);
  assert.deepEqual(result.cards[0].reasons, ['general_support_entry']);
});

test('assistant query normalization redacts sensitive safe metadata before provider use', () => {
  const piiMarker = 'Synthetic Customer Name 70931';
  const query = normalizeAssistantQuery({
    page_context: {
      title: 'Developers / API Keys',
      product_area: 'Developers',
      visible_text: 'API key settings visible to the current account',
      safe_metadata: {
        environment: 'sandbox',
        apiKey: 'server_secret_hidden',
        token: 'Bearer abc.def',
        role: 'Developer',
        customer_name: piiMarker,
        name: 'Synthetic Generic Name 70938',
        mailing_address: '1 Synthetic Main Street',
        customer_id: 'customer_70931',
        status: 'open'
      }
    },
    message: 'API key 怎么配置？'
  });

  assert.equal(query.page_context.safe_metadata.environment, 'sandbox');
  assert.equal(query.page_context.safe_metadata.role, 'Developer');
  assert.equal(query.page_context.safe_metadata.apiKey, '[redacted]');
  assert.equal(query.page_context.safe_metadata.token, '[redacted]');
  assert.equal(query.page_context.safe_metadata.customer_name, '[redacted]');
  assert.equal(query.page_context.safe_metadata.name, '[redacted]');
  assert.equal(query.page_context.safe_metadata.mailing_address, '[redacted]');
  assert.equal(query.page_context.safe_metadata.customer_id, '[redacted]');
  assert.equal(query.page_context.safe_metadata.status, 'open');
  assert.doesNotMatch(JSON.stringify(query), /server_secret_hidden|Bearer abc|Synthetic Customer Name 70931|Synthetic Generic Name 70938|Synthetic Main Street|customer_70931/);
});

test('assistant query normalization redacts session metadata and URL query values', () => {
  const sessionMarker = 'synthetic-session-marker-90210';
  const encodedSessionMarker = 'synthetic-encoded-session-marker-90211';
  const query = normalizeAssistantQuery({
    page_context: {
      url: `https://account.example.com/support?session_id=${sessionMarker}&%73ession_token=${encodedSessionMarker}&keep=visible`,
      safe_metadata: {
        environment: 'sandbox',
        session: sessionMarker,
        session_id: sessionMarker,
        session_token: sessionMarker,
        sid: sessionMarker
      }
    },
    message: 'Where can I find support?'
  });
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query,
    grounding: {
      detection: { intent: 'assistant_help', confidence: 0.9 },
      knowledge: [],
      billing: {},
      handoff: false
    }
  }));
  const serialized = JSON.stringify({ query, providerInput });

  assert.doesNotMatch(serialized, new RegExp(`${sessionMarker}|${encodedSessionMarker}`, 'u'));
  assert.match(query.page_context.url, /session_id=\[redacted\]&%73ession_token=\[redacted\]&keep=visible/u);
  assert.equal(query.page_context.safe_metadata.environment, 'sandbox');
  for (const key of ['session', 'session_id', 'session_token', 'sid']) {
    assert.equal(query.page_context.safe_metadata[key], '[redacted]');
  }
});

test('assistant query normalization uses shared OAuth credential URL-key redaction', () => {
  const markers = [
    'synthetic-client-secret-70932',
    'synthetic-refresh-token-70933',
    'synthetic-id-token-70934',
    'synthetic-oauth-token-70935',
    'synthetic-api-key-70936'
  ];
  const query = normalizeAssistantQuery({
    page_context: {
      url: `https://docs.example.com/help?client_secret=${markers[0]}&refresh_token=${markers[1]}&id_token=${markers[2]}&oauth_token=${markers[3]}&X-API-Key=${markers[4]}#client_secret=${markers[0]}`
    },
    message: 'Where can I find the public help page?'
  });

  assert.match(query.page_context.url, /client_secret=\[redacted\].*refresh_token=\[redacted\].*id_token=\[redacted\].*oauth_token=\[redacted\].*X-API-Key=\[redacted\]/u);
  assert.doesNotMatch(JSON.stringify(query), new RegExp(markers.join('|'), 'u'));
});

test('knowledge text redacts OAuth and provider credential values in embedded URLs', () => {
  const markers = [
    'synthetic-knowledge-client-secret-70939',
    'synthetic-knowledge-refresh-token-70940',
    'synthetic-knowledge-provider-key-70941'
  ];
  const sanitized = sanitizeKnowledgeText(
    `Use https://docs.example.com/help?client_secret=${markers[0]}&refresh_token=${markers[1]}&X-API-Key=${markers[2]}.`,
    2_000
  );

  assert.match(sanitized, /client_secret=\[redacted\].*refresh_token=\[redacted\].*X-API-Key=\[redacted\]/u);
  assert.doesNotMatch(sanitized, new RegExp(markers.join('|'), 'u'));
});

test('knowledge redaction removes Basic, cookie, and slash-or-plus credential values', () => {
  const basic = 'dXNlcjpwYXNz';
  const bearer = 'bearer_secret+slash/value==';
  const apiKey = 'api+key/with+symbols==';
  const session = 'session+/token==';
  const sessionId = 'id+/value==';
  const sessionToken = 'token+/value==';
  const sid = 'sid+/value==';
  const sanitized = sanitizeKnowledgeText([
    `Authorization: Basic ${basic}`,
    `Authorization: Bearer ${bearer}`,
    `Proxy-Authorization: Basic ${basic}`,
    `Cookie: session=${session}; theme=dark`,
    `session_id=${sessionId} session_token=${sessionToken} sid=${sid}`,
    `api_key=${apiKey}`,
    'api_key=${API_KEY} is configured by the host.'
  ].join('\n'), 2_000);

  assert.match(sanitized, /Authorization: \[redacted\]/iu);
  assert.match(sanitized, /Cookie: \[redacted\]/iu);
  assert.match(sanitized, /api_key=\[redacted\]/iu);
  assert.match(sanitized, /api_key=\$\{API_KEY\}/u);
  assert.doesNotMatch(
    sanitized,
    new RegExp(`${basic}|${bearer}|${apiKey}|${session}|${sessionId}|${sessionToken}|${sid}`, 'u')
  );
});

test('knowledge redaction covers quoted structured credential keys and values', () => {
  const values = [
    'sid=structured+/secret==',
    'structured-session-token+/secret==',
    'Basic dXNlcitwYXNzLw==',
    'structured-api+/key=='
  ];
  const source = JSON.stringify({
    cookie: values[0],
    session_token: values[1],
    authorization: `Basic ${values[2]}`,
    api_key: values[3]
  });
  const sanitized = sanitizeKnowledgeText(source, 2_000);

  assert.doesNotMatch(sanitized, new RegExp(values.join('|'), 'u'));
  assert.match(sanitized, /"cookie":"\[redacted\]"/u);
  assert.match(sanitized, /"session_token":"\[redacted\]"/u);
  assert.match(sanitized, /"authorization":"\[redacted\]"/u);
});

test('knowledge text redacts explicitly labeled customer record fields', () => {
  const markers = ['Synthetic Customer Name 70944', 'customer70944@example.com', 'order_70944'];
  const sanitized = sanitizeKnowledgeText(
    `{"customer_name":"${markers[0]}","customer_email":"${markers[1]}","order_id":"${markers[2]}"}`,
    2_000
  );

  assert.match(sanitized, /customer_name.*\[redacted customer data\]/u);
  assert.match(sanitized, /customer_email.*\[redacted customer data\]/u);
  assert.match(sanitized, /order_id.*\[redacted identifier\]/u);
  assert.doesNotMatch(sanitized, new RegExp(markers.join('|'), 'u'));
});

test('page context redacts labeled SSN and date-of-birth values in free text', () => {
  const values = ['123-45-6789', '1984-02-03', '02031984', '123-45-6789', '1984年2月3日'];
  const sanitized = sanitizePageContextText(
    `SSN: ${values[0]}; DOB: ${values[1]}; 出生日期：${values[2]}; Social_Security_Number: ${values[3]}; date_of_birth: ${values[4]}`,
    2_000
  );

  assert.doesNotMatch(sanitized, new RegExp(values.join('|'), 'u'));
  assert.match(sanitized, /SSN: \[redacted identifier\]/u);
  assert.match(sanitized, /DOB: \[redacted date\]/u);
  assert.match(sanitized, /出生日期：\[redacted date\]/u);
  assert.match(sanitized, /Social_Security_Number: \[redacted identifier\]/u);
  assert.match(sanitized, /date_of_birth: \[redacted date\]/u);
});

test('assistant query normalization redacts free-text password and token disclosures', () => {
  const query = normalizeAssistantQuery({
    message: 'My password is "Synthetic-Only-Secret-9081", access token: demo-token-value, session token: synthetic-session-token-9082, token=synthetic-bare-token-9083, session_id: synthetic-session-id-9084.',
    page_context: {
      visible_text: '我的密码是中文测试口令-9081。请勿分享。'
    }
  });
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query,
    grounding: {
      detection: { intent: 'assistant_help', confidence: 0.9 },
      knowledge: [],
      billing: {},
      handoff: false
    }
  }));
  const serialized = JSON.stringify({ query, providerInput });

  assert.doesNotMatch(serialized, /Synthetic-Only-Secret-9081|demo-token-value|synthetic-session-token-9082|synthetic-bare-token-9083|synthetic-session-id-9084|中文测试口令-9081/u);
  assert.doesNotMatch(providerInput.user_question, /Synthetic-Only-Secret-9081|demo-token-value|synthetic-session-token-9082|synthetic-bare-token-9083|synthetic-session-id-9084/u);
  assert.match(query.message, /password is \[redacted\]/iu);
  assert.match(query.page_context.visible_text, /我的密码是\[redacted\]/u);
  assert.equal(
    normalizeAssistantQuery({ message: 'How do I reset my password?' }).message,
    'How do I reset my password?'
  );
});

test('assistant query normalization redacts sk-proj credentials and omits conversation identifiers from provider input', () => {
  const projectKeyMarker = 'sk-proj-' + 'SYNTHETICONLY123456789';
  const sessionIdMarker = 'synthetic-session-id-provider-90212';
  const conversationIdMarker = 'synthetic-conversation-id-provider-90213';
  const query = normalizeAssistantQuery({
    message: `Please help configure the SDK; project key: ${projectKeyMarker}`,
    conversation: {
      session_id: sessionIdMarker,
      conversation_id: conversationIdMarker,
      last_intent: 'general_support'
    }
  });
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query: {
      ...query,
      conversation_memory: {
        status: 'loaded',
        conversation_id: conversationIdMarker,
        text: 'Previous support question.'
      }
    },
    grounding: {
      detection: { intent: 'assistant_help', confidence: 0.9 },
      knowledge: [],
      billing: {},
      handoff: false
    }
  }));
  const serialized = JSON.stringify(providerInput);

  assert.doesNotMatch(serialized, /SYNTHETICONLY123456789|synthetic-session-id-provider-90212|synthetic-conversation-id-provider-90213/u);
  assert.equal(query.conversation.session_id, sessionIdMarker);
  assert.equal(query.conversation.conversation_id, conversationIdMarker);
  assert.equal(providerInput.conversation_context.session_id, undefined);
  assert.equal(providerInput.conversation_context.conversation_id, undefined);
  assert.equal(providerInput.persisted_conversation.conversation_id, undefined);
});

test('assistant query normalization redacts sensitive visible context before provider use', () => {
  const stripeUrlKey = ['sk', 'test', 'url_secret'].join('_');
  const stripeTitleKey = ['sk', 'live', 'title_secret'].join('_');
  const stripeVisibleKey = ['sk', 'live', 'visible_secret'].join('_');
  const query = normalizeAssistantQuery({
    page_context: {
      url: 'https://account.example.com/settings?token=' + stripeUrlKey,
      title: 'Developers / Secret key ' + stripeTitleKey,
      product_area: 'Developers',
      visible_text: [
        'Webhook failed with Bearer abc.def',
        'Authorization: Bearer abc+DEF/ghi==',
        'api_key=' + stripeVisibleKey
      ].join('\n'),
      safe_metadata: {
        environment: 'sandbox'
      }
    },
    conversation: {
      unresolved_issue: 'Previous note had server_secret_hidden'
    },
    message: 'Webhook 验签失败怎么办？'
  });
  const audit = buildContextAudit({ query });
  const serialized = JSON.stringify({ query, audit });

  assert.match(query.page_context.url, /token=\[redacted\]/);
  assert.match(query.page_context.title, /sk_live_\[redacted\]/);
  assert.match(query.page_context.visible_text, /Bearer \[redacted\]/);
  assert.match(query.page_context.visible_text, /api_key=\[redacted\]/);
  assert.equal(audit.redaction.visible_text_redacted, true);
  assert.doesNotMatch(serialized, new RegExp([
    stripeUrlKey,
    stripeTitleKey,
    stripeVisibleKey,
    'abc\\.def',
    'abc\\+DEF/ghi==',
    'server_secret_hidden'
  ].join('|'), 'u'));
});

test('assistant query normalization redacts cookie values before provider and history handling', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      title: 'Checkout',
      product_area: 'Payments',
      visible_text: 'Cookie: session_cookie_value_123456; auth=secretcookievalue123456\nSet-Cookie: refresh=refresh_cookie_value_123456',
      safe_metadata: { environment: 'sandbox' }
    },
    message: 'Request failed; copied Cookie: session=message_cookie_value_123456; auth=second_cookie_secret_123456; key=-----BEGIN EC PRIVATE ' + 'KEY-----private_key_material_987654-----END EC PRIVATE ' + 'KEY-----'
  });
  const serialized = JSON.stringify(query);

  assert.doesNotMatch(serialized, /session_cookie_value_123456|secretcookievalue123456|refresh_cookie_value_123456|message_cookie_value_123456|second_cookie_secret_123456|private_key_material_987654/);
  assert.match(serialized, /Cookie: \[redacted\]/);
  assert.match(serialized, /Set-Cookie: \[redacted\]/);

  const cookieOnlyQuery = normalizeAssistantQuery({
    page_context: { visible_text: 'Set-Cookie: refresh=independent_cookie_secret_123456' },
    message: 'Check this response.'
  });
  assert.match(cookieOnlyQuery.page_context.visible_text, /Set-Cookie: \[redacted\]/);
  assert.doesNotMatch(JSON.stringify(cookieOnlyQuery), /independent_cookie_secret_123456/);
});

test('assistant query normalization redacts PEM private keys without a cookie header', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      visible_text: '-----BEGIN EC PRIVATE ' + 'KEY-----standalone_private_key_material-----END EC PRIVATE ' + 'KEY-----'
    },
    message: 'Please inspect this connection error.'
  });

  assert.match(query.page_context.visible_text, /\[redacted private key\]/);
  assert.doesNotMatch(JSON.stringify(query), /standalone_private_key_material/);
});

test('customer PII is redacted before page context reaches the model provider', () => {
  const query = normalizeAssistantQuery({
    page_context: {
      title: 'Customer detail',
      product_area: 'Customers',
      entity_type: 'customer',
      entity_id: 'cus_live_89421',
      visible_section: 'Customer profile',
      visible_text: [
        'Customer name: Alice Chen',
        'Email: alice.chen@example.com',
        'Phone: +86 138 0013 8000',
        'Order ID: order_20260710_8842',
        'Transaction ID txn_99118822',
        'Bare customer cus_live_abcdef',
        'Bare order order_88440011',
        'Reference 6ba7b810-9dad-11d1-80b4-00c04fd430c8',
        'Reference 202607101234567890',
        'Balance: 1,299.00',
        '人民币 88.50',
        'Plan name: Growth',
        'Product name: Checkout'
      ].join(' | ')
    },
    message: 'What should I check next?'
  });
  const providerInput = JSON.parse(buildProviderInput({
    config,
    query,
    grounding: {
      detection: { intent: 'assistant_help', confidence: 0.9 },
      knowledge: [],
      billing: {},
      handoff: false
    }
  }));
  const serialized = JSON.stringify(providerInput);

  assert.doesNotMatch(
    serialized,
    /Alice Chen|alice\.chen@example\.com|138 0013 8000|order_20260710_8842|txn_99118822|cus_live_abcdef|order_88440011|6ba7b810-9dad-11d1-80b4-00c04fd430c8|202607101234567890|1,299\.00|88\.50|cus_live_89421/
  );
  assert.match(serialized, /\[redacted (?:name|email|phone|identifier|amount)\]/);
  assert.match(serialized, /Plan name: Growth/);
  assert.match(serialized, /Product name: Checkout/);
  assert.equal(providerInput.page_context.entity_id, '[redacted identifier]');
});

test('grouped payment-card numbers are redacted before model provider input', () => {
  const markers = ['4111 1111 1111 1111', '4111-1111-1111-1111'];
  const query = normalizeAssistantQuery({
    page_context: {
      visible_text: `Payment details: ${markers.join(' and ')}`
    },
    message: 'How do I update payment details?'
  });
  const providerInput = buildProviderInput({
    config,
    query,
    grounding: {
      detection: { intent: 'general_support', confidence: 0.9 },
      knowledge: [],
      billing: {},
      handoff: false
    }
  });

  assert.doesNotMatch(JSON.stringify({ query, providerInput }), new RegExp(markers.join('|'), 'u'));
  assert.match(query.page_context.visible_text, /\[redacted payment card\]/u);
});

test('thin context audit reports missing fields for QA fixtures', () => {
  const audit = buildContextAudit({
    query: {
      page_context: {
        title: '',
        product_area: '',
        visible_text: 'short'
      },
      conversation: {}
    }
  });

  assert.equal(audit.quality.label, 'missing');
  assert.equal(audit.quality.missing_fields.includes('page_context.title'), true);
  assert.equal(audit.quality.missing_fields.includes('page_context.product_area'), true);
  assert.equal(audit.quality.missing_fields.includes('page_context.visible_section'), true);
  assert.equal(audit.quality.missing_fields.includes('page_context.visible_text'), true);
});
