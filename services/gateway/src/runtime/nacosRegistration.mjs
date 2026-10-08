import net from 'node:net';
import tls from 'node:tls';
import { isLoopbackHostname } from '../security/secureEndpoint.mjs';
import { readBoundedResponseText } from '../http/readBoundedResponseText.mjs';

const NACOS_INSTANCE_API = '/nacos/v1/ns/instance';
const NACOS_BEAT_API = '/nacos/v1/ns/instance/beat';
const DEFAULT_BEAT_INTERVAL_MS = 5_000;
const MAX_NACOS_RESPONSE_BYTES = 1024 * 1024;

export function createNacosRegistrar(config = {}, options = {}) {
  const logger = options.logger || console;
  const clientFactory = options.clientFactory
    || ((clientOptions) => new DirectNacosHttpClient(clientOptions));
  const preflight = Object.hasOwn(options, 'preflight')
    ? options.preflight
    : (options.clientFactory ? null : defaultNacosPreflight);
  const healthCheck = options.healthCheck || (async () => {});
  const healthCheckIntervalMs = positiveInteger(options.healthCheckIntervalMs, 10_000);
  const state = {
    enabled: config.enabled === true,
    started: false,
    stopped: false,
    draining: false,
    registered: false,
    healthy: false,
    attempts: 0,
    lastError: null,
    lastClientWarning: null,
    clientConnectionLost: false,
    effectiveConfig: null,
    client: null,
    startPromise: null,
    monitorPromise: null,
    stopPromise: null,
    wake: null
  };

  function start(overrides = {}) {
    if (!state.enabled) {
      return Promise.resolve({ ok: true, skipped: true, reason: 'disabled' });
    }
    if (state.startPromise) return state.startPromise;

    const effectiveConfig = normalizeConfig(config, overrides);
    validateConfig(effectiveConfig);
    state.effectiveConfig = effectiveConfig;
    logger.info?.(
      'nacos_effective_config',
      safeEffectiveConfig(effectiveConfig, normalizeServerAddress(effectiveConfig.serverAddr, effectiveConfig.ssl))
    );
    state.started = true;
    state.stopped = false;
    state.draining = false;
    state.startPromise = registerUntilReady(effectiveConfig);
    return state.startPromise;
  }

  async function registerUntilReady(effectiveConfig) {
    let consecutiveFailures = 0;
    while (!state.stopped) {
      state.attempts += 1;
      try {
        await healthCheck();
        await registerHealthyInstance(effectiveConfig);
        if (!state.stopped && !state.monitorPromise) {
          state.monitorPromise = monitorRuntimeReadiness(effectiveConfig);
        }
        return state.stopped
          ? { ok: false, stopped: true }
          : { ok: true };
      } catch (error) {
        consecutiveFailures += 1;
        state.registered = false;
        state.healthy = false;
        state.lastError = sanitizeNacosError(error);
        logger.warn?.(
          'nacos_registration_retry',
          retryLogDetail(state.attempts, state.lastError)
        );
        await closeClient();
        if (!state.stopped) {
          await wait(retryDelay(effectiveConfig, consecutiveFailures));
        }
      }
    }
    return { ok: false, stopped: true };
  }

  async function monitorRuntimeReadiness(effectiveConfig) {
    while (!state.stopped) {
      await wait(healthCheckIntervalMs);
      if (state.stopped) break;

      try {
        await healthCheck();
      } catch (error) {
        await markRuntimeUnavailable(effectiveConfig, error);
        continue;
      }
      if (state.stopped) break;

      if (state.clientConnectionLost) {
        const clientError = state.lastClientWarning
          || discoveryError('nacos_heartbeat_connection_failed', 'connection_failed');
        state.clientConnectionLost = false;
        await markRuntimeUnavailable(effectiveConfig, clientError);
        continue;
      }

      if (state.registered) {
        state.healthy = true;
        state.lastError = null;
        continue;
      }

      state.attempts += 1;
      try {
        await registerHealthyInstance(effectiveConfig);
        logger.info?.('nacos_runtime_recovered', {
          attempt: state.attempts
        });
      } catch (error) {
        state.registered = false;
        state.healthy = false;
        state.lastError = sanitizeNacosError(error);
        logger.warn?.(
          'nacos_registration_retry',
          retryLogDetail(state.attempts, state.lastError)
        );
        await closeClient();
      }
    }
  }

  async function markRuntimeUnavailable(effectiveConfig, error) {
    const wasAvailable = state.registered || state.healthy;
    state.healthy = false;
    state.lastError = sanitizeNacosError(error);
    if (wasAvailable) {
      logger.warn?.('nacos_runtime_unready', {
        code: state.lastError.code,
        reason: state.lastError.reason
      });
    }
    if (state.registered && state.client) {
      await deregister(effectiveConfig).catch((deregisterError) => {
        const sanitized = sanitizeNacosError(deregisterError);
        logger.warn?.('nacos_deregister_failed', {
          code: sanitized.code,
          reason: sanitized.reason
        });
      });
    }
    state.registered = false;
    await closeClient();
  }

  async function registerHealthyInstance(effectiveConfig) {
    const address = normalizeServerAddress(effectiveConfig.serverAddr, effectiveConfig.ssl);
    state.lastClientWarning = null;
    await runPreflight(effectiveConfig, address);
    const client = await ensureClient(effectiveConfig, address);
    await withTimeout(
      client.registerInstance(
        effectiveConfig.serviceName,
        instance(effectiveConfig),
        effectiveConfig.group
      ),
      effectiveConfig.requestTimeoutMs,
      'nacos_register_timeout'
    );
    state.registered = true;
    state.healthy = true;
    state.lastError = null;
    state.lastClientWarning = null;
    state.clientConnectionLost = false;
  }

  async function runPreflight(effectiveConfig, address) {
    if (!preflight) return;
    const result = normalizePreflightResult(await preflight({
      serverList: address.serverList,
      ssl: address.ssl,
      timeoutMs: effectiveConfig.requestTimeoutMs
    }));
    const detail = {
      serverAddr: address.serverList,
      host: result.host,
      port: result.port,
      ssl: address.ssl,
      status: result.status,
      code: result.code,
      reason: result.reason
    };
    if (result.status === 'connected') {
      logger.info?.('nacos_preflight', detail);
      return;
    }
    logger.warn?.('nacos_preflight', detail);
    throw preflightError(result);
  }

  async function ensureClient(effectiveConfig, normalizedAddress = null) {
    if (state.client) return state.client;
    const address = normalizedAddress
      || normalizeServerAddress(effectiveConfig.serverAddr, effectiveConfig.ssl);
    const clientOptions = {
      logger: quietClientLogger(state),
      serverList: address.serverList,
      namespace: effectiveConfig.namespace,
      ssl: address.ssl,
      requestTimeoutMs: effectiveConfig.requestTimeoutMs
    };
    if (effectiveConfig.username && effectiveConfig.password) {
      clientOptions.username = effectiveConfig.username;
      clientOptions.password = effectiveConfig.password;
    }
    state.client = clientFactory(clientOptions);
    try {
      await withTimeout(
        state.client.ready(),
        effectiveConfig.requestTimeoutMs,
        'nacos_client_ready_timeout'
      );
      return state.client;
    } catch (error) {
      await closeClient();
      throw error;
    }
  }

  function assertReady() {
    if (!state.enabled) return;
    if (state.stopped || state.draining) {
      throw discoveryError('nacos_registration_stopped', 'stopped');
    }
    if (!state.registered || !state.healthy) {
      throw discoveryError(
        state.lastError?.code || 'nacos_registration_not_ready',
        state.lastError?.reason || 'not_ready'
      );
    }
  }

  function stop() {
    if (state.stopPromise) return state.stopPromise;
    state.stopped = true;
    state.draining = true;
    state.clientConnectionLost = false;
    wakeWaiter();
    state.stopPromise = Promise.resolve()
      .then(async () => {
        await Promise.resolve(state.startPromise).catch(() => null);
        await Promise.resolve(state.monitorPromise).catch(() => null);
        const effectiveConfig = state.effectiveConfig || normalizeConfig(config);
        if (
          effectiveConfig.deregisterOnShutdown
          && state.registered
          && state.client
        ) {
          await deregister(effectiveConfig).catch((error) => {
            const sanitized = sanitizeNacosError(error);
            logger.warn?.('nacos_deregister_failed', {
              code: sanitized.code,
              reason: sanitized.reason
            });
          });
        }
        await closeClient();
        state.registered = false;
        state.healthy = false;
        return { ok: true };
      });
    return state.stopPromise;
  }

  async function deregister(effectiveConfig) {
    await withTimeout(
      state.client.deregisterInstance(
        effectiveConfig.serviceName,
        instance(effectiveConfig),
        effectiveConfig.group
      ),
      effectiveConfig.requestTimeoutMs,
      'nacos_deregister_timeout'
    );
    state.registered = false;
    state.healthy = false;
  }

  async function closeClient() {
    const client = state.client;
    state.client = null;
    if (typeof client?.close === 'function') {
      await Promise.resolve(client.close()).catch(() => null);
    }
  }

  function wait(milliseconds) {
    if (state.stopped || milliseconds <= 0) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        state.wake = null;
        resolve();
      }, milliseconds);
      state.wake = () => {
        clearTimeout(timer);
        state.wake = null;
        resolve();
      };
    });
  }

  function wakeWaiter() {
    state.wake?.();
  }

  return {
    start,
    stop,
    assertReady,
    get status() {
      return {
        enabled: state.enabled,
        started: state.started,
        stopped: state.stopped,
        draining: state.draining,
        registered: state.registered,
        healthy: state.healthy,
        ephemeral: true,
        attempts: state.attempts,
        lastError: state.lastError
      };
    }
  };
}

function normalizeConfig(config = {}, overrides = {}) {
  return {
    enabled: config.enabled === true,
    serverAddr: String(config.serverAddr || '').trim(),
    ssl: config.ssl === true,
    namespace: String(config.namespace || '').trim(),
    username: String(config.username || '').trim(),
    password: String(config.password || ''),
    group: String(config.group || 'DEFAULT_GROUP').trim(),
    cluster: String(config.cluster || 'DEFAULT').trim(),
    serviceName: String(config.serviceName || 'customer-support-agent-gateway').trim(),
    ip: String(overrides.ip || config.ip || '').trim(),
    port: Number(overrides.port || config.port || 0),
    metadata: config.metadata && typeof config.metadata === 'object' ? config.metadata : {},
    requestTimeoutMs: positiveInteger(config.requestTimeoutMs, 3_000),
    retryInitialMs: positiveInteger(config.retryInitialMs, 1_000),
    retryMaxMs: positiveInteger(config.retryMaxMs, 30_000),
    deregisterOnShutdown: config.deregisterOnShutdown !== false,
    ephemeral: true
  };
}

function validateConfig(config) {
  if (!config.serverAddr) throw discoveryError('nacos_server_addr_required', 'config_missing');
  if (!config.namespace) throw discoveryError('nacos_namespace_required', 'config_missing');
  if (!config.group) throw discoveryError('nacos_group_required', 'config_missing');
  if (!config.cluster) throw discoveryError('nacos_cluster_required', 'config_missing');
  if (!config.serviceName) throw discoveryError('nacos_service_name_required', 'config_missing');
  if (!config.ip) throw discoveryError('nacos_ip_required', 'config_missing');
  if (!Number.isInteger(config.port) || config.port <= 0) {
    throw discoveryError('nacos_port_required', 'config_missing');
  }
  if (Boolean(config.username) !== Boolean(config.password)) {
    throw discoveryError('nacos_username_password_pair_required', 'config_missing');
  }
  const address = normalizeServerAddress(config.serverAddr, config.ssl);
  if (config.username && !address.ssl) {
    throw discoveryError('nacos_credentials_tls_required', 'config_invalid');
  }
  if (!address.ssl && !isLoopbackNacosServerList(address.serverList)) {
    throw discoveryError('nacos_tls_required', 'config_invalid');
  }
}

function isLoopbackNacosServerList(serverList) {
  return String(serverList || '').split(',').every((server) => {
    try {
      const url = new URL(`http://${server}`);
      return isLoopbackHostname(url.hostname);
    } catch {
      return false;
    }
  });
}

function normalizeServerAddress(value, fallbackSsl = false) {
  const items = String(value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!items.length) throw discoveryError('nacos_server_addr_required', 'config_missing');

  let ssl = fallbackSsl;
  let explicitProtocol = null;
  const servers = items.map((item) => {
    if (!item.includes('://')) {
      if (/[/?#]/u.test(item)) {
        throw discoveryError('nacos_server_addr_invalid', 'config_invalid');
      }
      return item;
    }
    let url;
    try {
      url = new URL(item);
    } catch {
      throw discoveryError('nacos_server_addr_invalid', 'config_invalid');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw discoveryError('nacos_server_addr_invalid', 'config_invalid');
    }
    if (!['', '/', '/nacos', '/nacos/'].includes(url.pathname)) {
      throw discoveryError('nacos_server_addr_path_invalid', 'config_invalid');
    }
    const protocolSsl = url.protocol === 'https:';
    if (explicitProtocol !== null && explicitProtocol !== protocolSsl) {
      throw discoveryError('nacos_server_addr_protocol_mismatch', 'config_invalid');
    }
    explicitProtocol = protocolSsl;
    ssl = protocolSsl;
    return `${formatHostname(url.hostname)}:${url.port || (protocolSsl ? '443' : '80')}`;
  });
  return {
    serverList: servers.join(','),
    ssl
  };
}

function formatHostname(hostname) {
  return hostname.includes(':') && !hostname.startsWith('[')
    ? `[${hostname}]`
    : hostname;
}

function instance(config) {
  return {
    ip: config.ip,
    port: config.port,
    clusterName: config.cluster,
    metadata: {
      application: config.serviceName,
      runtime: 'node',
      ...config.metadata
    },
    ephemeral: true,
    enabled: true,
    healthy: true,
    weight: 1
  };
}

class DirectNacosHttpClient {
  constructor(options = {}) {
    this.logger = options.logger || console;
    this.serverList = options.serverList || '';
    this.namespace = options.namespace || 'public';
    this.ssl = options.ssl === true;
    this.username = options.username || '';
    this.password = options.password || '';
    this.authToken = '';
    this.authTokenExpiresAt = 0;
    this.requestTimeoutMs = positiveInteger(options.requestTimeoutMs, 3_000);
    this.closed = false;
    this.heartbeatTimer = null;
    this.registration = null;
  }

  async ready() {}

  async registerInstance(serviceName, instanceValue, groupName = 'DEFAULT_GROUP') {
    const nacosServiceName = groupedServiceName(serviceName, groupName);
    this.registration = {
      serviceName,
      nacosServiceName,
      instance: instanceValue,
      groupName
    };
    await this.request(NACOS_INSTANCE_API, 'POST', instanceParams({
      namespace: this.namespace,
      serviceName: nacosServiceName,
      groupName,
      instance: instanceValue
    }));
    this.scheduleHeartbeat(DEFAULT_BEAT_INTERVAL_MS);
  }

  async deregisterInstance(serviceName, instanceValue, groupName = 'DEFAULT_GROUP') {
    const nacosServiceName = groupedServiceName(serviceName, groupName);
    this.clearHeartbeat();
    await this.request(NACOS_INSTANCE_API, 'DELETE', deregisterParams({
      namespace: this.namespace,
      serviceName: nacosServiceName,
      groupName,
      instance: instanceValue
    }));
    this.registration = null;
  }

  async close() {
    this.closed = true;
    this.clearHeartbeat();
  }

  scheduleHeartbeat(delayMs) {
    this.clearHeartbeat();
    if (this.closed || !this.registration) return;
    this.heartbeatTimer = setTimeout(() => {
      this.sendHeartbeat().catch((error) => {
        this.logger.error?.(error);
        this.scheduleHeartbeat(DEFAULT_BEAT_INTERVAL_MS);
      });
    }, positiveInteger(delayMs, DEFAULT_BEAT_INTERVAL_MS));
  }

  clearHeartbeat() {
    if (this.heartbeatTimer) {
      clearTimeout(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  async sendHeartbeat() {
    if (this.closed || !this.registration) return;
    const { nacosServiceName, groupName, instance: instanceValue } = this.registration;
    const body = await this.request(NACOS_BEAT_API, 'PUT', heartbeatParams({
      namespace: this.namespace,
      serviceName: nacosServiceName,
      groupName,
      instance: instanceValue
    }));
    let nextDelayMs = DEFAULT_BEAT_INTERVAL_MS;
    try {
      const parsed = JSON.parse(body || '{}');
      nextDelayMs = positiveInteger(parsed.clientBeatInterval, DEFAULT_BEAT_INTERVAL_MS);
    } catch {
      nextDelayMs = DEFAULT_BEAT_INTERVAL_MS;
    }
    this.scheduleHeartbeat(nextDelayMs);
  }

  async request(api, method, params) {
    const endpoints = parseServerList(this.serverList);
    if (!endpoints.length) {
      throw discoveryError('nacos_server_addr_required', 'config_missing');
    }
    let lastError;
    for (const endpoint of endpoints) {
      try {
        const headers = {};
        if (this.username && this.password) {
          headers.Authorization = `Bearer ${await this.accessToken(endpoint)}`;
        }
        return await requestNacosEndpoint({
          endpoint,
          ssl: this.ssl,
          api,
          method,
          params,
          headers,
          timeoutMs: this.requestTimeoutMs
        });
      } catch (error) {
        lastError = error;
      }
    }
    if (lastError) {
      this.logger.warn?.(lastError);
      throw lastError;
    }
    throw discoveryError('nacos_http_request_failed', 'unknown');
  }

  async accessToken(endpoint) {
    if (this.authToken && Date.now() < this.authTokenExpiresAt) return this.authToken;
    const body = new URLSearchParams({
      username: this.username,
      password: this.password
    }).toString();
    const raw = await requestNacosEndpoint({
      endpoint,
      ssl: this.ssl,
      api: '/nacos/v1/auth/login',
      method: 'POST',
      params: {},
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeoutMs: this.requestTimeoutMs
    });
    let response;
    try {
      response = JSON.parse(raw);
    } catch {
      throw discoveryError('nacos_auth_token_unavailable', 'auth_rejected');
    }
    const token = String(response.accessToken || response.access_token || '');
    if (!token) throw discoveryError('nacos_auth_token_unavailable', 'auth_rejected');
    const tokenTtlSeconds = positiveInteger(response.tokenTtl || response.token_ttl, 18_000);
    this.authToken = token;
    this.authTokenExpiresAt = Date.now() + Math.max(1_000, tokenTtlSeconds * 1_000 - 60_000);
    return token;
  }
}

function instanceParams({ namespace, serviceName, groupName, instance: instanceValue }) {
  return {
    namespaceId: namespace,
    serviceName,
    groupName,
    clusterName: instanceValue.clusterName,
    ip: instanceValue.ip,
    port: String(instanceValue.port),
    weight: String(instanceValue.weight),
    enabled: instanceValue.enabled ? 'true' : 'false',
    healthy: instanceValue.healthy ? 'true' : 'false',
    ephemeral: instanceValue.ephemeral ? 'true' : 'false',
    metadata: JSON.stringify(instanceValue.metadata || {})
  };
}

function deregisterParams({ namespace, serviceName, groupName, instance: instanceValue }) {
  return {
    namespaceId: namespace,
    serviceName,
    groupName,
    clusterName: instanceValue.clusterName,
    ip: instanceValue.ip,
    port: String(instanceValue.port),
    ephemeral: instanceValue.ephemeral !== false ? 'true' : 'false'
  };
}

function heartbeatParams({ namespace, serviceName, groupName, instance: instanceValue }) {
  const beat = {
    serviceName,
    ip: instanceValue.ip,
    port: instanceValue.port,
    cluster: instanceValue.clusterName,
    weight: instanceValue.weight,
    metadata: instanceValue.metadata || {},
    scheduled: true
  };
  return {
    namespaceId: namespace,
    serviceName,
    groupName,
    ip: instanceValue.ip,
    port: String(instanceValue.port),
    beat: JSON.stringify(beat)
  };
}

function groupedServiceName(serviceName, groupName) {
  return String(serviceName || '').includes('@@')
    ? serviceName
    : `${groupName}@@${serviceName}`;
}

async function requestNacosEndpoint({
  endpoint,
  ssl,
  api,
  method,
  params,
  body,
  headers = {},
  timeoutMs
}) {
  const origin = `${ssl ? 'https' : 'http'}://${formatHostname(endpoint.host)}:${endpoint.port}`;
  const url = new URL(`${origin}${api}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) {
      url.searchParams.set(key, String(value));
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), positiveInteger(timeoutMs, 3_000));
  try {
    const response = await fetch(url, {
      method,
      headers: {
        'Accept-Encoding': 'gzip,deflate,sdch',
        'Client-Version': 'Nacos-Node-Http-Client:1.0.0',
        'Request-Module': 'Naming',
        ...headers
      },
      ...(body === undefined ? {} : { body }),
      redirect: 'error',
      signal: controller.signal
    });
    let responseBody;
    try {
      responseBody = await readBoundedResponseText(response, MAX_NACOS_RESPONSE_BYTES);
    } catch (error) {
      if (error?.code !== 'response_body_too_large') throw error;
      const oversized = new Error('nacos_http_response_too_large');
      oversized.code = 'nacos_http_response_too_large';
      oversized.api = `${method} ${api}`;
      throw oversized;
    }
    if (response.status === 200 || response.status === 304) {
      return responseBody;
    }
    throw nacosHttpError({
      api,
      method,
      status: response.status
    });
  } catch (error) {
    if (error?.name === 'AbortError') {
      const timeout = discoveryError('nacos_http_timeout', 'tcp_timeout');
      timeout.api = `${method} ${api}`;
      throw timeout;
    }
    if (error?.api) throw error;
    throw nacosNetworkError(error, `${method} ${api}`);
  } finally {
    clearTimeout(timer);
  }
}

function nacosNetworkError(errorValue, api) {
  const error = new Error('nacos_http_network_error');
  error.name = errorValue?.name || 'NacosNetworkException';
  error.code = errorValue?.cause?.code || errorValue?.code;
  error.cause = error.code;
  error.api = api;
  return error;
}

function nacosHttpError({ api, method, status }) {
  const error = new Error(`nacos_http_${status}`);
  error.name = 'NacosException';
  error.status = status;
  error.api = `${method} ${api}`;
  return error;
}

function retryDelay(config, consecutiveFailures) {
  const multiplier = 2 ** Math.min(8, Math.max(0, consecutiveFailures - 1));
  return Math.min(config.retryMaxMs, config.retryInitialMs * multiplier);
}

function positiveInteger(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function withTimeout(promise, timeoutMs, code) {
  let timer;
  return Promise.race([
    Promise.resolve(promise),
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(discoveryError(code, 'timeout')), timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

function quietClientLogger(state) {
  const record = (error) => {
    const warning = sanitizeNacosError(error);
    state.lastClientWarning = warning;
    if (
      isRegistrationFailure(warning.reason)
      && !state.stopped
      && !state.draining
    ) {
      state.clientConnectionLost = true;
      state.registered = false;
      state.healthy = false;
      state.lastError = warning;
      state.wake?.();
    }
  };
  return {
    debug() {},
    info() {},
    warn: record,
    error: record
  };
}

function sanitizeNacosError(errorValue) {
  let code = String(errorValue?.code || errorValue?.name || 'nacos_error');
  const status = Number.isInteger(errorValue?.status) ? errorValue.status : null;
  const text = [
    errorValue?.message || errorValue || '',
    code,
    errorValue?.cause?.code
  ].filter(Boolean).join(' ');
  let reason = errorValue?.reason || 'unknown';
  if (status === 401 || status === 403 || /forbidden|unauthorized|auth|user not found/iu.test(text)) {
    reason = 'auth_rejected';
  } else if (status !== null && status >= 400) {
    reason = 'http_rejected';
  } else if (/namespace/iu.test(text)) {
    reason = 'namespace_rejected';
  } else if (/ENOTFOUND|EAI_AGAIN/iu.test(text)) {
    reason = 'dns_failed';
  } else if (/ECONNREFUSED/iu.test(text)) {
    reason = 'tcp_refused';
  } else if (/ETIMEDOUT|timeout/iu.test(text)) {
    reason = 'tcp_timeout';
  } else if (/EHOSTUNREACH|ENETUNREACH/iu.test(text)) {
    reason = 'network_unreachable';
  } else if (/EPROTO|TLS|SSL|certificate|handshake/iu.test(text)) {
    reason = 'tls_failed';
  } else if (/no server available|after all servers/iu.test(text)) {
    reason = 'no_server_available';
  } else if (/connection|socket|network/iu.test(text)) {
    reason = 'connection_failed';
  }
  if (isConnectionFailure(reason) && ['Error', 'nacos_error'].includes(code)) {
    code = 'nacos_connection_failed';
  }
  return {
    code,
    status,
    reason,
    cause: typeof errorValue?.cause === 'string' ? errorValue.cause : errorValue?.code
  };
}

function retryLogDetail(attempt, error) {
  return {
    attempt,
    code: error.code,
    status: error.status,
    cause: error.cause,
    reason: error.reason,
  };
}

function safeEffectiveConfig(config, address) {
  return {
    serverAddr: address.serverList,
    ssl: address.ssl,
    namespace: config.namespace,
    group: config.group,
    serviceName: config.serviceName,
    ip: config.ip,
    port: config.port
  };
}

async function defaultNacosPreflight({ serverList, ssl, timeoutMs }) {
  const endpoints = parseServerList(serverList);
  let lastResult = {
    status: 'connection_failed',
    reason: 'connection_failed'
  };
  for (const endpoint of endpoints) {
    const result = await probeNacosEndpoint({
      ...endpoint,
      ssl,
      timeoutMs
    });
    if (result.status === 'connected') return result;
    lastResult = result;
  }
  return lastResult;
}

function parseServerList(serverList) {
  return String(serverList || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map(parseServerEndpoint);
}

function parseServerEndpoint(value) {
  const bracketed = /^\[([^\]]+)\](?::(\d+))?$/u.exec(value);
  if (bracketed) {
    return {
      host: bracketed[1],
      port: Number(bracketed[2] || 8848)
    };
  }
  const portMatch = /^(.*):(\d+)$/u.exec(value);
  if (portMatch && !portMatch[1].includes(':')) {
    return {
      host: portMatch[1],
      port: Number(portMatch[2])
    };
  }
  return {
    host: value,
    port: 8848
  };
}

function probeNacosEndpoint({ host, port, ssl, timeoutMs }) {
  return new Promise((resolve) => {
    let settled = false;
    let socket;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      socket?.destroy();
      resolve({
        host,
        port,
        ...result
      });
    };
    socket = ssl
      ? tls.connect({
        host,
        port,
        servername: host
      })
      : net.connect({
        host,
        port
      });
    socket.setTimeout(positiveInteger(timeoutMs, 3_000));
    socket.once(ssl ? 'secureConnect' : 'connect', () => finish({
      status: 'connected',
      reason: 'connected'
    }));
    socket.once('timeout', () => finish({
      status: 'tcp_timeout',
      code: 'ETIMEDOUT',
      reason: 'tcp_timeout'
    }));
    socket.once('error', (error) => finish(classifyPreflightError(error)));
  });
}

function classifyPreflightError(error) {
  const code = String(error?.code || error?.name || 'nacos_preflight_error');
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return { status: 'dns_failed', code, reason: 'dns_failed' };
  }
  if (code === 'ECONNREFUSED') {
    return { status: 'tcp_refused', code, reason: 'tcp_refused' };
  }
  if (code === 'ETIMEDOUT') {
    return { status: 'tcp_timeout', code, reason: 'tcp_timeout' };
  }
  if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
    return { status: 'network_unreachable', code, reason: 'network_unreachable' };
  }
  if (/ERR_TLS|EPROTO|CERT|TLS|SSL/iu.test(code)) {
    return { status: 'tls_failed', code, reason: 'tls_failed' };
  }
  return { status: 'connection_failed', code, reason: 'connection_failed' };
}

function normalizePreflightResult(result) {
  return {
    host: result?.host,
    port: result?.port,
    status: result?.status || result?.reason || 'connection_failed',
    code: result?.code,
    reason: result?.reason || result?.status || 'connection_failed'
  };
}

function preflightError(result) {
  const error = discoveryError('nacos_preflight_failed', result.reason || result.status);
  error.cause = result.code;
  return error;
}

function isConnectionFailure(reason) {
  return [
    'connection_failed',
    'dns_failed',
    'tcp_refused',
    'tcp_timeout',
    'network_unreachable',
    'tls_failed',
    'no_server_available'
  ].includes(reason);
}

function isRegistrationFailure(reason) {
  return isConnectionFailure(reason)
    || [
      'auth_rejected',
      'http_rejected',
      'namespace_rejected'
    ].includes(reason);
}

function discoveryError(code, reason = 'unknown') {
  const error = new Error(code);
  error.code = code;
  error.reason = reason;
  error.statusCode = 503;
  return error;
}
