import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { loadConfig } from '../src/config.mjs';
import { createNacosRegistrar } from '../src/runtime/nacosRegistration.mjs';
import { startGatewayServer } from '../src/server.mjs';

const repositoryRoot = path.resolve(import.meta.dirname, '../../..');

test('Nacos config is explicit and registers an ephemeral instance', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    PORT: '19950',
    NACOS_ENABLED: 'true',
    NACOS_SERVER_ADDR: 'test-nacos.internal:8848',
    NACOS_NAMESPACE: 'test',
    NACOS_GROUP: 'DEFAULT_GROUP',
    NACOS_CLUSTER: 'DEFAULT',
    NACOS_SERVICE_NAME: 'customer-support-agent-gateway',
    POD_IP: '10.0.1.20',
    NACOS_SSL: 'true',
    NACOS_USERNAME: 'injected-user',
    NACOS_PASSWORD: 'injected-password'
  });

  assert.equal(config.nacos.enabled, true);
  assert.equal(config.nacos.serverAddr, 'test-nacos.internal:8848');
  assert.equal(config.nacos.namespace, 'test');
  assert.equal(config.nacos.group, 'DEFAULT_GROUP');
  assert.equal(config.nacos.cluster, 'DEFAULT');
  assert.equal(config.nacos.serviceName, 'customer-support-agent-gateway');
  assert.equal(config.nacos.ip, '10.0.1.20');
  assert.equal(config.nacos.port, 19950);
  assert.equal(config.nacos.ephemeral, true);
  assert.equal(config.nacos.ssl, true);
  assert.equal(config.nacos.username, 'injected-user');
  assert.equal(config.nacos.password, 'injected-password');
});

test('Nacos registration refuses guessed instance identity or partial credentials', () => {
  const missingIp = createNacosRegistrar(registrationConfig({ ip: '' }), {
    clientFactory: () => assert.fail('client must not be created for invalid config')
  });
  assert.throws(() => missingIp.start(), /nacos_ip_required/);

  const partialCredentials = createNacosRegistrar(registrationConfig({
    password: '',
    username: 'username-without-password'
  }), {
    clientFactory: () => assert.fail('client must not be created for invalid config')
  });
  assert.throws(() => partialCredentials.start(), /nacos_username_password_pair_required/);
});

test('Nacos registrar handles disabled and stopped lifecycle states', async () => {
  const disabled = createNacosRegistrar({ enabled: false });
  assert.deepEqual(await disabled.start(), {
    ok: true,
    skipped: true,
    reason: 'disabled'
  });
  disabled.assertReady();

  const stopped = createNacosRegistrar(registrationConfig(), {
    clientFactory: () => assert.fail('stopped registrar created a client')
  });
  await stopped.stop();
  assert.throws(
    () => stopped.assertReady(),
    error => error.code === 'nacos_registration_stopped'
  );
});

test('Nacos registration rejects invalid ports and server address forms', () => {
  const cases = [
    [registrationConfig({ port: 0 }), 'nacos_port_required'],
    [registrationConfig({ serverAddr: 'host/path' }), 'nacos_server_addr_invalid'],
    [registrationConfig({ serverAddr: 'http://[invalid' }), 'nacos_server_addr_invalid'],
    [registrationConfig({ serverAddr: 'http://' + 'user:password' + '@host:8848' }), 'nacos_server_addr_invalid'],
    [registrationConfig({
      serverAddr: 'http://host:8848',
      username: 'username',
      password: 'password'
    }), 'nacos_credentials_tls_required'],
    [registrationConfig({
      serverAddr: 'http://127.0.0.1:8848',
      username: 'username',
      password: 'password'
    }), 'nacos_credentials_tls_required'],
    [registrationConfig({
      serverAddr: 'nacos.example.test:8848',
      ssl: false
    }), 'nacos_tls_required'],
    [registrationConfig({
      serverAddr: 'http://nacos.example.test:8848',
      ssl: false
    }), 'nacos_tls_required'],
    [registrationConfig({ serverAddr: 'http://host:8848/private' }), 'nacos_server_addr_path_invalid'],
    [registrationConfig({ serverAddr: 'http://host-a:8848,https://host-b:8848' }), 'nacos_server_addr_protocol_mismatch']
  ];

  for (const [config, code] of cases) {
    const registrar = createNacosRegistrar(config, {
      clientFactory: () => assert.fail(`invalid ${code} config created a client`)
    });
    assert.throws(
      () => registrar.start(),
      error => error.code === code
    );
  }
});

test('credentialed remote HTTP Nacos config is rejected before constructing a transport', () => {
  let clientFactoryCalls = 0;
  const registrar = createNacosRegistrar(registrationConfig({
    serverAddr: 'http://nacos.example.test:8848',
    username: 'synthetic-nacos-user',
    password: 'synthetic-nacos-password',
    ssl: false
  }), {
    clientFactory: () => {
      clientFactoryCalls += 1;
      return assert.fail('credentialed remote HTTP config must not create a Nacos client');
    }
  });

  assert.throws(
    () => registrar.start(),
    error => error.code === 'nacos_credentials_tls_required'
  );
  assert.equal(clientFactoryCalls, 0);
});

test('Nacos HTTPS URLs keep an explicit port instead of falling back to 8848', async () => {
  let clientOptions;
  const registrar = createNacosRegistrar(registrationConfig({
    serverAddr: 'https://nacos.example.test:9443/nacos',
    ssl: false
  }), {
    clientFactory: (value) => {
      clientOptions = value;
      return {
        ready: async () => {},
        registerInstance: async () => {},
        deregisterInstance: async () => {},
        close: async () => {}
      };
    },
    logger: quietLogger()
  });

  await registrar.start();

  assert.equal(clientOptions.serverList, 'nacos.example.test:9443');
  assert.equal(clientOptions.ssl, true);

  await registrar.stop();
});

test('Nacos registrar logs sanitized effective config and preflight status', async () => {
  const infos = [];
  const warnings = [];
  const registrar = createNacosRegistrar(registrationConfig({
    ssl: true,
    username: 'injected-user',
    password: 'injected-password'
  }), {
    preflight: async ({ serverList, ssl, timeoutMs }) => {
      assert.equal(serverList, 'test-nacos.internal:8848');
      assert.equal(ssl, true);
      assert.equal(timeoutMs, 100);
      return {
        host: 'test-nacos.internal',
        port: 8848,
        status: 'connected',
        reason: 'connected'
      };
    },
    clientFactory: () => ({
      async ready() {},
      async registerInstance() {},
      async deregisterInstance() {},
      async close() {}
    }),
    logger: {
      ...quietLogger(),
      info(event, detail) {
        infos.push({ event, detail });
      },
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  await registrar.start();
  await registrar.stop();

  const configLog = infos.find((item) => item.event === 'nacos_effective_config');
  assert.deepEqual(configLog.detail, {
    serverAddr: 'test-nacos.internal:8848',
    ssl: true,
    namespace: 'test',
    group: 'DEFAULT_GROUP',
    serviceName: 'customer-support-agent-gateway',
    ip: '10.0.1.20',
    port: 19950
  });
  const serializedConfig = JSON.stringify(configLog.detail);
  assert.equal(serializedConfig.includes('injected-user'), false);
  assert.equal(serializedConfig.includes('injected-password'), false);
  assert.equal(Object.hasOwn(configLog.detail, 'username'), false);
  assert.equal(Object.hasOwn(configLog.detail, 'password'), false);

  assert.deepEqual(
    infos.find((item) => item.event === 'nacos_preflight').detail,
    {
      serverAddr: 'test-nacos.internal:8848',
      host: 'test-nacos.internal',
      port: 8848,
      ssl: true,
      status: 'connected',
      code: undefined,
      reason: 'connected'
    }
  );
  assert.equal(warnings.length, 0);
});

test('Nacos preflight failure is logged before creating the HTTP client', async () => {
  const warnings = [];
  let clientCreated = false;
  const registrar = createNacosRegistrar(registrationConfig({
    ssl: true,
    username: 'injected-user',
    password: 'injected-password'
  }), {
    preflight: async () => ({
      host: 'test-nacos.internal',
      port: 8848,
      status: 'tcp_refused',
      code: 'ECONNREFUSED',
      reason: 'tcp_refused'
    }),
    clientFactory: () => {
      clientCreated = true;
      return {
        async ready() {},
        async close() {}
      };
    },
    logger: {
      ...quietLogger(),
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  const startPromise = registrar.start();
  await waitFor(() => registrar.status.attempts >= 1 && warnings.length >= 2);

  assert.equal(clientCreated, false);
  assert.equal(registrar.status.lastError.code, 'nacos_preflight_failed');
  assert.equal(registrar.status.lastError.reason, 'tcp_refused');
  assert.equal(registrar.status.lastError.cause, 'ECONNREFUSED');
  assert.deepEqual(warnings.find((item) => item.event === 'nacos_preflight').detail, {
    serverAddr: 'test-nacos.internal:8848',
    host: 'test-nacos.internal',
    port: 8848,
    ssl: true,
    status: 'tcp_refused',
    code: 'ECONNREFUSED',
    reason: 'tcp_refused'
  });
  assert.equal(
    warnings.find((item) => item.event === 'nacos_registration_retry').detail.reason,
    'tcp_refused'
  );

  await registrar.stop();
  await startPromise;
});

test('Nacos registrar closes a client that fails initial readiness', async () => {
  let closeCalls = 0;
  const registrar = createNacosRegistrar(registrationConfig({
    ssl: true,
    username: 'injected-user',
    password: 'injected-password'
  }), {
    clientFactory: () => ({
      async ready() {
        const error = new Error('connect ECONNREFUSED test-nacos.internal');
        error.code = 'ECONNREFUSED';
        throw error;
      },
      async close() {
        closeCalls += 1;
      }
    }),
    logger: quietLogger()
  });

  const startPromise = registrar.start();
  await waitFor(() => registrar.status.attempts >= 1 && closeCalls >= 1);
  assert.equal(registrar.status.lastError.reason, 'tcp_refused');
  await registrar.stop();
  await startPromise;
  assert.equal(registrar.status.stopped, true);
});

test('Nacos retry logging keeps HTTP status without leaking raw messages', async () => {
  const warnings = [];
  const registrar = createNacosRegistrar(registrationConfig(), {
    clientFactory: () => ({
      async ready() {
        const error = new Error('method not allowed');
        error.status = 405;
        throw error;
      },
      async close() {}
    }),
    logger: {
      ...quietLogger(),
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  const startPromise = registrar.start();
  await waitFor(() => registrar.status.attempts >= 1 && warnings.length >= 1);

  assert.equal(registrar.status.lastError.reason, 'http_rejected');
  assert.equal(registrar.status.lastError.status, 405);
  const retry = warnings.find((item) => item.event === 'nacos_registration_retry');
  assert.equal(retry.detail.status, 405);
  assert.equal(retry.detail.reason, 'http_rejected');
  assert.equal(Object.hasOwn(retry.detail, 'message'), false);

  await registrar.stop();
  await startPromise;
});

test('direct Nacos HTTP retry logging keeps the failure summary minimal', async () => {
  const registerBody = JSON.stringify({
    timestamp: '2026-07-28T07:00:00.000+00:00',
    status: 500,
    error: 'Internal Server Error',
    message: "Param 'serviceName' is illegal, it should be format as 'groupName@@serviceName'",
    path: '/nacos/v1/ns/instance'
  });
  const fakeNacos = await startFakeNacosServer({
    registerStatus: 500,
    registerBody,
    registerContentType: 'application/json'
  });
  const warnings = [];
  const registrar = createNacosRegistrar(registrationConfig({
    password: '',
    requestTimeoutMs: 1_000,
    serverAddr: fakeNacos.origin,
    username: ''
  }), {
    logger: {
      ...quietLogger(),
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  try {
    const startPromise = registrar.start();
    await waitFor(
      () => warnings.some((item) => item.event === 'nacos_registration_retry' && item.detail?.status === 500),
      { timeoutMs: 3_000 }
    );

    const retry = warnings.find((item) => item.event === 'nacos_registration_retry' && item.detail?.status === 500);
    assert.equal(retry.detail.status, 500);
    assert.equal(retry.detail.reason, 'http_rejected');
    assert.deepEqual(retry.detail, {
      attempt: retry.detail.attempt,
      code: 'NacosException',
      status: 500,
      cause: undefined,
      reason: 'http_rejected'
    });
    assert.equal(JSON.stringify(retry.detail).includes("Param 'serviceName'"), false);

    await registrar.stop();
    await startPromise;
  } finally {
    await registrar.stop();
    await fakeNacos.close();
  }
});

test('direct Nacos HTTP client rejects oversized response bodies without logging them', async () => {
  const originalFetch = globalThis.fetch;
  const warnings = [];
  globalThis.fetch = async () => new Response('x'.repeat(1024 * 1024 + 1));
  const registrar = createNacosRegistrar(registrationConfig(), {
    preflight: async () => ({
      host: 'test-nacos.internal',
      port: 8848,
      status: 'connected',
      reason: 'connected'
    }),
    logger: {
      ...quietLogger(),
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  try {
    const startPromise = registrar.start();
    await waitFor(
      () => warnings.some(item => item.event === 'nacos_registration_retry'),
      { timeoutMs: 3_000 }
    );
    const retry = warnings.find(item => item.event === 'nacos_registration_retry');
    assert.equal(retry.detail.code, 'nacos_http_response_too_large');
    assert.equal(JSON.stringify(retry.detail).includes('x'.repeat(100)), false);

    await registrar.stop();
    await startPromise;
  } finally {
    await registrar.stop();
    globalThis.fetch = originalFetch;
  }
});

test('Nacos registrar sanitizes deregistration failures during shutdown', async () => {
  const warnings = [];
  const registrar = createNacosRegistrar(registrationConfig(), {
    clientFactory: () => ({
      async ready() {},
      async registerInstance() {},
      async deregisterInstance() {
        const error = new Error('namespace rejected');
        error.code = 'NACOS_NAMESPACE_ERROR';
        throw error;
      },
      async close() {}
    }),
    logger: {
      ...quietLogger(),
      warn(event, detail) {
        warnings.push({ event, detail });
      }
    }
  });

  await registrar.start();
  await registrar.stop();
  assert.equal(
    warnings.some(item => (
      item.event === 'nacos_deregister_failed'
      && item.detail.reason === 'namespace_rejected'
    )),
    true
  );
});

test('ephemeral Nacos registration waits for runtime readiness, retries, and uses client heartbeat', async () => {
  const calls = [];
  let runtimeChecks = 0;
  let registerAttempts = 0;
  let clientOptions;
  const registrar = createNacosRegistrar(registrationConfig({
    ssl: true,
    username: 'injected-user',
    password: 'injected-password'
  }), {
    clientFactory: (value) => {
      clientOptions = value;
      return {
        ready: async () => calls.push('ready'),
        registerInstance: async (...args) => {
          registerAttempts += 1;
          calls.push(['register', ...args]);
          if (registerAttempts === 1) {
            const error = new Error('temporary connection failure');
            error.code = 'ECONNREFUSED';
            throw error;
          }
        },
        deregisterInstance: async (...args) => calls.push(['deregister', ...args]),
        close: async () => calls.push('close')
      };
    },
    healthCheck: async () => {
      runtimeChecks += 1;
      if (runtimeChecks === 1) {
        const error = new Error('runtime is not ready');
        error.code = 'dynamodb_runtime_table_not_ready';
        throw error;
      }
    },
    logger: quietLogger()
  });

  await registrar.start();
  registrar.assertReady();

  assert.equal(clientOptions.serverList, 'test-nacos.internal:8848');
  assert.equal(clientOptions.namespace, 'test');
  assert.equal(clientOptions.username, 'injected-user');
  assert.equal(clientOptions.password, 'injected-password');
  assert.equal(registerAttempts, 2);
  const registration = calls.find((call) => Array.isArray(call) && call[0] === 'register');
  assert.equal(registration[1], 'customer-support-agent-gateway');
  assert.equal(registration[2].ip, '10.0.1.20');
  assert.equal(registration[2].port, 19950);
  assert.equal(registration[2].ephemeral, true);
  assert.equal(registration[2].clusterName, 'DEFAULT');
  assert.equal(registrar.status.ephemeral, true);
  assert.equal(registrar.status.registered, true);

  await registrar.stop();
  const deregistration = calls.find((call) => Array.isArray(call) && call[0] === 'deregister');
  assert.equal(deregistration[2].ephemeral, true);
  assert.equal(calls.includes('close'), true);
});

test('stop waits for an in-flight registration and removes the resulting instance', async () => {
  const registration = deferred();
  const calls = [];
  const registrar = createNacosRegistrar(registrationConfig(), {
    clientFactory: () => ({
      ready: async () => {},
      registerInstance: async () => {
        calls.push('register-start');
        await registration.promise;
        calls.push('register-done');
      },
      deregisterInstance: async () => calls.push('deregister'),
      close: async () => calls.push('close')
    }),
    logger: quietLogger()
  });

  const startPromise = registrar.start();
  await waitFor(() => calls.includes('register-start'));
  const stopPromise = registrar.stop();
  registration.resolve();
  await Promise.all([startPromise, stopPromise]);

  assert.deepEqual(calls, [
    'register-start',
    'register-done',
    'deregister',
    'close'
  ]);
  assert.equal(registrar.status.registered, false);
  assert.equal(registrar.status.healthy, false);
  assert.equal(registrar.status.stopped, true);
});

test('runtime readiness loss deregisters the instance and recovery registers it again', async () => {
  const calls = [];
  let runtimeReady = true;
  let registrations = 0;
  const registrar = createNacosRegistrar(registrationConfig(), {
    clientFactory: () => ({
      ready: async () => calls.push('ready'),
      registerInstance: async () => {
        registrations += 1;
        calls.push(`register-${registrations}`);
      },
      deregisterInstance: async () => calls.push('deregister'),
      close: async () => calls.push('close')
    }),
    healthCheck: async () => {
      if (!runtimeReady) {
        const error = new Error('dynamodb_runtime_table_not_ready');
        error.code = 'dynamodb_runtime_table_not_ready';
        throw error;
      }
    },
    healthCheckIntervalMs: 5,
    logger: quietLogger()
  });

  await registrar.start();
  registrar.assertReady();

  runtimeReady = false;
  await waitFor(() => calls.includes('deregister'));
  assert.throws(() => registrar.assertReady(), /dynamodb_runtime_table_not_ready/);
  assert.equal(registrar.status.registered, false);
  assert.equal(registrar.status.healthy, false);

  runtimeReady = true;
  await waitFor(() => registrations === 2);
  registrar.assertReady();
  assert.equal(registrar.status.registered, true);
  assert.equal(registrar.status.healthy, true);

  await registrar.stop();
  assert.equal(calls.filter(call => call === 'deregister').length, 2);
});

test('Nacos client heartbeat connection loss lowers readiness and rebuilds the registration client', async () => {
  const calls = [];
  const clientLoggers = [];
  let registrations = 0;
  let clients = 0;
  const registrar = createNacosRegistrar(registrationConfig(), {
    clientFactory: (clientOptions) => {
      clients += 1;
      clientLoggers.push(clientOptions.logger);
      const clientNumber = clients;
      return {
        ready: async () => calls.push(`ready-${clientNumber}`),
        registerInstance: async () => {
          registrations += 1;
          calls.push(`register-${clientNumber}`);
        },
        deregisterInstance: async () => calls.push(`deregister-${clientNumber}`),
        close: async () => calls.push(`close-${clientNumber}`)
      };
    },
    healthCheckIntervalMs: 5,
    logger: quietLogger()
  });

  try {
    await registrar.start();
    registrar.assertReady();

    const heartbeatError = new Error('connect ECONNREFUSED test-nacos.internal:8848');
    heartbeatError.code = 'ECONNREFUSED';
    clientLoggers[0].error(heartbeatError);

    assert.equal(registrar.status.registered, false);
    assert.equal(registrar.status.healthy, false);
    assert.throws(() => registrar.assertReady(), /ECONNREFUSED/);

    await waitFor(() => registrations === 2);
    registrar.assertReady();
    assert.equal(clients, 2);
    assert.equal(calls.includes('close-1'), true);
    assert.equal(registrar.status.registered, true);
    assert.equal(registrar.status.healthy, true);
  } finally {
    await registrar.stop();
  }
});

test('stop waits for an in-flight recovery registration and removes the recovered instance', async () => {
  const recoveryRegistration = deferred();
  const calls = [];
  let runtimeReady = true;
  let registrations = 0;
  const registrar = createNacosRegistrar(registrationConfig(), {
    clientFactory: () => ({
      ready: async () => {},
      registerInstance: async () => {
        registrations += 1;
        calls.push(`register-${registrations}-start`);
        if (registrations === 2) {
          await recoveryRegistration.promise;
        }
        calls.push(`register-${registrations}-done`);
      },
      deregisterInstance: async () => calls.push('deregister'),
      close: async () => calls.push('close')
    }),
    healthCheck: async () => {
      if (!runtimeReady) {
        const error = new Error('dynamodb_runtime_table_not_ready');
        error.code = 'dynamodb_runtime_table_not_ready';
        throw error;
      }
    },
    healthCheckIntervalMs: 5,
    logger: quietLogger()
  });

  await registrar.start();
  runtimeReady = false;
  await waitFor(() => calls.includes('deregister'));

  runtimeReady = true;
  await waitFor(() => calls.includes('register-2-start'));
  const stopPromise = registrar.stop();
  recoveryRegistration.resolve();
  await stopPromise;

  assert.equal(calls.at(-2), 'deregister');
  assert.equal(calls.at(-1), 'close');
  assert.equal(registrar.status.registered, false);
  assert.equal(registrar.status.healthy, false);
  assert.equal(registrar.status.stopped, true);
});

test('HTTP readiness stays down until initial Nacos registration succeeds', async () => {
  let discoveryReady = false;
  let stopCalls = 0;
  const nacosRegistrar = {
    start: async () => ({ ok: true }),
    stop: async () => {
      stopCalls += 1;
      discoveryReady = false;
      return { ok: true };
    },
    assertReady() {
      if (!discoveryReady) {
        const error = new Error('nacos_registration_not_ready');
        error.code = 'nacos_registration_not_ready';
        error.statusCode = 503;
        throw error;
      }
    }
  };
  const server = startGatewayServer({
    config: productionConfig(),
    identityResolver: fixtureIdentityResolver,
    runtime: runtimeStub(),
    configureRunStore: false,
    installSignalHandlers: false,
    logger: quietLogger(),
    nacosRegistrar
  });

  await waitForListening(server);
  await server.nacosRegistrationStart;
  const baseUrl = serverUrl(server);

  const live = await fetch(`${baseUrl}/livez`);
  const notReady = await fetch(`${baseUrl}/readyz`);
  assert.equal(live.status, 200);
  assert.equal(notReady.status, 503);

  discoveryReady = true;
  const ready = await fetch(`${baseUrl}/readyz`);
  assert.equal(ready.status, 200);

  await closeServer(server);
  await server.nacosRegistrationStop;
  assert.equal(stopCalls, 1);
});

test('direct Nacos HTTP client registers and removes an ephemeral instance', async () => {
  const fakeNacos = await startFakeNacosServer();
  const registrar = createNacosRegistrar(registrationConfig({
    password: '',
    serverAddr: fakeNacos.origin,
    username: ''
  }), {
    logger: quietLogger()
  });

  try {
    await registrar.start();
    registrar.assertReady();

    const registration = fakeNacos.requests.find((request) => request.method === 'POST');
    assert.equal(registration.params.serviceName, 'DEFAULT_GROUP@@customer-support-agent-gateway');
    assert.equal(registration.params.groupName, 'DEFAULT_GROUP');
    assert.equal(registration.params.clusterName, 'DEFAULT');
    assert.equal(registration.params.ip, '10.0.1.20');
    assert.equal(registration.params.port, '19950');
    assert.equal(registration.params.enabled, 'true');
    assert.equal(registration.params.ephemeral, 'true');

    await registrar.stop();
    const deregistration = fakeNacos.requests.find((request) => request.method === 'DELETE');
    assert.equal(deregistration.params.serviceName, 'DEFAULT_GROUP@@customer-support-agent-gateway');
    assert.equal(deregistration.params.groupName, 'DEFAULT_GROUP');
    assert.equal(deregistration.params.ephemeral, 'true');
    assert.equal(fakeNacos.instance, null);
  } finally {
    await registrar.stop();
    await fakeNacos.close();
  }
});

test('credentialed Nacos client sends login secrets in a TLS request body and uses a bearer token', async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, options = {}) => {
    const url = new URL(String(input));
    requests.push({ url, options });
    const body = url.pathname === '/nacos/v1/auth/login'
      ? JSON.stringify({ accessToken: 'synthetic-access-token', tokenTtl: 3_600 })
      : 'ok';
    return new Response(body, {
      status: 200,
      headers: { 'content-type': 'text/plain' }
    });
  };
  const registrar = createNacosRegistrar(registrationConfig({
    serverAddr: 'https://nacos.example.test:8848',
    ssl: true,
    username: 'login-user',
    password: 'login-password'
  }), {
    preflight: async () => ({
      host: 'nacos.example.test',
      port: 8848,
      status: 'connected',
      reason: 'connected'
    }),
    logger: quietLogger()
  });

  try {
    await registrar.start();
    await registrar.stop();

    const login = requests.find(({ url }) => url.pathname === '/nacos/v1/auth/login');
    assert.ok(login);
    assert.equal(login.url.protocol, 'https:');
    assert.equal(login.options.method, 'POST');
    assert.equal(login.options.redirect, 'error');
    assert.equal(login.options.headers['Content-Type'], 'application/x-www-form-urlencoded');
    assert.deepEqual(new URLSearchParams(login.options.body), new URLSearchParams({
      username: 'login-user',
      password: 'login-password'
    }));
    assert.equal(login.url.search, '');

    const namingRequests = requests.filter(({ url }) => url.pathname === '/nacos/v1/ns/instance');
    assert.deepEqual(namingRequests.map(({ options }) => options.method), ['POST', 'DELETE']);
    for (const { url, options } of namingRequests) {
      assert.equal(url.protocol, 'https:');
      assert.equal(url.searchParams.has('username'), false);
      assert.equal(url.searchParams.has('password'), false);
      assert.equal(options.headers.Authorization, 'Bearer synthetic-access-token');
    }
  } finally {
    await registrar.stop();
    globalThis.fetch = originalFetch;
  }
});

test('direct Nacos HTTP heartbeat loss lowers registrar readiness', async () => {
  const fakeNacos = await startFakeNacosServer();
  const registrar = createNacosRegistrar(registrationConfig({
    password: '',
    serverAddr: fakeNacos.origin,
    username: ''
  }), {
    healthCheckIntervalMs: 5,
    logger: quietLogger()
  });

  try {
    await registrar.start();
    registrar.assertReady();
    await fakeNacos.close();

    await waitFor(
      () => registrar.status.healthy === false,
      { timeoutMs: 12_000 }
    );
    assert.equal(registrar.status.registered, false);
    assert.equal(registrar.status.lastError.reason, 'tcp_refused');
    assert.throws(() => registrar.assertReady(), /ECONNREFUSED/);
  } finally {
    await registrar.stop();
    await fakeNacos.close();
  }
});

function registrationConfig(overrides = {}) {
  return {
    enabled: true,
    serverAddr: 'test-nacos.internal:8848',
    ssl: true,
    namespace: 'test',
    username: '',
    password: '',
    group: 'DEFAULT_GROUP',
    cluster: 'DEFAULT',
    serviceName: 'customer-support-agent-gateway',
    ip: '10.0.1.20',
    port: 19950,
    metadata: {},
    requestTimeoutMs: 100,
    retryInitialMs: 5,
    retryMaxMs: 10,
    deregisterOnShutdown: true,
    ephemeral: true,
    ...overrides
  };
}

function productionConfig() {
  return loadConfig({
    NODE_ENV: 'production',
    PORT: '0',
    WORKSPACE_ROOT: repositoryRoot,
    AGENT_PACKAGE_ROOT: repositoryRoot,
    AGENT_ENGINE: 'local',
    AGENT_MODEL_PROVIDER: 'openai-compatible',
    LLM_API_KEY: 'fixture-model-key',
    KNOWLEDGE_PATH: '/tmp/customer-support-nacos-test-knowledge.json',
    DYNAMODB_RUNTIME_TABLE: 'fixture-runtime-table',
    DYNAMODB_RETENTION_DAYS: '30',
    AWS_REGION: 'us-west-2',
    NACOS_ENABLED: 'true',
    NACOS_SERVER_ADDR: 'test-nacos.internal:8848',
    NACOS_NAMESPACE: 'test',
    NACOS_IP: '10.0.1.20'
  });
}

function runtimeStub() {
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
    }
  };
}

async function fixtureIdentityResolver() {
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
fixtureIdentityResolver.assertReady = async () => {};

function quietLogger() {
  return {
    debug() {},
    info() {},
    log() {},
    warn() {},
    error() {}
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function waitForListening(server) {
  if (server.listening) return;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', resolve);
  });
}

function serverUrl(server) {
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

async function waitFor(predicate, {
  intervalMs = 5,
  timeoutMs = 1_000
} = {}) {
  const expiresAt = Date.now() + timeoutMs;
  while (Date.now() <= expiresAt) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  assert.fail('condition was not met before timeout');
}

async function startFakeNacosServer({
  registerStatus = 200,
  registerBody = 'ok',
  registerContentType = 'text/plain'
} = {}) {
  const requests = [];
  let storedInstance = null;
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const body = new URLSearchParams(await readBody(req));
    const params = {
      ...Object.fromEntries(url.searchParams.entries()),
      ...Object.fromEntries(body.entries())
    };
    requests.push({
      method: req.method || '',
      params,
      path: url.pathname
    });

    if (url.pathname === '/nacos/v1/ns/instance' && req.method === 'POST') {
      if (registerStatus !== 200) {
        return send(res, registerStatus, registerBody, registerContentType);
      }
      storedInstance = {
        ip: params.ip,
        port: Number(params.port),
        clusterName: params.clusterName || 'DEFAULT',
        enabled: params.enabled !== 'false',
        healthy: params.healthy !== 'false',
        ephemeral: params.ephemeral !== 'false',
        weight: Number(params.weight || 1),
        metadata: JSON.parse(params.metadata || '{}')
      };
      return send(res, 200, 'ok', 'text/plain');
    }
    if (url.pathname === '/nacos/v1/ns/instance' && req.method === 'DELETE') {
      storedInstance = null;
      return send(res, 200, 'ok', 'text/plain');
    }
    if (url.pathname === '/nacos/v1/ns/instance/beat' && req.method === 'PUT') {
      return send(res, 200, JSON.stringify({ clientBeatInterval: 10_000 }), 'application/json');
    }
    return send(res, 404, 'not found', 'text/plain');
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return {
    origin: `http://127.0.0.1:${address.port}`,
    requests,
    get instance() {
      return storedInstance;
    },
    close: () => closeServer(server)
  };
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

function send(res, statusCode, body, contentType) {
  res.writeHead(statusCode, {
    'content-type': `${contentType}; charset=utf-8`
  });
  res.end(body);
}
