import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {
  assertRuntimeConfigReady,
  createGatewayServer,
  startGatewayServer
} from '../src/server.mjs';
import { loadConfig } from '../src/config.mjs';

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');

test('production customer-support-agent without a runtime table stays live but not ready', async () => {
  const config = productionConfig({
    DYNAMODB_RUNTIME_TABLE: ''
  });
  const server = createGatewayServer({
    config,
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const live = await fetch(`${baseUrl}/livez`);
    assert.equal(live.status, 200);

    const health = await fetch(`${baseUrl}/health`);
    const healthBody = await health.json();
    assert.equal(health.status, 503);
    assert.equal(healthBody.error, 'dynamodb_runtime_table_not_configured');

    const query = await fetch(`${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ message: 'Is the runtime ready?' })
    });
    const queryBody = await query.json();
    assert.equal(query.status, 503);
    assert.equal(queryBody.error, 'dynamodb_runtime_table_not_configured');
  });
});

test('missing production runtime table prevents Nacos registration', async () => {
  const runtime = createRuntimeStub();
  let configureCalls = 0;
  let nacosClientCalls = 0;
  let registerCalls = 0;
  runtime.runs.configure = async () => {
    configureCalls += 1;
    const error = new Error('dynamodb_runtime_table_not_found');
    error.code = 'dynamodb_runtime_table_not_found';
    error.statusCode = 503;
    throw error;
  };
  const server = startGatewayServer({
    config: productionConfig({
      PORT: '0',
      NACOS_ENABLED: 'true',
      NACOS_SERVER_ADDR: '127.0.0.1:8848',
      NACOS_NAMESPACE: 'test',
      NACOS_IP: '127.0.0.1',
      NACOS_RETRY_INITIAL_MS: '10',
      NACOS_RETRY_MAX_MS: '10'
    }),
    identityResolver: fixtureIdentityResolver,
    runtime,
    installSignalHandlers: false,
    logger: quietLogger(),
    nacosClientFactory: () => {
      nacosClientCalls += 1;
      return {
        ready: async () => {},
        registerInstance: async () => {
          registerCalls += 1;
        },
        deregisterInstance: async () => {},
        close: async () => {}
      };
    }
  });

  try {
    await waitFor(() => server.listening && configureCalls > 0);
    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/readyz`);
    assert.equal(response.status, 503);
    assert.equal(nacosClientCalls, 0);
    assert.equal(registerCalls, 0);
  } finally {
    await closeStartedServer(server);
  }
});

test('knowledge warmup is cached across readiness probes', async () => {
  const runtime = createRuntimeStub();
  let warmupCalls = 0;
  runtime.knowledge = {
    async warmup() {
      warmupCalls += 1;
      return {
        ok: true,
        source_count: 4,
        mounted_skill_count: 2
      };
    }
  };
  const server = createGatewayServer({
    config: productionConfig(),
    identityResolver: fixtureIdentityResolver,
    runtime,
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/health`);
    const readiness = await fetch(`${baseUrl}/readyz`);

    assert.equal(health.status, 200);
    assert.equal(readiness.status, 200);
    assert.equal(warmupCalls, 1);
  });
});

test('failed knowledge warmup blocks readiness and prevents Nacos startup', async () => {
  const runtime = createRuntimeStub();
  const warnings = [];
  let warmupCalls = 0;
  let nacosStarts = 0;
  runtime.knowledge = {
    async warmup() {
      warmupCalls += 1;
      const error = new Error('knowledge_source_missing');
      error.code = 'knowledge_source_missing';
      error.statusCode = 503;
      throw error;
    }
  };
  const server = startGatewayServer({
    config: productionConfig({
      PORT: '0',
      NACOS_ENABLED: 'true'
    }),
    identityResolver: fixtureIdentityResolver,
    runtime,
    configureRunStore: false,
    installSignalHandlers: false,
    logger: {
      log() {},
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    },
    nacosRegistrar: {
      async start() {
        nacosStarts += 1;
      },
      async stop() {
        return { ok: true };
      },
      assertReady() {}
    }
  });

  try {
    await waitFor(() => server.listening && Boolean(server.nacosRegistrationStart));
    await assert.rejects(
      () => server.startupKnowledgeReadiness,
      error => error.code === 'knowledge_source_missing'
    );
    await server.nacosRegistrationStart;
    const address = server.address();
    const readiness = await fetch(`http://127.0.0.1:${address.port}/readyz`);

    assert.equal(readiness.status, 503);
    assert.equal(warmupCalls, 1);
    assert.equal(nacosStarts, 0);
    assert.equal(warnings.some((item) => (
      item.event === 'gateway_startup_knowledge_readiness_blocked'
        && item.detail.code === 'knowledge_source_missing'
    )), true);
    assert.equal(warnings.some((item) => (
      item.event === 'nacos_registration_blocked'
        && item.detail.code === 'knowledge_source_missing'
    )), true);
  } finally {
    await closeStartedServer(server);
  }
});

test('missing identity resolver prevents readiness and Nacos registration', async () => {
  let nacosClientCalls = 0;
  let registerCalls = 0;
  const server = startGatewayServer({
    config: productionConfig({
      PORT: '0',
      NACOS_ENABLED: 'true',
      NACOS_SERVER_ADDR: '127.0.0.1:8848',
      NACOS_NAMESPACE: 'test',
      NACOS_IP: '127.0.0.1',
      NACOS_RETRY_INITIAL_MS: '10',
      NACOS_RETRY_MAX_MS: '10'
    }),
    runtime: createRuntimeStub(),
    configureRunStore: false,
    installSignalHandlers: false,
    logger: quietLogger(),
    nacosClientFactory: () => {
      nacosClientCalls += 1;
      return {
        ready: async () => {},
        registerInstance: async () => {
          registerCalls += 1;
        },
        deregisterInstance: async () => {},
        close: async () => {}
      };
    }
  });

  try {
    await waitFor(() => server.listening && server.nacosRegistration.status.attempts > 0);
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const health = await fetch(`${baseUrl}/health`);
    const readiness = await fetch(`${baseUrl}/readyz`);

    assert.equal(health.status, 503);
    assert.equal((await health.json()).error, 'identity_resolver_not_configured');
    assert.equal(readiness.status, 503);
    assert.equal(nacosClientCalls, 0);
    assert.equal(registerCalls, 0);
  } finally {
    await closeStartedServer(server);
  }
});

test('runtime and identity resolver readiness allow Nacos registration', async () => {
  let registerCalls = 0;
  const server = startGatewayServer({
    config: productionConfig({
      PORT: '0',
      NACOS_ENABLED: 'true',
      NACOS_SERVER_ADDR: '127.0.0.1:8848',
      NACOS_NAMESPACE: 'test',
      NACOS_IP: '127.0.0.1'
    }),
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false,
    installSignalHandlers: false,
    logger: quietLogger(),
    nacosClientFactory: () => ({
      ready: async () => {},
      registerInstance: async () => {
        registerCalls += 1;
      },
      deregisterInstance: async () => {},
      close: async () => {}
    })
  });

  try {
    await waitFor(() => server.listening && registerCalls === 1);
    const address = server.address();
    const readiness = await fetch(`http://127.0.0.1:${address.port}/readyz`);

    assert.equal(readiness.status, 200);
    assert.equal(server.nacosRegistration.status.registered, true);
    assert.equal(server.nacosRegistration.status.healthy, true);
  } finally {
    await closeStartedServer(server);
  }
});

test('production customer-support-agent starts without HMAC or replay configuration', async () => {
  const server = createGatewayServer({
    config: productionConfig(),
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
  });
});

test('production customer-support-agent without a model key stays live but not ready', async () => {
  const server = createGatewayServer({
    config: productionConfig({
      LLM_API_KEY: '',
      CODEX_API_KEY: ''
    }),
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const live = await fetch(`${baseUrl}/livez`);
    assert.equal(live.status, 200);

    const health = await fetch(`${baseUrl}/health`);
    const healthBody = await health.json();
    assert.equal(health.status, 503);
    assert.equal(healthBody.error, 'model_api_key_not_configured');

    const readiness = await fetch(`${baseUrl}/readyz`);
    const readinessBody = await readiness.json();
    assert.equal(readiness.status, 503);
    assert.equal(readinessBody.status, 'DOWN');
    assert.equal('error' in readinessBody, false);

    const query = await fetch(`${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ message: 'Is the model ready?' })
    });
    const queryBody = await query.json();
    assert.equal(query.status, 503);
    assert.equal(queryBody.error, 'model_api_key_not_configured');
  });
});

test('production readiness validates the selected Anthropic provider credential', () => {
  assert.throws(
    () => assertRuntimeConfigReady(productionConfig({
      AGENT_MODEL_PROVIDER: 'anthropic-compatible',
      ANTHROPIC_BASE_URL: 'https://api.anthropic.example',
      ANTHROPIC_API_KEY: '',
      LLM_API_KEY: 'unrelated-openai-key'
    })),
    error => error.code === 'anthropic_api_key_not_configured'
  );

  assert.doesNotThrow(() => assertRuntimeConfigReady(productionConfig({
    AGENT_MODEL_PROVIDER: 'anthropic-compatible',
    ANTHROPIC_BASE_URL: 'http://127.0.0.1:15721',
    ANTHROPIC_API_KEY: '',
    LLM_API_KEY: ''
  })));
});

test('production readiness rejects an unknown model provider instead of degrading silently', () => {
  assert.throws(
    () => assertRuntimeConfigReady(productionConfig({
      AGENT_MODEL_PROVIDER: 'typo-provider'
    })),
    error => error.code === 'model_provider_not_supported'
  );
});

test('local demo gateway binds only to loopback', async () => {
  const server = startGatewayServer({
    config: loadConfig({
      PORT: '0',
      NODE_ENV: 'development',
      AGENT_LOCAL_DEMO_ENABLED: 'true',
      AGENT_MODEL_PROVIDER: 'local-knowledge',
      AGENT_PACKAGE_ROOT: repositoryRoot,
      WORKSPACE_ROOT: repositoryRoot
    }),
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false,
    installSignalHandlers: false,
    logger: quietLogger()
  });

  try {
    await waitFor(() => server.listening);
    assert.equal(server.address().address, '127.0.0.1');
  } finally {
    await closeStartedServer(server);
  }
});

test('production readiness fails closed when the cached model canary fails', async () => {
  const runtime = createRuntimeStub();
  let canaryCalls = 0;
  let canaryPromise = null;
  runtime.model = {
    ready() {
      if (!canaryPromise) {
        canaryCalls += 1;
        canaryPromise = Promise.reject(Object.assign(new Error('llm_http_400'), {
          code: 'llm_http_400',
          statusCode: 503
        }));
      }
      return canaryPromise;
    }
  };
  const server = createGatewayServer({
    config: productionConfig(),
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime,
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const first = await fetch(`${baseUrl}/health`);
    const second = await fetch(`${baseUrl}/readyz`);

    assert.equal(first.status, 503);
    assert.equal((await first.json()).error, 'llm_http_400');
    assert.equal(second.status, 503);
    assert.equal(canaryCalls, 1);
  });
});

test('startup caches one failed model canary without blocking business routes', async () => {
  const runtime = createRuntimeStub();
  let canaryCalls = 0;
  let modelCalls = 0;
  runtime.model = {
    async ready() {
      canaryCalls += 1;
      const error = new Error('llm_http_400');
      error.code = 'llm_http_400';
      error.statusCode = 503;
      throw error;
    },
    async generateAnswer() {
      modelCalls += 1;
      const error = new Error('provider_unavailable');
      error.code = 'provider_unavailable';
      throw error;
    }
  };
  runtime.knowledge = {
    async retrieve() {
      return [];
    }
  };
  runtime.tools = {
    async loadBillingContext() {
      return {
        source: 'account-data-not-connected',
        customer: { verified: false },
        subscriptions: [],
        transactions: [],
        invoices: []
      };
    },
    async validateClinkSupportInput() {
      return [];
    }
  };
  runtime.contextCards = {
    async select() {
      return {
        schema_version: 'assistant.context_cards.v1',
        cards: []
      };
    }
  };
  const server = startGatewayServer({
    config: productionConfig({
      PORT: '0',
      NACOS_ENABLED: 'false'
    }),
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime,
    configureRunStore: false,
    installSignalHandlers: false,
    logger: quietLogger()
  });

  try {
    await waitFor(() => server.listening && Boolean(server.startupModelReadiness));
    await server.startupModelReadiness;
    const address = server.address();
    const baseUrl = `http://127.0.0.1:${address.port}`;

    assert.equal(server.listening, true);
    assert.equal(canaryCalls, 1);

    const firstReady = await fetch(`${baseUrl}/readyz`);
    const secondReady = await fetch(`${baseUrl}/readyz`);
    assert.equal(firstReady.status, 503);
    assert.equal(secondReady.status, 503);
    assert.equal(canaryCalls, 1);

    const cards = await fetch(
      `${baseUrl}/prod-api/customer-support-agent/v1/assistant/context-cards`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...sessionHeaders()
        },
        body: JSON.stringify({
          page_context: {
            title: 'Developers'
          }
        })
      }
    );
    assert.equal(cards.status, 200);

    const query = await fetch(
      `${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...sessionHeaders()
        },
        body: JSON.stringify({
          request_id: 'req_failed_startup_canary',
          message: 'Webhook 是什么？'
        })
      }
    );
    const queryBody = await query.json();
    assert.equal(query.status, 200);
    assert.equal(queryBody.model_status.degraded, true);
    assert.equal(modelCalls, 1);
    assert.equal(canaryCalls, 1);
  } finally {
    await closeStartedServer(server);
  }
});

test('production readiness does not depend on an unconfirmed identity adapter URL', async () => {
  const server = createGatewayServer({
    config: productionConfig(),
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const live = await fetch(`${baseUrl}/livez`);
    assert.equal(live.status, 200);

    const health = await fetch(`${baseUrl}/health`);
    const readiness = await fetch(`${baseUrl}/readyz`);
    assert.equal(health.status, 200);
    assert.equal(readiness.status, 200);
  });
});

test('production readiness and assistant requests fail closed when no identity resolver is wired', async () => {
  const server = createGatewayServer({
    config: productionConfig(),
    runtime: createRuntimeStub(),
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const live = await fetch(`${baseUrl}/livez`);
    const health = await fetch(`${baseUrl}/health`);
    const readiness = await fetch(`${baseUrl}/readyz`);
    assert.equal(live.status, 200);
    assert.equal(health.status, 503);
    assert.equal((await health.json()).error, 'identity_resolver_not_configured');
    assert.equal(readiness.status, 503);

    const response = await fetch(`${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ message: 'Resolve my company identity.' })
    });

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      ok: false,
      error: {
        code: 'identity_unavailable',
        message: 'Company identity is temporarily unavailable.'
      }
    });
  });
});

test('production startup wires company identity and feature access resolvers from the explicit base URL', async () => {
  const identityService = createIdentityFixtureServer();
  await listen(identityService);
  const identityAddress = identityService.address();
  const identityBaseUrl = `http://127.0.0.1:${identityAddress.port}`;
  const calls = [];
  identityService.on('request', (req) => {
    calls.push({
      url: req.url,
      authorization: req.headers.authorization,
      clientId: req.headers.clientid
    });
  });

  const server = createGatewayServer({
    config: productionConfig({
      COMPANY_IDENTITY_BASE_URL: identityBaseUrl
    }),
    runtime: createRuntimeStub(),
    configureRunStore: false,
    orchestrator: {
      askAssistant: async () => ({
        schema_version: 'assistant.response.v1',
        request_id: 'req_identity_env',
        mode: 'answer',
        reply: 'Trusted identity accepted.',
        intent: 'assistant_help',
        confidence: 0.9,
        citations: []
      })
    }
  });

  try {
    await withListeningServer(server, async (baseUrl) => {
      const health = await fetch(`${baseUrl}/health`);
      assert.equal(health.status, 200);

      const response = await fetch(`${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...sessionHeaders()
        },
        body: JSON.stringify({ message: 'Can the gateway call the agent?' })
      });

      assert.equal(response.status, 200);
      assert.deepEqual(
        calls.map((call) => call.url).sort(),
        [
          '/platform/customer-support-agent/enabled',
          '/platform/merchant-auth/dynamic/current',
          '/platform/user/getInfo'
        ]
      );
      for (const call of calls) {
        assert.equal(call.authorization, 'Bearer fixture-access-token');
        assert.equal(call.clientId, 'fixture-client-id');
      }
    });
  } finally {
    await closeHttpServer(identityService);
  }
});

test('production customer-support-agent without an explicit DynamoDB region stays live but not ready', async () => {
  const server = createGatewayServer({
    config: productionConfig({
      DYNAMODB_REGION: '',
      AWS_REGION: '',
      AWS_DEFAULT_REGION: ''
    }),
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false
  });

  await withListeningServer(server, async (baseUrl) => {
    const live = await fetch(`${baseUrl}/livez`);
    assert.equal(live.status, 200);

    const health = await fetch(`${baseUrl}/health`);
    const healthBody = await health.json();
    assert.equal(health.status, 503);
    assert.equal(healthBody.error, 'dynamodb_region_not_configured');

    const readiness = await fetch(`${baseUrl}/readyz`);
    const readinessBody = await readiness.json();
    assert.equal(readiness.status, 503);
    assert.equal(readinessBody.status, 'DOWN');
    assert.equal('error' in readinessBody, false);

    const query = await fetch(`${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ message: 'Is the DynamoDB region ready?' })
    });
    const queryBody = await query.json();
    assert.equal(query.status, 503);
    assert.equal(queryBody.error, 'dynamodb_region_not_configured');
  });
});

test('health rechecks runtime readiness after initial configuration', async () => {
  const runtime = createRuntimeStub();
  let configureCalls = 0;
  let readyCalls = 0;
  let readyError = null;
  runtime.runs.configure = async () => {
    configureCalls += 1;
    return { source: 'fixture-runtime' };
  };
  runtime.runs.ready = async () => {
    readyCalls += 1;
    if (readyError) throw readyError;
    return { persistence_probe: 'ok' };
  };
  const server = createGatewayServer({
    config: productionConfig(),
    identityResolver: fixtureIdentityResolver,
    runtime
  });

  await withListeningServer(server, async (baseUrl) => {
    const first = await fetch(`${baseUrl}/health`);
    assert.equal(first.status, 200);

    readyError = Object.assign(new Error('dynamodb_runtime_table_error'), {
      code: 'dynamodb_runtime_table_error'
    });
    const second = await fetch(`${baseUrl}/health`);
    const secondBody = await second.json();
    assert.equal(second.status, 503);
    assert.equal(secondBody.error, 'dynamodb_runtime_table_error');

    readyError = null;
    const third = await fetch(`${baseUrl}/health`);
    assert.equal(third.status, 200);
  });

  assert.equal(configureCalls, 1);
  assert.equal(readyCalls, 3);
});

test('health retries runtime configuration after a transient first failure', async () => {
  const runtime = createRuntimeStub();
  let configureCalls = 0;
  runtime.runs.configure = async () => {
    configureCalls += 1;
    if (configureCalls === 1) {
      const error = new Error('dynamodb_runtime_table_not_ready');
      error.code = 'dynamodb_runtime_table_not_ready';
      throw error;
    }
    return { source: 'fixture-runtime' };
  };
  const server = createGatewayServer({
    config: productionConfig(),
    identityResolver: fixtureIdentityResolver,
    runtime
  });

  await withListeningServer(server, async (baseUrl) => {
    const first = await fetch(`${baseUrl}/health`);
    const firstBody = await first.json();
    assert.equal(first.status, 503);
    assert.equal(firstBody.error, 'dynamodb_runtime_table_not_ready');

    const second = await fetch(`${baseUrl}/health`);
    assert.equal(second.status, 200);
  });

  assert.equal(configureCalls, 2);
});

test('customer-support-agent accepts an existing gateway session', async () => {
  const server = createGatewayServer({
    config: productionConfig(),
    gatewayAuthVerifier: fixtureGatewayAuthVerifier,
    identityResolver: fixtureIdentityResolver,
    runtime: createRuntimeStub(),
    configureRunStore: false,
    orchestrator: {
      askAssistant: async () => ({
        schema_version: 'assistant.response.v1',
        request_id: 'req_identity_headers',
        mode: 'answer',
        reply: 'Trusted identity accepted.',
        intent: 'assistant_help',
        confidence: 0.9,
        needs_handoff: false,
        citations: []
      })
    }
  });

  await withListeningServer(server, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/prod-api/customer-support-agent/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...sessionHeaders()
      },
      body: JSON.stringify({ message: 'Can the gateway call the agent?' })
    });

    assert.equal(response.status, 200);
  });
});

async function fixtureIdentityResolver() {
  return resolvedIdentity();
}

function resolvedIdentity() {
  return {
    schema_version: 'assistant.identity_scope.v1',
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_live',
    person_id: 'person_10001',
    roles: ['merchant_admin'],
    scopes: ['assistant:query'],
    scoped: true,
    source: 'company_identity_services'
  };
}

function productionConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'production',
    WORKSPACE_ROOT: repositoryRoot,
    AGENT_PACKAGE_ROOT: repositoryRoot,
    AGENT_ENGINE: 'local',
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_API_KEY: 'fixture-model-key',
    DYNAMODB_RUNTIME_TABLE: 'fixture-assistant-runtime',
    AWS_REGION: 'us-west-2',
    ...overrides
  });
}

function sessionHeaders() {
  return {
    authorization: 'Bearer fixture-access-token',
    clientid: 'fixture-client-id'
  };
}

async function fixtureGatewayAuthVerifier({ headers = {} } = {}) {
  const authorization = String(headers.authorization || '');
  const clientId = String(headers.clientid || headers['client-id'] || '');
  if (!authorization || !clientId) {
    return {
      ok: false,
      statusCode: 401,
      reason: 'company_gateway_login_headers_missing',
      message: 'Authorization and ClientID are required.'
    };
  }
  return {
    ok: true,
    authContext: resolvedIdentity()
  };
}

function createRuntimeStub() {
  return {
    describe: () => ({ schema_version: 'assistant.runtime.v1', runtime: [] }),
    events: {
      record: () => ({ ok: true }),
      list: () => ({ events: [] })
    },
    interactions: {
      reserve: async () => ({
        ok: true,
        reserved: true,
        interactionKey: 'runtime-readiness-fixture',
        token: 'runtime-readiness-token'
      }),
      record: async () => ({ ok: true, reused: false }),
      release: async () => ({ ok: true, released: true })
    },
    runs: {
      configure: async () => ({ ok: true }),
      ready: async () => ({ ok: true }),
      create: async () => ({ run: {}, reused: false }),
      get: async () => null,
      execute: async (run) => run
    }
  };
}

async function withListeningServer(server, callback) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function closeStartedServer(server) {
  if (server.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  await Promise.resolve(server.nacosRegistrationStop);
  await Promise.resolve(server.nacosRegistrationStart);
}

async function waitFor(predicate, timeoutMs = 2_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('condition_not_met_before_timeout');
}

function quietLogger() {
  return {
    log() {},
    warn() {}
  };
}

function createIdentityFixtureServer() {
  return http.createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/platform/user/getInfo') {
      res.end(JSON.stringify({
        code: 200,
        data: {
          user: {
            tenantId: 'tnt_clinkpay',
            userId: 'person_10001'
          },
          permissions: ['assistant:query'],
          roles: ['merchant_admin']
        }
      }));
      return;
    }
    if (req.url === '/platform/merchant-auth/dynamic/current') {
      res.end(JSON.stringify({
        code: 200,
        data: {
          tenant: {
            tenantId: 'tnt_clinkpay'
          },
          dynamicMerchant: {
            merchantId: 'mch_live'
          }
        }
      }));
      return;
    }
    if (req.url === '/platform/customer-support-agent/enabled') {
      res.end(JSON.stringify({
        code: 200,
        data: {
          enabled: true
        }
      }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ code: 404 }));
  });
}

async function listen(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
}

async function closeHttpServer(server) {
  if (!server.listening) return;
  await new Promise((resolve) => server.close(resolve));
}
