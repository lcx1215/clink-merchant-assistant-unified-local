import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {
  createGatewayServer as createGatewayServerRuntime,
  startGatewayServer
} from '../src/server.mjs';
import { loadConfig } from '../src/config.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const apiPrefix = '';

test('standard health probes are public and readiness checks runtime state', async () => {
  const runtime = createRuntimeStub();
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: { askAssistant: async () => ({ ok: true }) }
  });

  await withListeningServer(server, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/healthz`);
    const livez = await fetch(`${baseUrl}/livez`);
    const readyz = await fetch(`${baseUrl}/readyz`);
    const actuator = await fetch(`${baseUrl}/actuator/health/readiness`);

    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), {
      ok: true,
      service: 'customer-support-agent-gateway',
      engine: 'local',
      api_version: 'v1'
    });
    assert.equal(livez.status, 200);
    assert.deepEqual(await livez.json(), {
      status: 'UP',
      service: 'customer-support-agent-gateway'
    });
    assert.equal(readyz.status, 200);
    assert.equal(actuator.status, 200);
  });
});

test('gateway launcher can bind a non-demo verifier to loopback explicitly', async () => {
  const server = startGatewayServer({
    config: testConfig({ PORT: '0' }),
    listenHost: '127.0.0.1',
    logger: { log() {}, warn() {} },
    runtime: createRuntimeStub(),
    configureRunStore: false,
    nacosRegistrar: {
      async start() {},
      async stop() {},
      assertReady() {}
    }
  });

  try {
    await waitFor(() => server.listening);
    assert.equal(server.address().address, '127.0.0.1');
    assert.equal(server.address().port > 0, true);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await server.nacosRegistrationStop;
  }
});

test('gateway reports request and SSE endpoint lifecycles through one event loop monitor', async () => {
  const activities = [];
  let monitorCloseCalls = 0;
  const eventLoopMonitor = {
    trackRequest({ sse = false } = {}) {
      const activity = {
        sse,
        closeCalls: 0
      };
      activities.push(activity);
      return {
        close() {
          activity.closeCalls += 1;
        }
      };
    },
    recordBackpressure() {},
    recordCancellation() {},
    close() {
      monitorCloseCalls += 1;
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    eventLoopMonitor,
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: { askAssistant: async () => ({ ok: true }) }
  });

  await withListeningServer(server, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/healthz`);
    const invalidStream = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
      postJsonOptions({ request_id: 'req-invalid-stream' })
    );

    assert.equal(health.status, 200);
    assert.equal(invalidStream.status, 400);
    assert.deepEqual(activities, [
      { sse: false, closeCalls: 1 },
      { sse: true, closeCalls: 1 }
    ]);
  });

  assert.equal(monitorCloseCalls, 1);
});

test('gateway launcher installs removable signal handlers and sanitizes Nacos start failures', async () => {
  const sigtermBefore = new Set(process.listeners('SIGTERM'));
  const sigintBefore = new Set(process.listeners('SIGINT'));
  const warnings = [];
  const nacosRegistrar = {
    async start() {
      const error = new Error('private Nacos host detail');
      error.code = 'nacos_start_failed';
      error.reason = 'connection_failed';
      throw error;
    },
    async stop() {
      return { ok: true };
    },
    assertReady() {}
  };
  const server = startGatewayServer({
    config: testConfig({ PORT: '0' }),
    identityResolver: async () => resolvedIdentity(),
    runtime: createRuntimeStub(),
    configureRunStore: false,
    installSignalHandlers: true,
    nacosRegistrar,
    logger: {
      log() {},
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  try {
    await waitFor(() => server.listening);
    await waitFor(() => Boolean(server.nacosRegistrationStart));
    await server.nacosRegistrationStart;
    assert.deepEqual(warnings, [{
      event: 'nacos_registration_blocked',
      detail: {
        code: 'nacos_start_failed',
        reason: 'connection_failed'
      }
    }]);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await server.nacosRegistrationStop;
    for (const listener of process.listeners('SIGTERM')) {
      if (!sigtermBefore.has(listener)) process.removeListener('SIGTERM', listener);
    }
    for (const listener of process.listeners('SIGINT')) {
      if (!sigintBefore.has(listener)) process.removeListener('SIGINT', listener);
    }
  }
});

test('readiness fails closed without leaking runtime details', async () => {
  const runtime = createRuntimeStub();
  runtime.runs.ready = async () => {
    const error = new Error('secret runtime table unavailable');
    error.code = 'dynamodb_internal_detail';
    throw error;
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: { askAssistant: async () => ({ ok: true }) }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/readyz`);
    const body = await response.json();

    assert.equal(response.status, 503);
    assert.deepEqual(body, {
      status: 'DOWN',
      service: 'customer-support-agent-gateway'
    });
  });
});

test('readiness fails closed for an invalid configured model request variant', async () => {
  const server = createGatewayServer({
    config: testConfig({
      AGENT_MODEL_PROVIDER: 'openai-compatible',
      LLM_REQUEST_VARIANT: 'probe-all-protocols'
    }),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: { askAssistant: async () => ({ ok: true }) }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/readyz`);

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      status: 'DOWN',
      service: 'customer-support-agent-gateway'
    });
  });
});

test('direct and legacy browser-token routes are not exposed', async () => {
  let gatewayAuthCalls = 0;
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: async (input) => {
      gatewayAuthCalls += 1;
      return testGatewayAuthVerifier(input);
    },
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async () => assert.fail('direct route reached orchestrator')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const probes = [
      fetch(`${baseUrl}/assistant/query`, postJsonOptions({ message: 'direct' })),
      fetch(`${baseUrl}/runtime`),
      fetch(`${baseUrl}/manifest`),
      fetch(`${baseUrl}/events`, postJsonOptions({})),
      fetch(`${baseUrl}${apiPrefix}/v1/assistant/runtime`, {
        headers: sessionHeaders()
      }),
      fetch(`${baseUrl}${apiPrefix}/v1/assistant/capabilities`, {
        headers: sessionHeaders()
      }),
      fetch(`${baseUrl}${apiPrefix}/v1/agent/capabilities`, {
        headers: sessionHeaders()
      })
    ];
    const responses = await Promise.all(probes);

    for (const response of responses) {
      assert.equal(response.status, 404);
      assert.deepEqual(await response.json(), {
        ok: false,
        error: 'not_found'
      });
    }
    assert.equal(gatewayAuthCalls, 0);
  });
});

test('assistant API allows prefixed conversation history list and detail routes', async () => {
  let gatewayAuthCalls = 0;
  const runtime = createRuntimeStub();
  runtime.conversations.list = async () => ({
    schema_version: 'assistant.conversations.list.v2',
    conversations: []
  });
  runtime.conversations.get = async ({ conversation_id: conversationId }) => ({
    schema_version: 'assistant.conversation.detail.v1',
    conversation_id: conversationId,
    turns: [{ request_id: 'req-route-detail', identity_scope: resolvedIdentity() }]
  });
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: async (input) => {
      gatewayAuthCalls += 1;
      return testGatewayAuthVerifier(input);
    },
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('conversation GET reached query orchestration')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const list = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations`,
      { headers: sessionHeaders() }
    );
    const detail = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-route`,
      { headers: sessionHeaders() }
    );
    const encodedDetail = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv%3Aroute`,
      { headers: sessionHeaders() }
    );
    const direct = await fetch(
      `${baseUrl}/v1/assistant/conversations`,
      { headers: sessionHeaders() }
    );
    const nested = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-route/turns`,
      { headers: sessionHeaders() }
    );
    const invalid = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/%2F`,
      { headers: sessionHeaders() }
    );
    const overlong = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/${'a'.repeat(181)}`,
      { headers: sessionHeaders() }
    );

    assert.equal(list.status, 200);
    assert.equal(detail.status, 200);
    assert.equal(list.headers.get('cache-control'), 'no-store');
    assert.equal(detail.headers.get('cache-control'), 'no-store');
    assert.equal(encodedDetail.status, 200);
    assert.equal((await encodedDetail.json()).conversation_id, 'conv:route');
    assert.equal(direct.status, 200);
    assert.equal(nested.status, 404);
    assert.equal(invalid.status, 404);
    assert.equal(overlong.status, 404);
    assert.equal(gatewayAuthCalls, 4);
  });
});

test('local demo rejects non-loopback Host and Origin before reading customer history', async () => {
  let historyReads = 0;
  let queryCalls = 0;
  const runtime = createRuntimeStub();
  runtime.conversations.list = async () => {
    historyReads += 1;
    return {
      schema_version: 'assistant.conversations.list.v2',
      conversations: []
    };
  };
  const server = createGatewayServer({
    config: testConfig({ AGENT_LOCAL_DEMO_ENABLED: 'true' }),
    runtime,
    orchestrator: {
      async askAssistant() {
        queryCalls += 1;
        return {
          reply: 'Local JSON request accepted.',
          intent: 'general_support',
          model_status: { status: 'ready' }
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const port = new URL(baseUrl).port;
    const requestWithHeaders = (path, headers, body = '', contentType = 'application/json') => new Promise((resolve, reject) => {
      const request = http.request({
        hostname: '127.0.0.1',
        port,
        path,
        method: body ? 'POST' : 'GET',
        headers: {
          ...(body ? { 'content-type': contentType } : {}),
          ...headers
        }
      }, response => {
        let responseBody = '';
        response.setEncoding('utf8');
        response.on('data', chunk => { responseBody += chunk; });
        response.on('end', () => resolve({
          status: response.statusCode,
          json: () => Promise.resolve(JSON.parse(responseBody))
        }));
      });
      request.on('error', reject);
      request.end(body);
    });
    const localHost = new URL(baseUrl).host;
    const hostileHost = await requestWithHeaders('/v1/assistant/conversations', {
      host: `rebind.attacker.test:${port}`,
      origin: 'http://rebind.attacker.test'
    });
    const hostileOrigin = await requestWithHeaders('/v1/assistant/conversations', {
      host: localHost,
      origin: 'http://attacker.test'
    });
    const hostileSuffixHost = await requestWithHeaders('/v1/assistant/conversations', {
      host: `localhost.attacker.test:${port}`,
      origin: `http://localhost:${port}`
    });
    const wrongPortHost = await requestWithHeaders('/v1/assistant/conversations', {
      host: `127.0.0.1:${Number(port) + 1}`,
      origin: `http://localhost:${port}`
    });
    const hostileSuffixOrigin = await requestWithHeaders('/v1/assistant/conversations', {
      host: localHost,
      origin: 'http://localhost.attacker.test'
    });
    const sameOrigin = await requestWithHeaders('/v1/assistant/conversations', {
      host: localHost,
      origin: `http://${localHost}`
    });
    const crossPortLoopbackOrigin = await requestWithHeaders('/v1/assistant/conversations', {
      host: localHost,
      origin: 'http://localhost:5173'
    });
    const crossSchemeLoopbackOrigin = await requestWithHeaders('/v1/assistant/conversations', {
      host: localHost,
      origin: `https://${localHost}`
    });
    const missingOriginPost = await requestWithHeaders('/v1/assistant/query', {
      host: localHost
    }, JSON.stringify({ message: 'missing origin' }));
    const crossOriginSimplePost = await requestWithHeaders('/v1/assistant/query', {
      host: localHost,
      origin: 'http://localhost:5173'
    }, JSON.stringify({ message: 'must not reach the model' }), 'text/plain');
    const vendorJsonPost = await requestWithHeaders('/v1/assistant/query', {
      host: localHost,
      origin: `http://${localHost}`
    }, JSON.stringify({ message: 'support request' }), 'application/vnd.example+json; charset=utf-8');

    assert.equal(hostileHost.status, 403);
    assert.equal(hostileOrigin.status, 403);
    assert.equal(hostileSuffixHost.status, 403);
    assert.equal(wrongPortHost.status, 403);
    assert.equal(hostileSuffixOrigin.status, 403);
    assert.equal(sameOrigin.status, 200);
    assert.equal(crossPortLoopbackOrigin.status, 403);
    assert.equal(crossSchemeLoopbackOrigin.status, 403);
    assert.equal(missingOriginPost.status, 403);
    assert.equal(crossOriginSimplePost.status, 403);
    assert.deepEqual(await crossOriginSimplePost.json(), {
      ok: false,
      error: { code: 'local_demo_origin_rejected' }
    });
    assert.equal(vendorJsonPost.status, 200);
    assert.equal((await vendorJsonPost.json()).reply, 'Local JSON request accepted.');
    assert.deepEqual(await hostileHost.json(), {
      ok: false,
      error: { code: 'local_demo_origin_rejected' }
    });
    assert.equal(historyReads, 1);
    assert.equal(queryCalls, 1);
  });
});

test('assistant API conversation history rejects authentication failures before runtime reads', async () => {
  const logs = [];
  const runtime = createRuntimeStub();
  runtime.conversations.list = async () => assert.fail('unauthenticated list reached runtime');
  runtime.conversations.get = async () => assert.fail('unauthenticated detail reached runtime');
  const server = createGatewayServer({
    config: testConfig(),
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('conversation GET reached query orchestration')
    },
    runLogger(line) {
      logs.push(JSON.parse(line));
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const responses = await Promise.all([
      fetch(`${baseUrl}${apiPrefix}/v1/assistant/conversations`),
      fetch(`${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-auth`)
    ]);

    for (const response of responses) {
      assert.equal(response.status, 401);
      assert.deepEqual(await response.json(), {
        ok: false,
        error: {
          code: 'gateway_login_headers_missing',
          message: 'Authorization and ClientID are required.'
        }
      });
    }
  });

  assert.deepEqual(logs.map(event => event.route).sort(), [
    '/assistant/conversations',
    '/assistant/conversations/:conversationId'
  ].sort());
  assert.equal(JSON.stringify(logs).includes('conv-auth'), false);
  assert.equal(logs.every(event => event.event === 'gateway_auth_rejected' && event.status === 401), true);
});

test('assistant API conversation history rejects incomplete authenticated identity', async () => {
  const logs = [];
  const runtime = createRuntimeStub();
  runtime.conversations.list = async () => assert.fail('incomplete identity reached runtime');
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: async () => ({
      ok: true,
      authContext: {
        tenant_id: 'tenant_example',
        account_id: 'acct_live',
        scoped: true
      }
    }),
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('conversation GET reached query orchestration')
    },
    runLogger(line) {
      logs.push(JSON.parse(line));
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations`,
      { headers: sessionHeaders() }
    );

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: {
        code: 'identity_rejected',
        message: 'The authenticated identity was rejected.'
      }
    });
  });

  assert.deepEqual(logs, [{
    event: 'gateway_auth_rejected',
    route: '/assistant/conversations',
    status: 401,
    reason: 'identity_rejected'
  }]);
});

test('assistant API conversation history passes authContext to list and detail reads', async () => {
  const authContext = {
    ...resolvedIdentity(),
    roles: ['account_history_reader'],
    scopes: ['assistant:conversations:read']
  };
  const captured = [];
  const runtime = createRuntimeStub();
  runtime.conversations.list = async (input) => {
    captured.push({ operation: 'list', input });
    return {
      schema_version: 'assistant.conversations.list.v2',
      conversations: []
    };
  };
  runtime.conversations.get = async (input) => {
    captured.push({ operation: 'get', input });
    return {
      schema_version: 'assistant.conversation.detail.v1',
      conversation_id: input.conversation_id,
      turns: [{ request_id: 'req-auth-context', identity_scope: authContext }]
    };
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: async () => ({
      ok: true,
      authContext
    }),
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('conversation GET reached query orchestration')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const list = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations?limit=12&q=invoice&cursor=cursor-page-2`,
      { headers: sessionHeaders() }
    );
    const detail = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-auth-context`,
      { headers: sessionHeaders() }
    );

    assert.equal(list.status, 200);
    assert.equal(detail.status, 200);
    assert.deepEqual(captured, [
      {
        operation: 'list',
        input: {
          limit: '12',
          cursor: 'cursor-page-2',
          q: 'invoice',
          exact_identity_scope: true,
          auth_context: authContext
        }
      },
      {
        operation: 'get',
        input: {
          conversation_id: 'conv-auth-context',
          limit: '50',
          cursor: '',
          page_direction: 'forward',
          exact_identity_scope: true,
          auth_context: authContext
        }
      }
    ]);
  });
});

test('assistant API conversation list returns runtime data without model or knowledge readiness', async () => {
  const expected = {
      schema_version: 'assistant.conversations.list.v2',
    request_id: 'req-list-history',
    conversations: [
      {
        created_at: '2026-08-03T10:00:00.000Z',
        conversation_id: 'conv-list',
        question: 'How do I find an invoice?',
        answer_preview: 'Open Billing and select Invoices.',
        fallback: false,
        id: '',
        intent: '',
        mode: 'answer',
        page: {
          product_area: '',
          title: '',
          visible_section: ''
        },
        received_at: '2026-08-03T10:05:00.000Z',
        request_id: '',
        summary: 'Open Billing and select Invoices.',
        title: 'How do I find an invoice?',
        turn_count: 2,
        updated_at: '2026-08-03T10:05:00.000Z'
      }
    ],
    pagination: {
      limit: 5,
      returned: 1,
      total_available: 1,
      has_more: true,
      next_cursor: 'cursor-next-page'
    }
  };
  const runtime = createRuntimeStub();
  runtime.runs.ready = async () => assert.fail('conversation list checked run readiness');
  runtime.knowledge = {
    warmup: async () => assert.fail('conversation list checked knowledge readiness')
  };
  runtime.model = {
    ready: async () => assert.fail('conversation list checked model readiness')
  };
  runtime.conversations.list = async ({ limit, q }) => {
    assert.equal(limit, '5');
    assert.equal(q, 'invoice');
    return {
      ...expected,
      conversations: [
        {
          ...expected.conversations[0],
          knowledge_count: 3,
          model: {
            latency_ms: 12,
            model: 'internal-model',
            status: 'ok'
          }
        }
      ],
      filters: {
        q: 'invoice'
      },
      source: 'dynamodb-conversation-store'
    };
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('conversation list reached query orchestration')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations?limit=5&q=invoice`,
      { headers: sessionHeaders() }
    );

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  });
});

test('assistant API conversation detail returns only public history fields', async () => {
  const expected = {
    schema_version: 'assistant.conversation.detail.v1',
    request_id: 'req-detail-history',
    conversation_id: 'conv-detail',
    pagination: {
      limit: 1,
      returned: 1,
      has_more: true,
      next_cursor: 'next-turn-cursor'
    },
    turns: [
      {
        request_id: 'req-detail-turn',
        conversation_id: 'conv-detail',
        fallback: false,
        id: '',
        intent: '',
        knowledge: [
          {
            id: 'internal-doc-id',
            source: 'knowledge',
            title: 'Internal source title',
            url: 'https://docs.example.com/api-reference/introduction'
          }
        ],
        mode: 'answer',
        page_context: {
          product_area: 'Billing',
          title: 'Invoices',
          visible_section: 'Invoice list'
        },
        question: 'Where is my invoice?',
        answer: 'Open Billing and select Invoices.',
        received_at: ''
      }
    ]
  };
  const runtime = createRuntimeStub();
  runtime.conversations.get = async ({ conversation_id: conversationId, limit, cursor, page_direction }) => {
    assert.equal(conversationId, 'conv-detail');
    assert.equal(limit, '1');
    assert.equal(cursor, 'first-turn-cursor');
    assert.equal(page_direction, 'forward');
    return {
      ...expected,
      turns: [
        {
          ...expected.turns[0],
          caller: 'internal-caller',
          identity_scope: resolvedIdentity(),
          knowledge: [
            {
              id: 'internal-doc-id',
              canonical_id: 'internal-canonical-id',
              mount_id: 'internal-mount',
              source: 'knowledge-mount',
              title: 'Internal source title',
              visibility: 'customer',
              url: 'https://docs.example.com/api-reference/introduction'
            },
            {
              id: 'private-source',
              title: 'Private source',
              url: 'https://internal.example.test/private'
            }
          ],
          model: {
            model: 'internal-model',
            status: 'ok'
          }
        },
        {
          ...expected.turns[0],
          request_id: 'req-other-tenant',
          question: 'cross-tenant private question',
          answer: 'cross-tenant private answer',
          identity_scope: { ...resolvedIdentity(), tenant_id: 'tenant_other' }
        },
        {
          request_id: 'req-missing-scope',
          question: 'unscoped private question',
          answer: 'unscoped private answer'
        }
      ],
      source: 'dynamodb-conversation-store'
    };
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('conversation detail reached query orchestration')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-detail?limit=1&cursor=first-turn-cursor`,
      { headers: sessionHeaders() }
    );

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  });
});

test('assistant API conversation detail defaults to the first page of 50 turns', async () => {
  const runtime = createRuntimeStub();
  runtime.conversations.get = async ({ limit, cursor, page_direction }) => {
    assert.equal(limit, '50');
    assert.equal(cursor, '');
    assert.equal(page_direction, 'forward');
    return {
      schema_version: 'assistant.conversation.detail.v1',
      request_id: 'req-default-detail',
      conversation_id: 'conv-default-detail',
      turns: [{
        request_id: 'turn-default-detail',
        conversation_id: 'conv-default-detail',
        question: 'Where is my order?',
        answer: 'Open Orders to see its status.',
        received_at: '2026-10-08T00:00:00.000Z',
        identity_scope: resolvedIdentity()
      }],
      pagination: {
        limit: 50,
        returned: 1,
        has_more: false,
        next_cursor: null
      }
    };
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: { askAssistant: async () => assert.fail('conversation detail reached query orchestration') }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-default-detail`,
      { headers: sessionHeaders() }
    );
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.pagination.limit, 50);
    assert.equal(body.pagination.returned, 1);
    assert.equal(body.turns[0].question, 'Where is my order?');
  });
});

test('assistant API conversation detail returns 404 when adapter returns only unauthorized turns', async () => {
  const runtime = createRuntimeStub();
  runtime.conversations.get = async () => ({
    schema_version: 'assistant.conversation.detail.v1',
    conversation_id: 'conv-hidden-or-missing',
    turns: [
      {
        request_id: 'req-other-tenant',
        question: 'other tenant',
        identity_scope: { ...resolvedIdentity(), tenant_id: 'tenant_other' }
      },
      { request_id: 'req-no-scope', question: 'missing scope' }
    ]
  });
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('empty conversation detail reached query orchestration')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-hidden-or-missing`,
      { headers: sessionHeaders() }
    );

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: 'not_found'
    });
  });
});

test('assistant API conversation history rejects malformed runtime envelopes', async () => {
  const runtime = createRuntimeStub();
  runtime.conversations.list = async () => ({
    schema_version: 'assistant.conversations.list.v2'
  });
  runtime.conversations.get = async () => ({
    schema_version: 'assistant.conversation.detail.v1',
    conversation_id: 'conv-malformed'
  });
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async () => assert.fail('malformed history reached query orchestration')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const list = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations`,
      { headers: sessionHeaders() }
    );
    const detail = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-malformed`,
      { headers: sessionHeaders() }
    );

    for (const response of [list, detail]) {
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), {
        ok: false,
        error: 'conversation_history_unavailable'
      });
    }
  });
});

test('HTTP parsing rejects empty, invalid, and oversized JSON and serves favicon without auth', async () => {
  const server = createGatewayServer({
    config: testConfig({
      MAX_REQUEST_BODY_BYTES: '32'
    }),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async () => assert.fail('invalid HTTP body reached orchestrator')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const favicon = await fetch(`${baseUrl}/favicon.ico`);
    assert.equal(favicon.status, 204);
    assert.match(favicon.headers.get('content-type') || '', /^image\/x-icon/);

    const empty = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      }
    });
    assert.equal(empty.status, 400);
    assert.equal((await empty.json()).error, 'empty_json_body');

    const invalid = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: '{'
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error, 'invalid_json_body');

    const oversized = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        message: 'x'.repeat(100)
      })
    });
    assert.equal(oversized.status, 413);
    assert.equal((await oversized.json()).error, 'request_body_too_large');
  });
});

test('HTTP errors hide unsafe internal codes', async () => {
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      async askAssistant() {
        const error = new Error('private validation detail');
        error.code = 'private error with spaces';
        error.statusCode = 400;
        throw error;
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-unsafe-error',
        message: 'trigger unsafe error'
      })
    );
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: 'invalid_request'
    });
  });
});

test('assistant API endpoints reject invalid request shapes before orchestration', async () => {
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async () => assert.fail('invalid query reached orchestrator'),
      suggestContextCards: async () => assert.fail('invalid context request reached orchestrator')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const cases = [
      {
        path: '/v1/assistant/query',
        body: { message: {} },
        error: 'message_must_be_string'
      },
      {
        path: '/v1/assistant/query',
        body: { message: 'valid', request_id: {} },
        error: 'request_id_must_be_string'
      },
      {
        path: '/v1/assistant/query-stream',
        body: { message: '   ' },
        error: 'message_required'
      },
      {
        path: '/v1/assistant/context-cards',
        body: { page_context: [] },
        error: 'page_context_must_be_object'
      },
      {
        path: '/v1/assistant/query',
        body: [],
        error: 'request_body_must_be_object'
      }
    ];

    for (const item of cases) {
      const response = await fetch(`${baseUrl}${apiPrefix}${item.path}`, postJsonOptions(item.body));
      assert.equal(response.status, 400, item.error);
      assert.deepEqual(await response.json(), {
        ok: false,
        error: item.error
      });
    }
  });
});

test('assistant API query rejects requests missing forwarded login headers', async () => {
  let orchestratorCalled = false;
  const server = createGatewayServer({
    config: testConfig(),
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async () => {
        orchestratorCalled = true;
        assert.fail('missing login headers reached orchestrator');
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'missing gateway session' })
    });
    const body = await response.json();

    assert.equal(response.status, 401);
    assert.deepEqual(body, {
      ok: false,
      error: {
        code: 'gateway_login_headers_missing',
        message: 'Authorization and ClientID are required.'
      }
    });
    assert.equal(orchestratorCalled, false);
  });
});

test('assistant API query rejects overlong resolved identity before model or persistence', async () => {
  let modelCalls = 0;
  let persistenceCalls = 0;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    reserve: async () => {
      persistenceCalls += 1;
      assert.fail('overlong identity reached persistence');
    }
  };
  const server = createGatewayServer({
    identityResolver: async () => ({
      ...resolvedIdentity(),
      tenant_id: 't'.repeat(121)
    }),
    runtime,
    orchestrator: {
      askAssistant: async () => {
        modelCalls += 1;
        assert.fail('overlong identity reached model');
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ message: 'identity length check' })
    });

    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: {
        code: 'identity_rejected',
        message: 'The authenticated identity was rejected.'
      }
    });
    assert.equal(modelCalls, 0);
    assert.equal(persistenceCalls, 0);
  });
});

test('assistant API query discards browser identity while preserving ordinary business context', async () => {
  let capturedInput = null;
  let recordedTurn = null;
  let recordedEvent = null;
  const runtime = createRuntimeStub();
  runtime.interactions.record = async (input) => {
    recordedTurn = input.conversation;
    recordedEvent = input.event;
    return { ok: true, reused: false };
  };
  const server = createGatewayServer({
    config: testConfig(),
    identityResolver: async () => resolvedIdentity(),
    runtime,
    orchestrator: {
      askAssistant: async (input) => {
        capturedInput = input;
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          mode: 'answer',
          product: 'Customer Support',
          reply: '标准网关路径已到达 Agent。',
          intent: 'go_live',
          confidence: 0.94,
          needs_handoff: false,
          citations: [
            {
              id: 'go-live-guide',
              source: 'product-documentation',
              title: 'Go-live guide',
              citation_allowed: true,
              url: 'https://docs.example.com/go-live'
            }
          ],
          evidence: [{
            id: 'go-live-guide',
            source: 'product-documentation',
            title: 'Go-live guide',
            citation_allowed: true,
            url: 'https://docs.example.com/go-live'
          }],
          actions: [
            {
              type: 'open_url',
              label: 'Go-live guide',
              url: 'https://docs.example.com/go-live'
            },
            {
              type: 'delete_account',
              label: 'Delete account',
              url: 'https://docs.example.com/delete'
            }
          ],
          session: {
            schema_version: 'assistant.session.v1',
            id: '550e8400-e29b-41d4-a716-446655440002',
            status: 'active',
            request_id: input.request_id,
            conversation_id: '550e8400-e29b-41d4-a716-446655440003',
            tenant_id: 'must-not-leak',
            identity_scope: { tenant_id: 'must-not-leak' }
          },
          tool_results: [{ tool: 'llm.openai-compatible', status: 'ok' }],
          context_audit: { hidden: true },
          source: 'runtime:model:openai-compatible'
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        request_id: '550e8400-e29b-41d4-a716-446655440001',
        caller: 'sample-service-web-antd',
        message: '我现在要干什么？',
        authorization: 'Bearer body-authorization-secret',
        ClientID: 'body-client-secret',
        tenant_id: 'tnt_spoof_root',
        accountId: 'acct_spoof_root',
        'user-id': 'user_spoof_root',
        auth_context: spoofedScope(),
        identity_scope: spoofedScope(),
        metadata: {
          safe_label: 'keep-me',
          tenant: { label: 'Current tenant workspace' },
          user: {
            email: 'metadata-user@example.com'
          },
          credentials: {
            authorization: 'Bearer nested-authorization-secret',
            client_id: 'nested-client-secret'
          },
          auth_context: spoofedScope(),
          identity_scope: spoofedScope(),
          nested: {
            tenantId: 'tnt_spoof_nested',
            list: [
              {
                account: { label: 'account settings page' },
                account_id: 'acct_spoof_nested',
                identityScope: spoofedScope(),
                user: { label: 'Support contact section' },
                user: {
                  email: 'nested-user@example.com'
                }
              }
            ]
          }
        },
        user: {
          email: 'account@example.com',
          user_id: 'user_spoof_user',
          profile: {
            authContext: spoofedScope()
          }
        }
      })
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.reply, '标准网关路径已到达 Agent。');
    assert.equal(body.confidence, undefined);
    assert.equal(body.tool_results, undefined);
    assert.equal(body.context_audit, undefined);
    assert.equal(body.needs_handoff, false);
    assert.equal(body.handoff, undefined);
    assert.deepEqual(body.evidence, [{
      id: 'go-live-guide',
      title: 'Go-live guide',
      source: 'knowledge',
      url: 'https://docs.example.com/go-live',
      citation_allowed: true,
      visibility: 'customer'
    }]);
    assert.deepEqual(body.actions, [{
      type: 'open_url',
      label: 'Go-live guide',
      url: 'https://docs.example.com/go-live'
    }]);
    assert.deepEqual(body.session, {
      schema_version: 'assistant.session.v1',
      id: '550e8400-e29b-41d4-a716-446655440002',
      status: 'active',
      request_id: '550e8400-e29b-41d4-a716-446655440001',
      conversation_id: '550e8400-e29b-41d4-a716-446655440003'
    });
    assert.equal(body.request_id, '550e8400-e29b-41d4-a716-446655440001');
    assert.deepEqual(body.sources, [
      {
        id: 'go-live-guide',
        title: 'Go-live guide',
        label: 'Documentation',
        kind: 'knowledge',
        url: 'https://docs.example.com/go-live'
      }
    ]);
    assert.equal(capturedInput.auth_context.scoped, true);
    assert.equal(capturedInput.auth_context.source, 'identity_provider');
    assert.equal(capturedInput.auth_context.tenant_id, 'tenant_example');
    assert.equal(capturedInput.auth_context.account_id, 'acct_live');
    assert.equal(capturedInput.auth_context.user_id, 'user_10001');
    assert.equal(capturedInput.metadata.auth_context.scoped, true);
    assert.equal(capturedInput.metadata.safe_label, 'keep-me');
    assert.deepEqual(capturedInput.metadata.tenant, {
      label: 'Current tenant workspace'
    });
    assert.deepEqual(capturedInput.metadata.nested.list[0].account, {
      label: 'account settings page'
    });
    assert.equal('user' in capturedInput, false);
    assert.equal('user' in capturedInput.metadata, false);
    assert.equal('user' in capturedInput.metadata.nested.list[0], false);
    assert.doesNotMatch(
      JSON.stringify(capturedInput),
      /tnt_spoof|acct_spoof|user_spoof|authorization-secret|client-secret|dashboard-access-token|dashboard-client-id|account@example|metadata-user@example|nested-user@example/
    );
    assert.equal(recordedTurn.endpoint, `${apiPrefix}/v1/assistant/query`);
    assert.equal(recordedEvent.event.event_type, 'assistant.response.completed');
    assert.equal(recordedEvent.auth_context.scoped, true);
    assert.equal(recordedEvent.auth_context.tenant_id, capturedInput.auth_context.tenant_id);
    assert.doesNotMatch(
      JSON.stringify({ recordedTurn, recordedEvent }),
      /tnt_spoof|acct_spoof|user_spoof|authorization-secret|client-secret|dashboard-access-token|dashboard-client-id|account@example|metadata-user@example|nested-user@example/
    );
  });
});

test('assistant API rejects deeply nested JSON before identity resolution', async () => {
  let identityCalls = 0;
  const server = createGatewayServer({
    config: testConfig(),
    identityResolver: async () => {
      identityCalls += 1;
      return resolvedIdentity();
    },
    runtime: createRuntimeStub()
  });
  let raw = '{"value":"bounded"}';
  for (let index = 0; index < 70; index += 1) {
    raw = `{"child":${raw}}`;
  }
  raw = `{"message":"help","nested":${raw}}`;

  await withListeningServer(server, async baseUrl => {
    const response = await fetch(`${baseUrl}/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: raw
    });

    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'request_body_too_deep');
    assert.equal(identityCalls, 0);
  });
});

test('assistant API query logs the eight RunContext stages and records completion once', async () => {
  const logs = [];
  let completionWrites = 0;
  let recordedAnswer = null;
  const runtime = createRuntimeStub();
  runtime.conversations.get = async () => ({ turns: [] });
  runtime.knowledge = {
    async retrieve() {
      return [];
    }
  };
  runtime.tools = {
    async loadBusinessContext() {
      return {
        source: 'test',
        customer: { verified: false },
        transactions: [],
        invoices: [],
        subscriptions: []
      };
    },
    async validateSupportInput() {
      return [];
    }
  };
  runtime.model = {
    async generateAnswer() {
      return {
        reply: 'RunContext answer',
        intent: 'ignored-model-intent',
        confidence: 0.9,
        needs_handoff: false,
        citations: [],
        tool_results: [],
        response_strategy: { answer_mode: 'open_answer' },
        source: 'runtime:model:test',
        knowledge_base: 'Customer Support'
      };
    }
  };
  runtime.interactions.record = async (input) => {
    completionWrites += 1;
    recordedAnswer = input.conversation.answer;
    return { ok: true, reused: false };
  };
  const server = createGatewayServer({
    config: testConfig({
      RUN_CONTEXT_IO_DETAIL_ENABLED: 'true'
    }),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    runLogger(line) {
      logs.push(JSON.parse(line));
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-run-context-http',
        message: '当前页面下一步做什么？',
        conversation: {
          conversation_id: 'conversation-run-context-http'
        },
        page_context: {
          title: 'Developers',
          product_area: 'Developers',
          visible_text: 'API Keys Webhooks Checkout Session'
        }
      })
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.intent, 'general_support');
    assert.equal('run_context' in body, false);
    assert.equal('io_detail' in body, false);
  });

  assert.equal(completionWrites, 1);
  assert.equal(recordedAnswer.run_context.io.completion_writes, 1);
  assert.deepEqual(Object.keys(recordedAnswer.run_context.io_detail.operations), [
    'gateway_auth',
    'request_readiness',
    'interaction_reservation',
    'conversation_read',
    'knowledge_read',
    'business_context_read',
    'support_validation',
    'model_generate',
    'answer_boundary'
  ]);
  for (const operation of Object.values(recordedAnswer.run_context.io_detail.operations)) {
    assert.equal(operation.status, 'ok');
    assert.equal(operation.attempts, 1);
    assert.equal(Number.isInteger(operation.latency_ms), true);
  }
  const stepLogs = logs.filter(item => item.event === 'assistant_run_step');
  const ioLogs = logs.filter(item => item.event === 'assistant_run_io');
  assert.deepEqual(stepLogs.map((item) => item.step), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(stepLogs.map((item) => item.state), [
    'received',
    'authorized',
    'reserved',
    'classified',
    'grounded',
    'generated',
    'validated',
    'completed'
  ]);
  assert.equal(stepLogs.at(-1).io.conversation_reads, 1);
  assert.equal(stepLogs.at(-1).io.knowledge_reads, 1);
  assert.equal(stepLogs.at(-1).io.model_calls, 1);
  assert.equal(stepLogs.at(-1).io.completion_writes, 1);
  assert.equal(stepLogs.at(-1).io.orchestrator_reentries, 0);
  assert.equal(stepLogs.at(-1).io.tool_reads, 2);
  assert.deepEqual(ioLogs.map(item => item.operation), [
    'gateway_auth',
    'request_readiness',
    'interaction_reservation',
    'conversation_read',
    'knowledge_read',
    'business_context_read',
    'support_validation',
    'model_generate',
    'answer_boundary',
    'interaction_commit',
    'response_write'
  ]);
  assert.equal(ioLogs.every(item => item.request_id === stepLogs[0].request_id), true);
  assert.equal(stepLogs[0].request_id, 'req-run-context-http');
});

test('human support requests remain inside all eight monitored RunContext stages', async () => {
  const logs = [];
  let completionWrites = 0;
  let recordedAnswer = null;
  const runtime = createRuntimeStub();
  runtime.knowledge = {
    async retrieve() {
      return [];
    }
  };
  runtime.tools = {
    async loadBusinessContext() {
      return {
        source: 'test',
        customer: { verified: false },
        transactions: [],
        invoices: [],
        subscriptions: []
      };
    },
    async validateSupportInput() {
      return [];
    }
  };
  runtime.model = {
    async generateAnswer() {
      return {
        reply: '我可以帮你整理问题和需要提供给人工支持的信息。',
        confidence: 0.9,
        needs_handoff: false,
        citations: [],
        tool_results: [],
        response_strategy: { answer_mode: 'open_answer' },
        source: 'runtime:model:test',
        knowledge_base: 'Customer Support'
      };
    }
  };
  runtime.interactions.record = async (input) => {
    completionWrites += 1;
    recordedAnswer = input.conversation.answer;
    return { ok: true, reused: false };
  };
  const server = createGatewayServer({
    config: testConfig({
      RUN_CONTEXT_IO_DETAIL_ENABLED: 'true'
    }),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    runLogger(line) {
      logs.push(JSON.parse(line));
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-human-run-context-http',
        message: '看来只能找真人帮助我了'
      })
    );

    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.intent, 'human_request');
    assert.deepEqual(body.handoff, {
      recommended: true,
      priority: 'P2',
      type: 'explicit_human_request',
      reason: 'explicit_human_request'
    });
    assert.equal(
      body.reply,
      '可以，请通过当前平台的支持入口或官方支持渠道转人工继续处理。请勿发送密钥、密码或验证码。'
    );
    assert.deepEqual(body.sources, []);
  });

  assert.equal(completionWrites, 1);
  assert.equal(recordedAnswer.run_context.io.completion_writes, 1);
  const stepLogs = logs.filter(item => item.event === 'assistant_run_step');
  const ioLogs = logs.filter(item => item.event === 'assistant_run_io');
  assert.deepEqual(stepLogs.map((item) => item.step), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(stepLogs.map((item) => item.state), [
    'received',
    'authorized',
    'reserved',
    'classified',
    'grounded',
    'generated',
    'validated',
    'completed'
  ]);
  assert.equal(stepLogs.at(-1).io.conversation_reads, 0);
  assert.equal(stepLogs.at(-1).io.knowledge_reads, 1);
  assert.equal(stepLogs.at(-1).io.model_calls, 1);
  assert.equal(stepLogs.at(-1).io.tool_reads, 2);
  assert.equal(stepLogs.at(-1).io.interaction_reservations, 1);
  assert.equal(stepLogs.at(-1).io.completion_writes, 1);
  assert.equal(stepLogs.at(-1).io.orchestrator_reentries, 0);
  assert.deepEqual(ioLogs.map(item => item.operation), [
    'gateway_auth',
    'request_readiness',
    'interaction_reservation',
    'conversation_read',
    'knowledge_read',
    'business_context_read',
    'support_validation',
    'model_generate',
    'answer_boundary',
    'interaction_commit',
    'response_write'
  ]);
});

test('assistant API query prefers the atomic interaction runtime port', async () => {
  let recordedInteraction = null;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    reserve: async () => ({
      ok: true,
      reserved: true,
      interactionKey: 'atomic-interaction',
      token: 'atomic-interaction-token'
    }),
    record: async (input) => {
      recordedInteraction = input;
      return { ok: true, reused: false };
    }
  };
  runtime.conversations.recordTurn = async () => {
    assert.fail('atomic interaction must not call conversation store separately');
  };
  runtime.events.record = async () => {
    assert.fail('atomic interaction must not call event store separately');
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async (input) => ({
        schema_version: 'assistant.response.v1',
        request_id: input.request_id,
        reply: 'atomic interaction',
        intent: 'general_support'
      })
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, postJsonOptions({
      request_id: 'req_atomic_interaction',
      message: 'record atomically'
    }));

    assert.equal(response.status, 200);
    assert.equal(recordedInteraction.conversation.answer.request_id, 'req_atomic_interaction');
    assert.equal(recordedInteraction.event.event.event_type, 'assistant.response.completed');
  });
});

test('assistant API query fails closed when the atomic interaction port is unavailable', async () => {
  let modelCalls = 0;
  const runtime = createRuntimeStub();
  delete runtime.interactions;
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async () => {
        modelCalls += 1;
        return {
          schema_version: 'assistant.response.v1',
          reply: 'must not run',
          intent: 'general_support'
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, postJsonOptions({
      request_id: 'req_missing_atomic_store',
      message: 'must fail closed'
    }));

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: 'atomic_interaction_store_not_configured'
    });
    assert.equal(modelCalls, 0);
  });
});

test('assistant API query replays a completed duplicate without calling the model again', async () => {
  let modelCalls = 0;
  let replayResponse = null;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    reserve: async () => {
      if (!replayResponse) {
        return {
          ok: true,
          reserved: true,
          interactionKey: 'duplicate-query',
          token: 'duplicate-query-token'
        };
      }
      return {
        ok: true,
        replay: true,
        status: 'completed',
        response: replayResponse
      };
    },
    record: async (input) => {
      replayResponse = input.conversation.public_response;
      return { ok: true, reused: false };
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async (input) => {
        modelCalls += 1;
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          reply: `answer-${modelCalls}`,
          intent: 'general_support'
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const request = {
      request_id: 'req_duplicate_query',
      idempotency_key: 'idem_duplicate_query',
      message: 'same request'
    };
    const first = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions(request)
    );
    const second = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions(request)
    );

    assert.equal(first.status, 200);
    assert.equal((await first.json()).reply, 'answer-1');
    assert.equal(second.status, 200);
    assert.equal((await second.json()).reply, 'answer-1');
    assert.equal(modelCalls, 1);
  });
});

test('JSON and SSE interaction replays reapply customer-safe output projection', async () => {
  const githubToken = ['ghp', 'a'.repeat(36)].join('_');
  let storedResponse = {
    reply: `Contact alice@example.test at 415-555-2671. Authorization: Bearer synthetic-token-value. ${githubToken} ${'x'.repeat(5_000)}`,
    intent: 'general_support',
    citations: []
  };
  const runtime = createRuntimeStub();
  runtime.interactions.reserve = async () => ({
    ok: true,
    replay: true,
    status: 'completed',
    response: storedResponse
  });
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({ request_id: 'req_safe_replay', message: 'repeat' })
    );
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.reply.length <= 4_000, true);
    assert.match(body.reply, /\[redacted email\]/u);
    assert.match(body.reply, /\[redacted phone\]/u);
    assert.doesNotMatch(JSON.stringify(body), /alice@example\.test|415-555-2671|synthetic-token-value|ghp_aaaa/u);

    storedResponse = {
      reply: 'I already approved your refund and completed the transfer.',
      intent: 'general_support',
      citations: []
    };
    const stream = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query-stream`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...sessionHeaders()
      },
      body: JSON.stringify({ request_id: 'req_safe_replay_stream', message: 'repeat' })
    });
    const events = parseSseEvents(await stream.text());
    const answer = events.at(-1).data.answer;
    assert.equal(stream.status, 200);
    assert.doesNotMatch(answer.reply, /approved your refund|completed the transfer/u);
    assert.doesNotMatch(JSON.stringify(events), /approved your refund|completed the transfer/u);
  });
});

test('assistant API query rejects a reused key with a different payload before orchestration', async () => {
  let modelCalls = 0;
  let reserved = false;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    reserve: async () => {
      if (!reserved) {
        reserved = true;
        return {
          ok: true,
          reserved: true,
          interactionKey: 'payload-conflict',
          token: 'payload-conflict-token'
        };
      }
      const error = new Error('dynamodb_interaction_duplicate');
      error.code = 'dynamodb_interaction_duplicate';
      error.statusCode = 409;
      throw error;
    },
    record: async () => ({ ok: true, reused: false }),
    release: async () => {
      reserved = false;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async (input) => {
        modelCalls += 1;
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          reply: input.message,
          intent: 'general_support'
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const first = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req_payload_conflict',
        idempotency_key: 'idem_payload_conflict',
        message: 'first payload'
      })
    );
    const second = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req_payload_conflict',
        idempotency_key: 'idem_payload_conflict',
        message: 'different payload'
      })
    );

    assert.equal(first.status, 200);
    assert.equal(second.status, 409);
    assert.equal((await second.json()).error, 'dynamodb_interaction_duplicate');
    assert.equal(modelCalls, 1);
  });
});

test('assistant API query atomically rejects a concurrent duplicate before orchestration', async () => {
  let reserved = false;
  let modelCalls = 0;
  const firstModel = deferred();
  const runtime = createRuntimeStub();
  runtime.interactions = {
    reserve: async () => {
      if (reserved) {
        const error = new Error('dynamodb_interaction_duplicate');
        error.code = 'dynamodb_interaction_duplicate';
        error.statusCode = 409;
        throw error;
      }
      reserved = true;
      return {
        ok: true,
        reserved: true,
        interactionKey: 'concurrent-duplicate',
        token: 'concurrent-duplicate-token'
      };
    },
    record: async () => ({ ok: true, reused: false }),
    release: async () => {
      reserved = false;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      askAssistant: async (input) => {
        modelCalls += 1;
        await firstModel.promise;
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          reply: 'first answer',
          intent: 'general_support'
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const request = {
      request_id: 'req_concurrent_duplicate',
      idempotency_key: 'idem_concurrent_duplicate',
      message: 'same concurrent request'
    };
    const firstPromise = fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions(request)
    );
    await waitFor(() => modelCalls === 1);
    const second = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions(request)
    );

    assert.equal(second.status, 409);
    assert.equal((await second.json()).error, 'dynamodb_interaction_duplicate');
    assert.equal(modelCalls, 1);

    firstModel.resolve();
    const first = await firstPromise;
    assert.equal(first.status, 200);
    assert.equal((await first.json()).reply, 'first answer');
  });
});

test('assistant API query records one failed terminal receipt without releasing its reservation', async () => {
  const ioLogs = [];
  let records = 0;
  let releases = 0;
  let failedConversation = null;
  const reservation = {
    ok: true,
    reserved: true,
    interactionKey: 'failed-query',
    token: 'failed-query-token'
  };
  const runtime = createRuntimeStub();
  runtime.interactions = {
    reserve: async () => reservation,
    record: async (input) => {
      records += 1;
      failedConversation = input.conversation;
      return { ok: true, status: 'failed' };
    },
    release: async (input) => {
      releases += 1;
      assert.deepEqual(input.reservation, reservation);
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig({
      RUN_CONTEXT_IO_DETAIL_ENABLED: 'true'
    }),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    runLogger(line) {
      const value = JSON.parse(line);
      if (value.event === 'assistant_run_io') ioLogs.push(value);
    },
    orchestrator: {
      askAssistant: async () => {
        const error = new Error('provider failed');
        error.code = 'provider_failed';
        throw error;
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req_failed_query',
        idempotency_key: 'idem_failed_query',
        message: 'release failed request'
      })
    );

    assert.equal(response.status, 500);
    assert.equal((await response.json()).error, 'provider_failed');
    assert.equal(records, 1);
    assert.equal(releases, 0);
    assert.equal(failedConversation.terminal_status, 'failed');
    assert.deepEqual(failedConversation.public_response, {
      ok: false,
      error: 'provider_failed'
    });
    const interactionCommit = ioLogs.find(item => item.operation === 'interaction_commit');
    assert.equal(interactionCommit?.status, 'ok');
    assert.equal(interactionCommit?.request_id, 'req_failed_query');
  });
});

test('assistant API query releases its reservation when successful-answer commit fails and allows retry', async () => {
  let activeReservation = null;
  let reserveCount = 0;
  let recordCount = 0;
  let releaseCount = 0;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    async reserve() {
      reserveCount += 1;
      if (activeReservation) {
        return { ok: true, in_progress: true, status: 'processing' };
      }
      activeReservation = {
        ok: true,
        reserved: true,
        interactionKey: 'commit-failure',
        token: `commit-failure-${reserveCount}`
      };
      return activeReservation;
    },
    async record() {
      recordCount += 1;
      if (recordCount === 1) {
        throw Object.assign(new Error('interaction commit unavailable'), {
          code: 'interaction_commit_unavailable'
        });
      }
      return { ok: true, status: 'completed' };
    },
    async release({ reservation }) {
      releaseCount += 1;
      assert.deepEqual(reservation, activeReservation);
      activeReservation = null;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      async askAssistant() {
        return {
          reply: 'A safe answer for the customer.',
          intent: 'general_support',
          model_status: { status: 'ready' }
        };
      }
    }
  });

  await withListeningServer(server, async baseUrl => {
    const request = postJsonOptions({
      request_id: 'req-commit-failure',
      idempotency_key: 'idem-commit-failure',
      message: 'How can I get help?'
    });
    const first = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, request);
    assert.equal(first.status, 500);
    assert.equal((await first.json()).error, 'interaction_commit_unavailable');
    assert.equal(releaseCount, 1);

    const retry = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, postJsonOptions({
      request_id: 'req-commit-failure',
      idempotency_key: 'idem-commit-failure',
      message: 'How can I get help?'
    }));
    assert.equal(retry.status, 200);
    assert.equal((await retry.json()).reply, 'A safe answer for the customer.');
  });

  assert.equal(reserveCount, 2);
  assert.equal(recordCount, 2);
  assert.equal(releaseCount, 1);
});

test('assistant API releases its reservation when both model generation and failure recording fail', async () => {
  let activeReservation = null;
  let reserveCount = 0;
  let recordCount = 0;
  let releaseCount = 0;
  let modelCalls = 0;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    async reserve() {
      reserveCount += 1;
      if (activeReservation) return { ok: true, in_progress: true, status: 'processing' };
      activeReservation = {
        ok: true,
        reserved: true,
        interactionKey: 'generation-failure',
        token: `generation-failure-${reserveCount}`
      };
      return activeReservation;
    },
    async record() {
      recordCount += 1;
      if (recordCount === 1) {
        throw Object.assign(new Error('failure receipt unavailable'), {
          code: 'interaction_commit_unavailable'
        });
      }
      return { ok: true, status: 'completed' };
    },
    async release({ reservation }) {
      releaseCount += 1;
      assert.deepEqual(reservation, activeReservation);
      activeReservation = null;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      async askAssistant() {
        modelCalls += 1;
        if (modelCalls === 1) {
          const error = new Error('provider unavailable');
          error.code = 'provider_error';
          throw error;
        }
        return { reply: 'A safe retry answer.', intent: 'general_support' };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const request = () => postJsonOptions({
      request_id: 'req-generation-failure-record-failure',
      idempotency_key: 'idem-generation-failure-record-failure',
      message: 'How can I get help?'
    });
    const first = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, request());
    assert.equal(first.status, 500);
    assert.equal((await first.json()).error, 'provider_error');
    assert.equal(releaseCount, 1);

    const retry = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query`, request());
    assert.equal(retry.status, 200);
    assert.equal((await retry.json()).reply, 'A safe retry answer.');
  });

  assert.equal(reserveCount, 2);
  assert.equal(recordCount, 2);
  assert.equal(releaseCount, 1);
  assert.equal(modelCalls, 2);
});

test('assistant API cancellation aborts one model call, releases the reservation, and allows retry', async () => {
  const ioLogs = [];
  let activeReservation = false;
  let cancellationMetrics = 0;
  let modelCalls = 0;
  let records = 0;
  let releases = 0;
  let releaseFirstModel;
  const runtime = createRuntimeStub();
  runtime.conversations.get = async () => ({ turns: [] });
  runtime.knowledge = { retrieve: async () => [] };
  runtime.tools = {
    loadBusinessContext: async () => ({ transactions: [], invoices: [], subscriptions: [] }),
    validateSupportInput: async () => []
  };
  runtime.model = {
    async generateAnswer(_query, context = {}) {
      modelCalls += 1;
      if (modelCalls === 1) {
        await new Promise((resolve, reject) => {
          releaseFirstModel = resolve;
          context.signal?.addEventListener('abort', () => {
            const error = context.signal.reason || new Error('client disconnected');
            error.code ||= 'client_disconnected';
            reject(error);
          }, { once: true });
        });
      }
      return {
        reply: 'retry answer',
        intent: 'general_support',
        confidence: 0.9,
        needs_handoff: false,
        citations: [],
        tool_results: [],
        response_strategy: { answer_mode: 'open_answer' },
        source: 'runtime:model:test',
        knowledge_base: 'Customer Support'
      };
    }
  };
  runtime.interactions = {
    async reserve() {
      if (activeReservation) {
        return { ok: true, in_progress: true, status: 'processing' };
      }
      activeReservation = true;
      return {
        ok: true,
        reserved: true,
        interactionKey: 'cancelled-request',
        token: `token-${modelCalls + 1}`
      };
    },
    async record() {
      records += 1;
      activeReservation = false;
      return { ok: true };
    },
    async release() {
      releases += 1;
      activeReservation = false;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig({
      REQUEST_ABORT_PROPAGATION_ENABLED: 'true',
      RUN_CONTEXT_IO_DETAIL_ENABLED: 'true'
    }),
    eventLoopMonitor: {
      trackRequest() {
        return { close() {} };
      },
      recordBackpressure() {},
      recordCancellation() {
        cancellationMetrics += 1;
      },
      close() {}
    },
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runLogger(line) {
      const value = JSON.parse(line);
      if (value.event === 'assistant_run_io') ioLogs.push(value);
    },
    runtime
  });

  await withListeningServer(server, async (baseUrl) => {
    const target = new URL(`${baseUrl}${apiPrefix}/v1/assistant/query`);
    const firstRequest = http.request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      }
    });
    firstRequest.on('error', () => {});
    firstRequest.end(JSON.stringify({
      request_id: 'req-cancel-retry',
      idempotency_key: 'idem-cancel-retry',
      message: 'cancel this request'
    }));

    try {
      await waitFor(() => modelCalls === 1);
      firstRequest.destroy();
      await waitFor(() => releases === 1, { timeoutMs: 1_000 });

      const retry = await fetch(
        `${baseUrl}${apiPrefix}/v1/assistant/query`,
        postJsonOptions({
          request_id: 'req-cancel-retry',
          idempotency_key: 'idem-cancel-retry',
          message: 'cancel this request'
        })
      );

      assert.equal(retry.status, 200);
      assert.equal((await retry.json()).reply, 'retry answer');
      assert.equal(modelCalls, 2);
      assert.equal(records, 1);
      assert.equal(releases, 1);
      assert.equal(cancellationMetrics, 1);
      const interactionRelease = ioLogs.find(item => item.operation === 'interaction_release');
      assert.equal(interactionRelease?.status, 'ok');
      assert.equal(interactionRelease?.request_id, 'req-cancel-retry');
    } finally {
      releaseFirstModel?.();
      firstRequest.destroy();
    }
  });
});

test('assistant API cancellation discards a late model result before interaction commit', async () => {
  let cancellationMetrics = 0;
  let modelCalls = 0;
  let records = 0;
  let releases = 0;
  let releaseModel;
  const modelGate = new Promise(resolve => {
    releaseModel = resolve;
  });
  const runtime = createRuntimeStub();
  runtime.conversations.get = async () => ({ turns: [] });
  runtime.knowledge = { retrieve: async () => [] };
  runtime.tools = {
    loadBusinessContext: async () => ({ transactions: [], invoices: [], subscriptions: [] }),
    validateSupportInput: async () => []
  };
  runtime.model = {
    async generateAnswer() {
      modelCalls += 1;
      await modelGate;
      return {
        reply: 'late answer',
        intent: 'general_support',
        confidence: 0.9,
        needs_handoff: false,
        citations: [],
        tool_results: [],
        response_strategy: { answer_mode: 'open_answer' },
        source: 'runtime:model:test',
        knowledge_base: 'Customer Support'
      };
    }
  };
  runtime.interactions = {
    async reserve() {
      return {
        ok: true,
        reserved: true,
        interactionKey: 'late-cancelled-request',
        token: 'late-cancelled-token'
      };
    },
    async record() {
      records += 1;
      return { ok: true };
    },
    async release() {
      releases += 1;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig({
      REQUEST_ABORT_PROPAGATION_ENABLED: 'true'
    }),
    eventLoopMonitor: {
      trackRequest() {
        return { close() {} };
      },
      recordBackpressure() {},
      recordCancellation() {
        cancellationMetrics += 1;
      },
      close() {}
    },
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime
  });

  await withListeningServer(server, async (baseUrl) => {
    const target = new URL(`${baseUrl}${apiPrefix}/v1/assistant/query`);
    const request = http.request({
      hostname: target.hostname,
      port: target.port,
      path: target.pathname,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      }
    });
    request.on('error', () => {});
    request.end(JSON.stringify({
      request_id: 'req-late-cancelled',
      idempotency_key: 'idem-late-cancelled',
      message: 'discard late result'
    }));

    try {
      await waitFor(() => modelCalls === 1);
      request.destroy();
      await waitFor(() => cancellationMetrics === 1);
      releaseModel();
      await waitFor(() => records + releases === 1);

      assert.equal(records, 0);
      assert.equal(releases, 1);
    } finally {
      releaseModel();
      request.destroy();
    }
  });
});

test('assistant API query-stream emits SSE public projection', async () => {
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async (input, stream = {}) => {
        await stream.onReplyDelta?.('流式');
        await stream.onReplyDelta?.('回答');
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          mode: 'answer',
          reply: '流式回答完成。',
          intent: 'docs_qa',
          confidence: 0.91,
          needs_handoff: true
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query-stream`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        request_id: 'req_standard_stream',
        message: '请流式回答'
      })
    });
    const events = parseSseEvents(await response.text());
    const done = events.at(-1).data;

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /^text\/event-stream/);
    assert.equal(events[0].event, 'start');
    assert.equal(events.at(-1).event, 'done');
    assert.deepEqual(
      events
        .filter(event => event.event === 'status')
        .map(event => ({
          schema_version: event.data.schema_version,
          state: event.data.state,
          status: event.data.status
        })),
      [
        {
          schema_version: 'assistant.query_stream_status.v1',
          state: 'classified',
          status: 'ok'
        },
        {
          schema_version: 'assistant.query_stream_status.v1',
          state: 'grounded',
          status: 'ok'
        },
        {
          schema_version: 'assistant.query_stream_status.v1',
          state: 'generated',
          status: 'ok'
        },
        {
          schema_version: 'assistant.query_stream_status.v1',
          state: 'validated',
          status: 'ok'
        },
        {
          schema_version: 'assistant.query_stream_status.v1',
          state: 'completed',
          status: 'ok'
        }
      ]
    );
    assert.equal(
      events
        .filter(event => event.event === 'delta')
        .map(event => event.data.delta)
        .join(''),
      '流式回答完成。'
    );
    assert.equal(events.filter(event => event.event === 'delta').length > 1, true);
    assert.equal(done.schema_version, 'assistant.query_stream_done.v1');
    assert.equal(done.answer.reply, '流式回答完成。');
    assert.equal(done.answer.confidence, undefined);
    assert.equal(done.answer.needs_handoff, true);
    assert.deepEqual(done.answer.handoff, { recommended: true });
  });
});

test('assistant API query-stream replays committed answers through visible delta chunks', async () => {
  const reply = '重放回答也需要保持自然流式输出。';
  const runtime = createRuntimeStub();
  runtime.interactions.reserve = async () => ({
    ok: true,
    replay: true,
    status: 'completed',
    response: {
      schema_version: 'assistant.response.v1',
      request_id: 'req_replay_stream',
      mode: 'answer',
      reply,
      intent: 'general_support',
      model_status: { degraded: false },
      sources: []
    }
  });
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query-stream`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        request_id: 'req_replay_stream',
        idempotency_key: 'idem_replay_stream',
        message: '重放这条回答'
      })
    });
    const events = parseSseEvents(await response.text());
    const deltas = events.filter(event => event.event === 'delta');

    assert.equal(response.status, 200);
    assert.equal(deltas.length > 1, true);
    assert.equal(deltas.map(event => event.data.delta).join(''), reply);
    assert.equal(events.at(-1).event, 'done');
    assert.equal(events.at(-1).data.answer.reply, reply);
  });
});

test('assistant API query-stream paces large committed replies with bounded SSE chunks', async () => {
  const reply = '测'.repeat(120);
  const server = createGatewayServer({
    config: testConfig({
      SSE_REPLY_CHUNK_CHARS: '4',
      SSE_REPLY_CHUNK_DELAY_MS: '5',
      SSE_REPLY_MAX_DELAY_MS: '500'
    }),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async (input, stream = {}) => {
        await stream.onReplyDelta?.(reply);
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          mode: 'answer',
          reply,
          intent: 'docs_qa',
          needs_handoff: false
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const startedAt = Date.now();
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query-stream`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        request_id: 'req_large_stream',
        message: '请返回长回答'
      })
    });
    const raw = await response.text();
    const elapsedMs = Date.now() - startedAt;
    const events = parseSseEvents(raw);
    const deltas = events.filter(event => event.event === 'delta');

    assert.equal(response.status, 200);
    assert.equal(deltas.map(event => event.data.delta).join(''), reply);
    assert.equal(deltas.length > 12, true);
    assert.equal(deltas.length <= 40, true);
    assert.equal(elapsedMs >= 80, true);
    assert.equal(Buffer.byteLength(raw, 'utf8') < 65_536, true);
  });
});

test('assistant API query-stream coalesces a committed reply after single-character candidates', async () => {
  const reply = '测'.repeat(1_000);
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      askAssistant: async (input, stream = {}) => {
        for (const char of reply) {
          await stream.onReplyDelta?.(char);
        }
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          mode: 'answer',
          reply,
          intent: 'docs_qa',
          needs_handoff: false
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/query-stream`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        request_id: 'req_single_character_stream',
        message: '请逐字返回长回答'
      })
    });
    const raw = await response.text();
    const events = parseSseEvents(raw);
    const deltas = events.filter(event => event.event === 'delta');

    assert.equal(response.status, 200);
    assert.equal(deltas.map(event => event.data.delta).join(''), reply);
    assert.equal(deltas.length > 12, true);
    assert.equal(deltas.length <= 256, true);
    assert.equal(Buffer.byteLength(raw, 'utf8') < 65_536, true);
  });
});

test('assistant API query-stream completes with a degraded answer when failure occurs before reply output', async () => {
  let recordedConversation = null;
  let replayResponse = null;
  const runtime = createRuntimeStub();
  runtime.interactions.reserve = async () => replayResponse
    ? {
        ok: true,
        replay: true,
        status: 'failed',
        http_status: recordedConversation.http_status,
        response: replayResponse
      }
    : {
        ok: true,
        reserved: true,
        interactionKey: 'failed-stream',
        token: 'failed-stream-token'
      };
  runtime.interactions.record = async (input) => {
    recordedConversation = input.conversation;
    replayResponse = recordedConversation.public_response;
    return { ok: true, status: 'failed' };
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      async askAssistant() {
        const error = new Error('Private provider host and token detail');
        error.code = 'provider_failed';
        error.statusCode = 503;
        throw error;
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
      postJsonOptions({
        request_id: 'req-provider-failed-before-output',
        idempotency_key: 'idem-provider-failed-before-output',
        message: '订阅状态分别是什么意思？'
      })
    );
    const events = parseSseEvents(await response.text());
    const reply = events
      .filter(event => event.event === 'delta')
      .map(event => event.data.delta)
      .join('');
    const done = events.at(-1);

    assert.equal(response.status, 200);
    assert.equal(events[0].event, 'start');
    assert.equal(events.some(event => event.event === 'status'), true);
    assert.equal(events.some(event => event.event === 'error'), false);
    assert.equal(done.event, 'done');
    assert.match(reply, /当前模型暂时无法生成可靠回答/);
    assert.equal(done.data.answer.reply, reply);
    assert.equal(done.data.answer.mode, 'answer');
    assert.deepEqual(done.data.answer.model_status, {
      degraded: true,
      reason: 'provider_error'
    });
    assert.deepEqual(done.data.answer.handoff, { recommended: true });
    assert.equal(recordedConversation.terminal_status, 'failed');
    assert.equal(recordedConversation.http_status, 200);
    assert.equal(recordedConversation.answer.reply, reply);

    const replay = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
      postJsonOptions({
        request_id: 'req-provider-failed-before-output',
        idempotency_key: 'idem-provider-failed-before-output',
        message: '订阅状态分别是什么意思？'
      })
    );
    const replayEvents = parseSseEvents(await replay.text());
    const replayDone = replayEvents.at(-1);
    assert.equal(replay.status, 200);
    assert.equal(replayDone.event, 'done');
    assert.equal(replayDone.data.answer.schema_version, 'assistant.response.v1');
    assert.equal(replayDone.data.answer.reply, reply);

    const crossEndpointReplay = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-provider-failed-before-output',
        idempotency_key: 'idem-provider-failed-before-output',
        message: '订阅状态分别是什么意思？'
      })
    );
    const crossEndpointBody = await crossEndpointReplay.json();
    assert.equal(crossEndpointReplay.status, 200);
    assert.equal(crossEndpointBody.schema_version, 'assistant.response.v1');
    assert.equal(crossEndpointBody.reply, reply);
  });
});

test('assistant API query-stream releases its reservation when both interaction commits fail', async () => {
  let activeReservation = null;
  let reserveCount = 0;
  let recordCount = 0;
  let releaseCount = 0;
  const runtime = createRuntimeStub();
  runtime.interactions = {
    async reserve() {
      reserveCount += 1;
      if (activeReservation) {
        return { ok: true, in_progress: true, status: 'processing' };
      }
      activeReservation = {
        ok: true,
        reserved: true,
        interactionKey: 'stream-commit-failure',
        token: `stream-commit-failure-${reserveCount}`
      };
      return activeReservation;
    },
    async record() {
      recordCount += 1;
      if (recordCount <= 2) {
        throw Object.assign(new Error('interaction commit unavailable'), {
          code: 'interaction_commit_unavailable'
        });
      }
      return { ok: true, status: 'completed' };
    },
    async release({ reservation }) {
      releaseCount += 1;
      assert.deepEqual(reservation, activeReservation);
      activeReservation = null;
      return { ok: true, released: true };
    }
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: {
      async askAssistant() {
        return {
          reply: 'A safe answer for the customer.',
          intent: 'general_support',
          model_status: { status: 'ready' }
        };
      }
    }
  });

  await withListeningServer(server, async baseUrl => {
    const request = () => postJsonOptions({
      request_id: 'req-stream-commit-failure',
      idempotency_key: 'idem-stream-commit-failure',
      message: 'How can I get help?'
    });
    const first = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
      request()
    );
    const firstEvents = parseSseEvents(await first.text());
    assert.equal(first.status, 200);
    assert.equal(firstEvents.at(-1).event, 'error');
    assert.equal(firstEvents.at(-1).data.error.code, 'interaction_commit_unavailable');
    assert.equal(releaseCount, 1);

    const retry = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
      request()
    );
    const retryEvents = parseSseEvents(await retry.text());
    assert.equal(retry.status, 200);
    assert.equal(retryEvents.at(-1).event, 'done');
    assert.equal(retryEvents.at(-1).data.answer.reply, 'A safe answer for the customer.');
  });

  assert.equal(reserveCount, 2);
  assert.equal(recordCount, 3);
  assert.equal(releaseCount, 1);
});

test('assistant API query-stream hides candidate deltas and completes late failures safely', async () => {
  const failures = [
    {
      statusCode: 400,
      code: 'invalid_stream_request',
      message: 'Visible validation message'
    },
    {
      statusCode: 503,
      code: 'provider_failed',
      message: 'Private provider host and token detail'
    }
  ];

  for (const failure of failures) {
    const ioLogs = [];
    let records = 0;
    let releases = 0;
    const runtime = createRuntimeStub();
    runtime.interactions.record = async (input) => {
      records += 1;
      assert.equal(input.conversation.terminal_status, 'failed');
      return { ok: true, status: 'failed' };
    };
    runtime.interactions.release = async () => {
      releases += 1;
      return { ok: true, released: true };
    };
    const server = createGatewayServer({
      config: testConfig({
        RUN_CONTEXT_IO_DETAIL_ENABLED: 'true'
      }),
      gatewayAuthVerifier: testGatewayAuthVerifier,
      runtime,
      runLogger(line) {
        const value = JSON.parse(line);
        if (value.event === 'assistant_run_io') ioLogs.push(value);
      },
      orchestrator: {
        async askAssistant(_input, stream = {}) {
          await stream.onReplyDelta?.('p'.repeat(96));
          const error = new Error(failure.message);
          error.code = failure.code;
          error.statusCode = failure.statusCode;
          throw error;
        }
      }
    });

    await withListeningServer(server, async (baseUrl) => {
      const response = await fetch(
        `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
        postJsonOptions({
          request_id: `req-${failure.code}`,
          message: 'trigger stream failure'
        })
      );
      const events = parseSseEvents(await response.text());
      const reply = events
        .filter(event => event.event === 'delta')
        .map(event => event.data.delta)
        .join('');
      const done = events.at(-1);

      assert.equal(response.status, 200);
      assert.equal(events[0].event, 'start');
      assert.equal(
        events
          .filter(event => event.event === 'status')
          .at(-1)
          ?.data
          ?.status,
        'failed'
      );
      assert.equal(events.some(event => event.event === 'error'), false);
      assert.equal(done.event, 'done');
      assert.match(reply, /当前模型暂时无法生成可靠回答/);
      assert.doesNotMatch(reply, /^p+$/);
      assert.equal(done.data.answer.reply, reply);
      assert.deepEqual(done.data.answer.model_status, {
        degraded: true,
        reason: 'provider_error'
      });
      assert.equal(records, 1);
      assert.equal(releases, 0);
      const terminalIo = ioLogs
        .filter(item => ['interaction_commit', 'response_write'].includes(item.operation));
      assert.deepEqual(terminalIo.map(item => item.operation), [
        'interaction_commit',
        'response_write'
      ]);
      assert.ok(terminalIo.every(item => item.status === 'ok'));
      assert.equal(new Set(terminalIo.map(item => item.request_id)).size, 1);
      assert.equal(terminalIo[0]?.request_id, `req-${failure.code}`);
    });
  }
});

test('assistant API query-stream publishes only the validated terminal reply', async () => {
  let recordedEventType = '';
  const runLogs = [];
  const runtime = createRuntimeStub();
  runtime.interactions.record = async (input) => {
    recordedEventType = input.event.event.event_type;
    return { ok: true, status: 'completed' };
  };
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    runLogger(line) {
      runLogs.push(JSON.parse(line));
    },
    orchestrator: {
      async askAssistant(input, stream = {}) {
        await stream.onReplyDelta?.('provider reply');
        return {
          schema_version: 'assistant.response.v1',
          request_id: input.request_id,
          mode: 'answer',
          reply: 'backend replacement',
          intent: 'general_support',
          needs_handoff: false
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query-stream`,
      postJsonOptions({
        request_id: 'req-stream-terminal-mismatch',
        message: 'trigger terminal mismatch'
      })
    );
    const events = parseSseEvents(await response.text());
    const reply = events
      .filter(event => event.event === 'delta')
      .map(event => event.data.delta)
      .join('');

    assert.equal(response.status, 200);
    assert.equal(reply, 'backend replacement');
    assert.deepEqual(
      events
        .filter(event => event.event === 'status')
        .map(event => event.data.state),
      ['classified', 'grounded', 'generated', 'validated', 'completed']
    );
    assert.equal(events.some(event => event.event === 'error'), false);
    assert.equal(events.at(-1).event, 'done');
    assert.equal(events.at(-1).data.answer.reply, reply);
    assert.equal(recordedEventType, 'assistant.response.completed');
    assert.deepEqual(runLogs.map((item) => item.step), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(runLogs.map((item) => item.status), Array(8).fill('ok'));
  });
});

test('public answer projection normalizes model degradation and source kinds safely', async () => {
  let calls = 0;
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      async askAssistant(input) {
        calls += 1;
        if (calls === 1) {
          return {
            request_id: input.request_id,
            reply: 'source projection one',
            model_status: {
              degraded: true,
              reason: 'timeout'
            },
            citations: [
              { id: 'home', title: 'Docs home', source: 'knowledge', citation_allowed: true, url: 'https://docs.example.com' },
              { id: 'relative', title: 'Relative guide', source: 'knowledge', url: '/docs/sample-service/assistant/page-guidance' },
              {
                id: 'docs',
                title: 'Official docs',
                source: 'product-documentation',
                citation_allowed: true,
                url: 'https://docs.example.com/api-reference/endpoint/create-refund#request'
              },
              { id: 'skill', title: 'Skill guide', source: 'support-workflows', url: 'https://github.com/sample-service/support-workflows' },
              { id: 'page', title: 'Current page', source: 'page_context', url: 'https://dashboard.example.com/docs/internal' },
              { id: 'tool', title: 'Billing lookup', source: 'billing.tool' }
            ]
          };
        }
        return {
          request_id: input.request_id,
          ...(calls === 2
            ? {
                reply: 'source projection two',
                model_status: {
                  degraded: true,
                  reason: 'private-provider-host'
                },
                needs_handoff: true,
                evidence: [
                  null,
                  { title: '   ', source: 'knowledge' },
                  { title: 'Knowledge item', source: 'knowledge', url: '/docs/local' },
                  { title: 'Other public item', source: 'knowledge', url: 'https://example.com/docs' },
                  { title: 'Localhost item', source: 'knowledge', url: 'http://localhost/private' },
                  { title: 'Malformed item', source: 'knowledge', url: 'https://[invalid' },
                  { title: 'Unsupported URL', source: 'knowledge', url: 'ftp://example.com/file' }
                ]
              }
            : {
                reply: 'source projection three',
                citations: [{
                  id: 'malformed-percent',
                  citation_allowed: true,
                  url: 'https://docs.example.com/%E0%A4%A'
                }]
              })
        };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const first = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-source-one',
        message: 'source one'
      })
    );
    const firstBody = await first.json();
    assert.deepEqual(firstBody.model_status, {
      degraded: true,
      reason: 'timeout'
    });
    assert.deepEqual(firstBody.sources, [
      {
        id: 'home',
        title: 'Docs home',
        label: 'Documentation',
        kind: 'knowledge',
        url: 'https://docs.example.com/'
      },
      {
        id: 'docs',
        title: 'Official docs',
        label: 'Documentation',
        kind: 'knowledge',
        url: 'https://docs.example.com/api-reference/endpoint/create-refund#request'
      }
    ]);

    const second = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-source-two',
        message: 'source two'
      })
    );
    const secondBody = await second.json();
    assert.deepEqual(secondBody.model_status, {
      degraded: true,
      reason: 'provider_error'
    });
    assert.deepEqual(secondBody.sources, []);
    assert.deepEqual(secondBody.handoff, { recommended: true });

    const third = await fetch(
      `${baseUrl}${apiPrefix}/v1/assistant/query`,
      postJsonOptions({
        request_id: 'req-source-three',
        message: 'source three'
      })
    );
    const thirdBody = await third.json();
    assert.equal(third.status, 200);
    assert.deepEqual(thirdBody.sources, [{
      id: 'malformed-percent',
      title: 'Documentation',
      label: 'Documentation',
      kind: 'knowledge',
      url: 'https://docs.example.com/%E0%A4%A'
    }]);
  });
});

test('assistant API context-cards records a safe audit event for rejected authentication', async () => {
  const logs = [];
  const server = createGatewayServer({
    config: testConfig(),
    runtime: createRuntimeStub(),
    runLogger(line) {
      logs.push(JSON.parse(line));
    },
    orchestrator: {
      suggestContextCards: async () => assert.fail('unauthenticated request reached context cards')
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/context-cards`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page_context: { visible_text: 'private-context-not-to-log' } })
    });

    assert.equal(response.status, 401);
  });

  assert.deepEqual(logs, [{
    event: 'gateway_auth_rejected',
    route: '/assistant/context-cards',
    status: 401,
    reason: 'gateway_login_headers_missing'
  }]);
  assert.doesNotMatch(JSON.stringify(logs), /private-context-not-to-log|Authorization|ClientID/u);
});

test('assistant API context-cards returns only public card fields', async () => {
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      suggestContextCards: async () => ({
        schema_version: 'assistant.context_cards.v1',
        request_id: 'req_cards',
        cards: [
          {
            id: 'go-live-next-step',
            label: '下一步',
            question: '我现在要干什么？',
            intent: 'page_guidance',
            priority: 99,
            reasons: ['internal ranking'],
            evidence: [{ source: 'internal' }],
            action: {
              type: 'ask_assistant',
              label: '下一步',
              question: '我现在要干什么？'
            }
          }
        ],
        context_audit: { hidden: true }
      })
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/context-cards`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({
        page_context: { title: 'Dashboard' }
      })
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body, {
      schema_version: 'assistant.context_cards.v1',
      request_id: 'req_cards',
      cards: [
        {
          id: 'go-live-next-step',
          label: '下一步',
          question: '我现在要干什么？',
          intent: 'general_support',
          action: {
            type: 'ask_assistant',
            label: '下一步',
            question: '我现在要干什么？'
          }
        }
      ]
    });
  });
});

test('assistant API preserves a generated UUID as the context-card correlation ID', async () => {
  let generatedRequestId;
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      suggestContextCards: async (input) => {
        generatedRequestId = input.request_id;
        return { request_id: input.request_id, cards: [] };
      }
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/context-cards`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ page_context: { title: 'Dashboard' } })
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.match(generatedRequestId, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu);
    assert.equal(body.request_id, generatedRequestId);
  });
});

test('assistant API sanitizes and bounds every replacement context-card string', async () => {
  const secret = ['sk', 'live', 'context_card_secret_123456'].join('_');
  const email = 'context-card-customer@example.com';
  const oversized = 'q'.repeat(2_000);
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime: createRuntimeStub(),
    orchestrator: {
      suggestContextCards: async () => ({
        schema_version: `unsafe-${secret}`,
        request_id: `request-${email}-${secret}-${oversized}`,
        cards: [{
          id: `card-${secret}-${oversized}`,
          label: `Support for ${email} ${secret} ${oversized}`,
          question: `Help this customer: ${email}; token ${secret}. ${oversized}`,
          action: {
            label: `Open ${email} ${secret} ${oversized}`,
            question: `Ask about ${email} ${secret} ${oversized}`
          }
        }]
      })
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/context-cards`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ page_context: { title: 'Dashboard' } })
    });
    const body = await response.json();
    const [card] = body.cards;

    assert.equal(response.status, 200);
    assert.equal(JSON.stringify(body).includes(email), false);
    assert.equal(JSON.stringify(body).includes(secret), false);
    assert.equal(body.schema_version, 'assistant.context_cards.v1');
    assert.equal(body.request_id, null);
    assert.ok(card.id.length <= 120);
    assert.ok(card.label.length <= 120);
    assert.ok(card.question.length <= 500);
    assert.ok(card.action.label.length <= 120);
    assert.ok(card.action.question.length <= 500);
    assert.match(card.label, /\[redacted\]/u);
  });
});

test('assistant API sanitizes and bounds adapter-provided conversation text', async () => {
  const githubToken = ['ghp', '0123456789abcdefghijklmnopqrstuv'].join('_');
  const email = 'private-customer@example.com';
  const oversized = 'x'.repeat(6_000);
  const runtime = createRuntimeStub();
  runtime.conversations.list = async () => ({
    request_id: 'req-safe-list',
    schema_version: email,
    conversations: [{
      conversation_id: 'conv-safe',
      created_at: email,
      title: `Customer ${email} token ${githubToken} ${oversized}`,
      summary: `Summary ${email} ${oversized}`,
      question: `Question ${email} ${githubToken} ${oversized}`,
      answer_preview: `Preview ${email} ${githubToken} ${oversized}`,
      page: { title: `Page ${email} ${oversized}` }
    }],
    pagination: {
      limit: 1,
      returned: 1,
      has_more: true,
      next_cursor: githubToken
    }
  });
  runtime.conversations.get = async () => ({
    request_id: 'req-safe-detail',
    schema_version: email,
    conversation_id: 'conv-safe',
    pagination: {
      limit: 1,
      returned: 1,
      has_more: true,
      next_cursor: githubToken
    },
    turns: [{
      received_at: email,
      question: `Question ${email} ${githubToken} ${oversized}`,
      answer: `Answer ${email} ${githubToken} ${oversized}`,
      page_context: { visible_section: `Section ${email} ${oversized}` },
      identity_scope: resolvedIdentity()
    }]
  });
  const server = createGatewayServer({
    config: testConfig(),
    gatewayAuthVerifier: testGatewayAuthVerifier,
    runtime,
    orchestrator: { askAssistant: async () => assert.fail('history route reached orchestration') }
  });

  await withListeningServer(server, async (baseUrl) => {
    const list = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/conversations`, {
      headers: sessionHeaders()
    });
    const detail = await fetch(`${baseUrl}${apiPrefix}/v1/assistant/conversations/conv-safe`, {
      headers: sessionHeaders()
    });
    const listBody = await list.json();
    const detailBody = await detail.json();
    const serialized = JSON.stringify({ listBody, detailBody });

    assert.equal(list.status, 200);
    assert.equal(detail.status, 200);
    assert.equal(serialized.includes(email), false);
    assert.equal(serialized.includes(githubToken), false);
    assert.equal(listBody.schema_version, 'assistant.conversations.list.v2');
    assert.equal(detailBody.schema_version, 'assistant.conversation.detail.v1');
    assert.equal(listBody.pagination.next_cursor, null);
    assert.equal(detailBody.pagination.next_cursor, null);
    assert.notEqual(listBody.conversations[0].created_at, email);
    assert.notEqual(detailBody.turns[0].received_at, email);
    assert.ok(listBody.conversations[0].title.length <= 180);
    assert.ok(listBody.conversations[0].summary.length <= 320);
    assert.ok(listBody.conversations[0].question.length <= 4_000);
    assert.ok(detailBody.turns[0].question.length <= 4_000);
    assert.ok(detailBody.turns[0].answer.length <= 4_000);
  });
});

function createGatewayServer(options = {}) {
  const identityResolver = async () => resolvedIdentity();
  identityResolver.assertReady = async () => {};
  return createGatewayServerRuntime({
    identityResolver,
    ...options
  });
}

function testConfig(env = {}) {
  return loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local',
    NODE_ENV: 'production',
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    DYNAMODB_RUNTIME_TABLE: 'fixture-runtime-table',
    DYNAMODB_RETENTION_DAYS: '30',
    AWS_REGION: 'us-west-2',
    LLM_API_KEY: 'fixture-model-key',
    KNOWLEDGE_PATH: '/tmp/customer-support-server-test-knowledge.json',
    SSE_REPLY_CHUNK_DELAY_MS: '0',
    SSE_REPLY_MAX_DELAY_MS: '0',
    ...env
  });
}

function createRuntimeStub() {
  return {
    runs: {
      configure: async () => ({ ok: true }),
      ready: async () => ({ ok: true })
    },
    conversations: {
      recordTurn: async () => ({ ok: true })
    },
    events: {
      record: async () => ({ accepted: 1 })
    },
    interactions: {
      reserve: async () => ({
        ok: true,
        reserved: true,
        interactionKey: 'runtime-stub-interaction',
        token: 'runtime-stub-token'
      }),
      record: async () => ({ ok: true, reused: false }),
      release: async () => ({ ok: true, released: true })
    }
  };
}

function postJsonOptions(value = {}) {
  return {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...sessionHeaders()
    },
    body: JSON.stringify(value)
  };
}

function sessionHeaders() {
  return {
    authorization: 'Bearer dashboard-access-token',
    clientid: 'dashboard-client-id'
  };
}

async function testGatewayAuthVerifier({ headers = {} } = {}) {
  const authorization = String(headers.authorization || '');
  const clientId = String(headers.clientid || headers['client-id'] || '');
  if (!authorization || !clientId) {
    return {
      ok: false,
      statusCode: 401,
      reason: 'gateway_login_headers_missing',
      message: 'Authorization and ClientID are required.'
    };
  }
  return {
    ok: true,
    authContext: {
      ...resolvedIdentity(),
      scoped: true,
      source: 'identity_provider'
    },
    reason: 'identity_provider_resolved'
  };
}

function resolvedIdentity() {
  return {
    schema_version: 'assistant.identity_scope.v2',
    tenant_id: 'tenant_example',
    account_id: 'acct_live',
    user_id: 'user_10001',
    roles: ['account_admin'],
    scopes: ['assistant:query'],
    scoped: true,
    source: 'identity_provider'
  };
}

function spoofedScope() {
  return {
    tenant_id: 'tnt_spoof',
    account_id: 'acct_spoof',
    user_id: 'user_spoof',
    scoped: true
  };
}

async function withListeningServer(server, fn) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function parseSseEvents(raw) {
  return String(raw || '')
    .split('\n\n')
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => {
      const event = block.match(/^event: (.+)$/m)?.[1] || 'message';
      const data = block.match(/^data: (.+)$/m)?.[1] || '{}';
      return { event, data: JSON.parse(data) };
    });
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function waitFor(predicate, {
  intervalMs = 5,
  timeoutMs = 1_000
} = {}) {
  const expiresAt = Date.now() + timeoutMs;
  while (Date.now() <= expiresAt) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, intervalMs));
  }
  assert.fail('condition was not met before timeout');
}
