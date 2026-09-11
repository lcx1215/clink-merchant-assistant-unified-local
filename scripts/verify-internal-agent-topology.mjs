#!/usr/bin/env node
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { startInMemoryDynamoDbServer } from '../services/gateway/fixtures/inMemoryDynamoDbServer.mjs';
import { loadConfig } from '../services/gateway/src/config.mjs';
import {
  auditRunIoLoop,
  queryRunIoOperations
} from '../services/gateway/src/agent/runContext.mjs';
import { createDefaultRuntime } from '../services/gateway/src/runtime/defaultRuntime.mjs';
import { startGatewayServer } from '../services/gateway/src/server.mjs';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const PROBE_IDS = [
  'dynamodb-runtime',
  'agent-health',
  'gateway-context-cards',
  'gateway-query',
  'gateway-query-stream',
  'gateway-conversations',
  'workflow-io-loop',
  'browser-identity-untrusted',
  'direct-routes-closed',
  'graceful-shutdown'
];
const gatewayPrefix = '/prod-api/customer-support-agent';

export function assertLoopbackUrl(value, label = 'service') {
  let url;
  try {
    url = value instanceof URL ? new URL(value.href) : new URL(String(value || ''));
  } catch {
    throw topologyError('internal_topology_invalid_url', { label });
  }
  if (
    !['http:', 'https:'].includes(url.protocol)
    || !LOOPBACK_HOSTS.has(url.hostname)
    || url.username
    || url.password
  ) {
    throw topologyError('internal_topology_non_loopback_url', { label });
  }
  return url;
}

export async function runInternalTopologyVerification({
  timeoutMs = readTimeoutMs(process.env.INTERNAL_TOPOLOGY_TIMEOUT_MS)
} = {}) {
  const deadline = Date.now() + timeoutMs;
  const probes = new Map(PROBE_IDS.map((id) => [id, { id, status: 'pending' }]));
  const quietLogger = createQuietLogger();
  const runLogs = [];
  let dynamoDb;
  let agentServer;

  try {
    dynamoDb = await withinDeadline(
      startInMemoryDynamoDbServer(),
      deadline,
      'internal_topology_dynamodb_start_timeout'
    );
    assertLoopbackUrl(dynamoDb.endpoint, 'dynamodb');

    const suffix = crypto.randomUUID();
    const runtimeTable = `assistant-runtime-${suffix}`;
    const identityA = {
      authorization: 'Bearer internal-topology-identity-a',
      clientId: 'internal-topology-client'
    };
    const identityB = {
      authorization: 'Bearer internal-topology-identity-b',
      clientId: 'internal-topology-client-b'
    };
    const resolvedIdentityA = {
      schema_version: 'assistant.identity_scope.v1',
      tenant_id: 'tnt_internal_topology',
      merchant_id: 'mch_internal_topology',
      person_id: 'person_internal_topology',
      roles: ['merchant_admin'],
      scopes: ['assistant:query'],
      scoped: true,
      source: 'company_identity_services'
    };
    const resolvedIdentityB = {
      ...resolvedIdentityA,
      person_id: 'person_internal_topology_other'
    };
    const config = loadConfig({
      NODE_ENV: 'production',
      PORT: '0',
      WORKSPACE_ROOT: repositoryRoot,
      AGENT_PACKAGE_ROOT: repositoryRoot,
      AGENT_MODEL_PROVIDER: 'local-knowledge',
      MODEL_GATEWAY_ENABLED: 'false',
      LLM_API_KEY: 'local-topology-fixture-key',
      RUN_CONTEXT_IO_DETAIL_ENABLED: 'true',
      DYNAMODB_ENDPOINT: dynamoDb.endpoint,
      DYNAMODB_REGION: 'us-east-1',
      DYNAMODB_RUNTIME_TABLE: runtimeTable,
      DYNAMODB_ACCESS_KEY_ID: 'local',
      DYNAMODB_SECRET_ACCESS_KEY: 'local',
      AGENT_SERVICE_NAME: 'customer-support-agent-gateway',
      AGENT_SERVICE_PORT: '19950'
    });
    assertLoopbackUrl(config.dynamoDb.endpoint, 'configured-dynamodb');
    assert.equal(config.serviceDiscovery.serviceName, 'customer-support-agent-gateway');
    assert.equal(config.serviceDiscovery.port, 19950);

    const runtime = createDefaultRuntime(config);
    let modelCalls = 0;
    const generateAnswer = runtime.model.generateAnswer.bind(runtime.model);
    runtime.model.generateAnswer = async (...args) => {
      modelCalls += 1;
      return generateAnswer(...args);
    };
    agentServer = startGatewayServer({
      config,
      logger: quietLogger,
      runLogger(line) {
        runLogs.push(JSON.parse(line));
      },
      runtime,
      companyIdentityResolver: async ({ authorization, clientId }) => {
        if (
          authorization === identityA.authorization
          && clientId === identityA.clientId
        ) {
          return resolvedIdentityA;
        }
        if (
          authorization === identityB.authorization
          && clientId === identityB.clientId
        ) {
          return resolvedIdentityB;
        }
        assert.fail('unexpected internal topology identity');
      },
      companyFeatureAccessResolver: async ({ authorization, clientId }) => {
        return (
          authorization === identityA.authorization
          && clientId === identityA.clientId
        ) || (
          authorization === identityB.authorization
          && clientId === identityB.clientId
        );
      }
    });
    await withinDeadline(
      waitForListening(agentServer),
      deadline,
      'internal_topology_agent_start_timeout'
    );
    const agentBaseUrl = loopbackServerUrl(agentServer);

    const health = await fetchJson(`${agentBaseUrl}/health`);
    const liveness = await fetchJson(`${agentBaseUrl}/actuator/health/liveness`);
    const readiness = await fetchJson(`${agentBaseUrl}/actuator/health/readiness`);
    assert.equal(health.response.status, 200, JSON.stringify(health.json));
    assert.equal(health.json.ok, true);
    assert.equal(liveness.response.status, 200);
    assert.equal(liveness.json.status, 'UP');
    assert.equal(readiness.response.status, 200, JSON.stringify(readiness.json));
    assert.equal(readiness.json.status, 'UP');

    const tableSnapshot = dynamoDb.snapshot();
    assert.deepEqual(Object.keys(tableSnapshot), [runtimeTable]);
    assert.equal(tableSnapshot[runtimeTable]?.key_schema?.length, 2);
    passProbe(probes, 'dynamodb-runtime', {
      runtime_table: true,
      table_count: 1,
      sdk_http: true
    });
    passProbe(probes, 'agent-health', {
      health: 200,
      liveness: 200,
      readiness: 200
    });
    const discoveryStatus = agentServer.nacosRegistration?.status || {};

    const pageContext = {
      title: 'Internal topology verification',
      product_area: 'developer',
      url: '/developer/webhooks',
      visible_section: 'Webhook delivery',
      visible_text: 'Verify webhook delivery and payment status using local fixtures.'
    };

    const missingLoginHeaders = await postJson({
      baseUrl: agentBaseUrl,
      body: {
        caller: 'internal-topology',
        page_context: pageContext
      },
      path: `${gatewayPrefix}/v1/assistant/context-cards`
    });
    assert.equal(missingLoginHeaders.response.status, 401);
    assert.equal(
      missingLoginHeaders.json.error?.code,
      'company_gateway_login_headers_missing'
    );

    const cards = await postGatewaySessionJson({
      baseUrl: agentBaseUrl,
      body: {
        caller: 'internal-topology',
        limit: 3,
        page_context: pageContext,
        request_id: `cards-${suffix}`
      },
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/context-cards`
    });
    assert.equal(cards.response.status, 200);
    assert.equal(cards.json.schema_version, 'assistant.context_cards.v1');
    assert.equal(Array.isArray(cards.json.cards), true);
    passProbe(probes, 'gateway-context-cards', {
      schema_version: cards.json.schema_version,
      missing_login_headers: 401
    });

    const conversationId = `conversation-${suffix}`;
    const spoofedIdentity = {
      tenant_id: 'tenant-attacker',
      merchant_id: 'merchant-attacker',
      person_id: 'person-attacker',
      auth_context: {
        tenant_id: 'tenant-attacker',
        merchant_id: 'merchant-attacker',
        person_id: 'person-attacker'
      }
    };
    const queryBody = {
      ...spoofedIdentity,
      caller: 'internal-topology',
      conversation: {
        id: conversationId,
        session_id: `session-${suffix}`
      },
      message: 'Webhook 失败时应该先检查什么？',
      page_context: pageContext,
      request_id: `query-${suffix}`
    };
    const query = await postGatewaySessionJson({
      baseUrl: agentBaseUrl,
      body: queryBody,
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/query`
    });
    assert.equal(query.response.status, 200);
    assert.equal(query.json.schema_version, 'assistant.response.v1');
    assert.equal(typeof query.json.reply, 'string');
    assert.ok(query.json.reply.trim().length > 0);
    assert.equal('confidence' in query.json, false);
    assert.doesNotMatch(JSON.stringify(query.json), /tenant-attacker|merchant-attacker|person-attacker/);
    const replay = await postGatewaySessionJson({
      baseUrl: agentBaseUrl,
      body: queryBody,
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/query`
    });
    assert.equal(replay.response.status, 200);
    assert.deepEqual(replay.json, query.json);
    assert.equal(modelCalls, 1);
    const queryRuns = completedRunLogs(runLogs);
    assert.equal(queryRuns.length, 2);
    assertRunSequence(queryRuns[0]);
    assertRunSequence(queryRuns[1]);
    assert.equal(queryRuns[0].at(-1).io.model_calls, 1);
    assert.equal(queryRuns[1].at(-1).io.model_calls, 0);
    assert.equal(queryRuns[1].at(-1).io.replay_reads, 1);
    passProbe(probes, 'gateway-query', {
      public_projection: true,
      company_identity_resolved: true,
      idempotent_replay: true,
      model_calls: modelCalls,
      run_steps: queryRuns.map(run => run.length)
    });

    const streamResponse = await loopbackFetch(
      new URL(`${gatewayPrefix}/v1/assistant/query-stream`, agentBaseUrl),
      {
        body: JSON.stringify({
          caller: 'internal-topology',
          conversation: {
            id: conversationId,
            session_id: `session-${suffix}`
          },
          message: '请流式说明如何确认支付成功。',
          page_context: pageContext,
          request_id: `stream-${suffix}`
        }),
        headers: {
          accept: 'text/event-stream',
          'content-type': 'application/json',
          ...gatewaySessionHeaders(identityA)
        },
        method: 'POST'
      }
    );
    const streamText = await streamResponse.text();
    const streamEvents = parseSseEvents(streamText);
    assert.equal(streamResponse.status, 200);
    assert.equal(
      streamResponse.headers.get('cache-control'),
      'no-cache, no-store, no-transform'
    );
    assert.equal(streamResponse.headers.get('x-accel-buffering'), 'no');
    assert.equal(streamEvents[0]?.event, 'start');
    assert.equal(streamEvents.at(-1)?.event, 'done');
    const streamDeltas = streamEvents.filter(event => event.event === 'delta');
    const streamStatuses = streamEvents.filter(event => event.event === 'status');
    assert.ok(streamDeltas.length > 0);
    assert.deepEqual(
      streamStatuses.map((event) => event.data?.state),
      ['classified', 'grounded', 'generated', 'validated', 'completed']
    );
    assert.equal(
      streamEvents.at(-1)?.data?.answer?.schema_version,
      'assistant.response.v1'
    );
    assert.equal(
      streamDeltas.map((event) => event.data?.delta || '').join(''),
      streamEvents.at(-1)?.data?.answer?.reply
    );
    assert.equal(modelCalls, 2);
    const streamRun = completedRunLogs(runLogs).at(-1);
    assertRunSequence(streamRun);
    passProbe(probes, 'gateway-query-stream', {
      events: ['start', `${streamStatuses.length} status`, `${streamDeltas.length} delta`, 'done'],
      buffering_disabled: true,
      model_calls_total: modelCalls,
      run_steps: streamRun.length
    });

    const secondConversationId = `conversation-nested-${suffix}`;
    const secondRequestId = `query-nested-${suffix}`;
    const secondQuery = await postGatewaySessionJson({
      baseUrl: agentBaseUrl,
      body: {
        caller: 'internal-topology',
        conversation: {
          conversation_id: secondConversationId
        },
        message: '如何查看发票？',
        page_context: pageContext,
        request_id: secondRequestId
      },
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/query`
    });
    assert.equal(secondQuery.response.status, 200);
    assert.equal(secondQuery.json.schema_version, 'assistant.response.v1');
    assert.equal(modelCalls, 3);

    const conversationPageOne = await getGatewaySessionJson({
      baseUrl: agentBaseUrl,
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/conversations?limit=1`
    });
    assert.equal(conversationPageOne.response.status, 200);
    assert.equal(
      conversationPageOne.json.schema_version,
      'assistant.conversations.list.v1'
    );
    assert.equal(conversationPageOne.json.conversations.length, 1);
    assert.equal(
      conversationPageOne.json.pagination.total_available,
      2,
      JSON.stringify(conversationPageOne.json)
    );
    assert.equal(conversationPageOne.json.pagination.has_more, true);
    assert.ok(conversationPageOne.json.pagination.next_cursor);

    const conversationPageTwo = await getGatewaySessionJson({
      baseUrl: agentBaseUrl,
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/conversations?limit=1&cursor=${
        encodeURIComponent(conversationPageOne.json.pagination.next_cursor)
      }`
    });
    assert.equal(conversationPageTwo.response.status, 200);
    assert.equal(conversationPageTwo.json.conversations.length, 1);
    assert.equal(conversationPageTwo.json.pagination.has_more, false);
    assert.equal(conversationPageTwo.json.pagination.next_cursor, null);
    assert.deepEqual(
      new Set([
        ...conversationPageOne.json.conversations,
        ...conversationPageTwo.json.conversations
      ].map(conversation => conversation.conversation_id)),
      new Set([conversationId, secondConversationId])
    );

    const conversationDetail = await getGatewaySessionJson({
      baseUrl: agentBaseUrl,
      identity: identityA,
      path: `${gatewayPrefix}/v1/assistant/conversations/${secondConversationId}`
    });
    assert.equal(conversationDetail.response.status, 200);
    assert.equal(conversationDetail.json.conversation_id, secondConversationId);
    assert.equal(conversationDetail.json.turns.length, 1);
    assert.equal(conversationDetail.json.turns[0].question, '如何查看发票？');

    const otherIdentityList = await getGatewaySessionJson({
      baseUrl: agentBaseUrl,
      identity: identityB,
      path: `${gatewayPrefix}/v1/assistant/conversations`
    });
    const otherIdentityDetail = await getGatewaySessionJson({
      baseUrl: agentBaseUrl,
      identity: identityB,
      path: `${gatewayPrefix}/v1/assistant/conversations/${secondConversationId}`
    });
    assert.equal(otherIdentityList.response.status, 200);
    assert.equal(otherIdentityList.json.conversations.length, 0);
    assert.equal(otherIdentityDetail.response.status, 404);
    passProbe(probes, 'gateway-conversations', {
      detail_turns: conversationDetail.json.turns.length,
      exact_identity_isolation: true,
      pages: 2,
      stable_nested_conversation_id: true
    });

    const ioAudit = auditRunIoLoop({
      answer: secondQuery.json,
      ioLogs: runLogs.filter(entry => (
        entry.event === 'assistant_run_io'
        && entry.request_id === secondRequestId
      )),
      requiredOperations: queryRunIoOperations(),
      slowOperationMs: timeoutMs,
      stallThresholdMs: timeoutMs,
      stepLogs: runLogs.filter(entry => (
        entry.event === 'assistant_run_step'
        && entry.request_id === secondRequestId
      ))
    });
    assert.equal(ioAudit.status, 'pass', JSON.stringify(ioAudit));
    assert.deepEqual(ioAudit.issues, []);
    passProbe(probes, 'workflow-io-loop', {
      detected_issues: ioAudit.issues.map(issue => issue.code),
      expected_local_model_fallback: false,
      operations: ioAudit.observed.operations.length,
      steps: ioAudit.observed.steps.length
    });

    const dynamoRequestEvidence = JSON.stringify(dynamoDb.requests);
    assert.match(dynamoRequestEvidence, new RegExp(`query-${suffix}`));
    assert.match(dynamoRequestEvidence, new RegExp(`stream-${suffix}`));
    assert.doesNotMatch(
      dynamoRequestEvidence,
      /tenant-attacker|merchant-attacker|person-attacker/
    );
    assert.doesNotMatch(
      dynamoRequestEvidence,
      /internal-topology-identity-a|internal-topology-client/
    );
    assert.match(dynamoRequestEvidence, /tnt_internal_topology/);
    assert.match(dynamoRequestEvidence, /mch_internal_topology/);
    assert.match(dynamoRequestEvidence, /person_internal_topology/);
    passProbe(probes, 'browser-identity-untrusted', {
      browser_identity_spoof_rejected: true,
      real_identity_isolation: true,
      account_identity_resolution: true
    });

    for (const routePath of ['/assistant/query', '/runtime', '/events']) {
      const direct = routePath === '/assistant/query'
        ? await postJson({
            baseUrl: agentBaseUrl,
            body: { message: 'direct route must stay closed' },
            path: routePath
          })
        : await fetchJson(`${agentBaseUrl}${routePath}`);
      assert.equal(direct.response.status, 404);
      assert.equal(direct.json.error, 'not_found');
    }
    passProbe(probes, 'direct-routes-closed', {
      direct_routes: 404
    });

    await withinDeadline(
      closeHttpServer(agentServer),
      deadline,
      'internal_topology_agent_stop_timeout'
    );
    assert.equal(agentServer.listening, false);
    agentServer = null;
    passProbe(probes, 'graceful-shutdown', {
      agent_closed: true
    });

    return {
      schema_version: 'assistant.internal_topology_report.v1',
      status: 'pass',
      external_network: false,
      service_discovery: {
        mode: discoveryStatus.enabled
          ? 'application-self-registration'
          : 'disabled-local-verification',
        enabled: Boolean(discoveryStatus.enabled),
        registered: Boolean(discoveryStatus.registered),
        ephemeral: Boolean(discoveryStatus.ephemeral),
        service_name: config.serviceDiscovery.serviceName,
        port: config.serviceDiscovery.port
      },
      probes: PROBE_IDS.map((id) => probes.get(id))
    };
  } finally {
    await Promise.allSettled([
      closeHttpServer(agentServer),
      dynamoDb?.close?.()
    ]);
  }
}

function gatewaySessionHeaders(identity = {}) {
  return {
    Authorization: identity.authorization,
    ClientID: identity.clientId
  };
}

async function postGatewaySessionJson({
  baseUrl,
  body,
  identity,
  path: routePath
}) {
  return postJson({
    baseUrl,
    body,
    headers: gatewaySessionHeaders(identity),
    path: routePath
  });
}

async function getGatewaySessionJson({
  baseUrl,
  identity,
  path: routePath
}) {
  return fetchJson(new URL(routePath, baseUrl), {
    headers: gatewaySessionHeaders(identity)
  });
}

async function postJson({ baseUrl, body, headers = {}, path: routePath }) {
  return fetchJson(new URL(routePath, baseUrl), {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      ...headers
    },
    method: 'POST'
  });
}

async function fetchJson(input, init = {}) {
  const response = await loopbackFetch(input, init);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text || '{}');
  } catch {
    throw topologyError('internal_topology_invalid_json_response', {
      status: response.status
    });
  }
  return { json, response, text };
}

async function loopbackFetch(input, init = {}) {
  const url = assertLoopbackUrl(
    input instanceof URL || typeof input === 'string'
      ? input
      : input?.url,
    'fetch'
  );
  return fetch(url, init);
}

function waitForListening(server) {
  if (server.listening) return Promise.resolve(server);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.once('listening', () => resolve(server));
  });
}

function loopbackServerUrl(server) {
  const address = server.address();
  assert.equal(typeof address, 'object');
  return assertLoopbackUrl(`http://127.0.0.1:${address.port}`).origin;
}

async function closeHttpServer(server) {
  if (!server || !server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeIdleConnections?.();
  });
}

function parseSseEvents(text = '') {
  return String(text)
    .split(/\r?\n\r?\n/)
    .map((block) => {
      const lines = block.split(/\r?\n/);
      const event = lines
        .find((line) => line.startsWith('event:'))
        ?.slice('event:'.length)
        .trim();
      const dataText = lines
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice('data:'.length).trim())
        .join('\n');
      if (!event || !dataText) return null;
      return {
        event,
        data: JSON.parse(dataText)
      };
    })
    .filter(Boolean);
}

function completedRunLogs(logs = []) {
  const runs = [];
  for (const entry of logs) {
    if (entry?.event !== 'assistant_run_step') continue;
    if (entry.step === 1) runs.push([]);
    runs.at(-1)?.push(entry);
  }
  return runs.filter(run => run.at(-1)?.step === 8);
}

function assertRunSequence(run = []) {
  assert.deepEqual(run.map(entry => entry.step), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(run.map(entry => entry.state), [
    'received',
    'authorized',
    'reserved',
    'classified',
    'grounded',
    'generated',
    'validated',
    'completed'
  ]);
  assert.equal(new Set(run.map(entry => entry.request_id)).size, 1);
  assert.ok(run[0]?.request_id);
  const ioKeys = Object.keys(run[0]?.io || {});
  for (const [index, entry] of run.entries()) {
    assert.equal(entry.io?.orchestrator_reentries, 0);
    assert.ok(Number.isFinite(entry.latency_ms));
    assert.ok(Number.isFinite(entry.started_at_ms));
    assert.ok(Number.isFinite(entry.state_started_at_ms));
    if (index === 0) continue;
    for (const key of ioKeys) {
      assert.ok(
        Number(entry.io?.[key] || 0) >= Number(run[index - 1].io?.[key] || 0),
        `run I/O counter moved backwards: ${key}`
      );
    }
  }
  const finalIo = run.at(-1)?.io || {};
  assert.ok(finalIo.conversation_reads <= 1);
  assert.ok(finalIo.knowledge_reads <= 1);
  assert.ok(finalIo.model_calls <= 1);
  assert.ok(finalIo.completion_writes <= 1);
  assert.ok(finalIo.interaction_reservations <= 1);
  assert.ok(finalIo.tool_reads <= 2);
  assert.ok(finalIo.replay_reads <= 1);
}

async function withinDeadline(promise, deadline, code) {
  const remaining = Math.max(1, deadline - Date.now());
  let timer;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(topologyError(code)), remaining);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function passProbe(probes, id, details = {}) {
  probes.set(id, {
    id,
    status: 'pass',
    ...details
  });
}

function createQuietLogger() {
  return {
    log() {},
    warn() {},
    error() {}
  };
}

function readTimeoutMs(value) {
  const parsed = Number(value || 15_000);
  if (!Number.isFinite(parsed)) return 15_000;
  return Math.min(60_000, Math.max(5_000, Math.floor(parsed)));
}

function topologyError(code, details = {}) {
  const error = new Error(code);
  error.code = code;
  Object.assign(error, details);
  return error;
}

function isMainModule() {
  return process.argv[1]
    && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
}

async function main() {
  const json = process.argv.includes('--json');
  try {
    const report = await runInternalTopologyVerification();
    console.log(JSON.stringify(report, null, json ? 2 : 0));
  } catch (error) {
    const report = {
      schema_version: 'assistant.internal_topology_report.v1',
      status: 'fail',
      external_network: false,
      error: {
        code: error?.code || 'internal_topology_verification_failed',
        message: String(error?.message || 'internal topology verification failed')
      }
    };
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.error(`${report.error.code}: ${report.error.message}`);
    }
    process.exitCode = 1;
  }
}

if (isMainModule()) {
  await main();
}
