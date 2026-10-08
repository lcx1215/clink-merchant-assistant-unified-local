import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL, URL } from 'node:url';
import { loadConfig } from './config.mjs';
import { createOrchestrator } from './agent/orchestrator.mjs';
import {
  assertAssistantRequestEnvelope,
  stripBrowserIdentityFields
} from './agent/assistantFlow.mjs';
import { localizedText } from './agent/language.mjs';
import { sanitizePageContextText } from './agent/contextAudit.mjs';
import {
  customerVisibleReply,
  hasUnsafeExecutionClaim
} from './runtime/modelOutput.mjs';
import { createDefaultRuntime } from './runtime/defaultRuntime.mjs';
import { createEventLoopMonitor } from './runtime/eventLoopMonitor.mjs';
import { createNacosRegistrar } from './runtime/nacosRegistration.mjs';
import { supportedModelProviders } from './runtime/modelProviders/index.mjs';
import {
  authErrorResponse,
  verifyCustomerSupportAgentGatewayAuth
} from './security/gatewayAuth.mjs';
import {
  createIdentityProviderResolver,
  isIdentityProviderBaseUrl
} from './security/identityProviderResolver.mjs';
import {
  createLocalDemoGatewayAuth,
  createLocalDemoIdentityResolver
} from './security/localDemoAuth.mjs';
import {
  canReadExactRuntimeScopedRecord,
  hasCompleteIdentityScope,
  identityScopeFromRecord,
  normalizeIdentityScope
} from './security/identityScope.mjs';
import { isLoopbackHostname } from './security/secureEndpoint.mjs';
import { normalizePublicDocumentationUrl } from './agent/publicSources.mjs';
import {
  advanceRunContext,
  assertRunIoBudget,
  createRunContext,
  logRunContextStep,
  recordRunIo
} from './agent/runContext.mjs';
import { createWorkflowIoTracker } from './agent/workflowIo.mjs';
import { createRequestAbortContext } from './http/requestAbort.mjs';
import { createSseWriter } from './http/sseWriter.mjs';
import {
  abortReason,
  isRequestAbort,
  withOptionalAbortSignal
} from './shared/abort.mjs';
import { safeCorrelationId } from './shared/strings.mjs';

const DOCUMENTATION_HOME_SOURCE = Object.freeze({
  title: 'Documentation',
  label: 'Documentation',
  kind: 'knowledge'
});
const SERVICE_NAME = 'customer-support-agent-gateway';
const STREAM_REPLY_BOUNDARY = /[\n。！？!?；;，,、：:]/u;

export function createGatewayServer(options = {}) {
  const config = options.config || loadConfig();
  const runtime = options.runtime || createDefaultRuntime(config);
  const orchestrator = options.orchestrator || createOrchestrator(config, runtime);
  const runLogger = typeof options.runLogger === 'function'
    ? options.runLogger
    : (line) => console.log(line);
  const eventLoopMonitor = options.eventLoopMonitor || createEventLoopMonitor({
    enabled: config.workflowEnhancements?.eventLoopMetricsEnabled,
    logger: runLogger
  });
  const recordSseBackpressure = () => eventLoopMonitor.recordBackpressure?.();

  const runStoreReady = configureRuntimeRunStore({ config, options, runtime });
  const knowledgeReady = configureKnowledgeReadiness(runtime);
  const modelReady = configureModelReadiness(runtime);
  const runtimeReady = configureRuntimeReadiness({
    config,
    runStoreReady,
    knowledgeReady,
    modelReady
  });
  const gatewayAuthVerifier = options.gatewayAuthVerifier
    || (config.localDemo?.enabled
      ? createLocalDemoGatewayAuth(config)
      : verifyCustomerSupportAgentGatewayAuth);
  const identityResolver = options.identityResolver
    || options.identityProviderResolver
    || (config.localDemo?.enabled
      ? createLocalDemoIdentityResolver(config)
      : createConfiguredIdentityProviderResolver(config));
  let startupModelReadiness = Promise.resolve();
  const requestReady = async () => {
    assertRuntimeConfigReady(config);
    await runStoreReady();
    await knowledgeReady();
    await startupModelReadiness;
    if (typeof identityResolver !== 'function') {
      throw runtimeConfigError('identity_resolver_not_configured');
    }
  };
  const serviceReady = async () => {
    await runtimeReady();
    if (typeof identityResolver !== 'function') {
      throw runtimeConfigError('identity_resolver_not_configured');
    }
    if (config.gatewayAuth?.production === true) {
      if (typeof identityResolver.assertReady !== 'function') {
        throw runtimeConfigError('identity_provider_readiness_check_not_configured');
      }
      await identityResolver.assertReady();
    }
  };
  let serviceDiscoveryReady = async () => {};
  const applicationReady = async () => {
    await serviceReady();
    await serviceDiscoveryReady();
  };

  const server = http.createServer(async (req, res) => {
    let requestAbort = createRequestAbortContext();
    let requestActivity = null;
    let requestId = crypto.randomUUID();
    let workflowIo = null;
    try {
      if (config.localDemo?.enabled && !isAllowedLocalDemoRequest(req, server)) {
        return sendJson(res, 403, {
          ok: false,
          error: { code: 'local_demo_origin_rejected' }
        });
      }
      const requestBase = config.localDemo?.enabled
        ? `http://${req.headers.host}`
        : `http://${req.headers.host || 'localhost'}`;
      const url = new URL(req.url, requestBase);
      const route = resolveRoute(url.pathname);
      const tracksRunContext = ['/assistant/query', '/assistant/query-stream'].includes(route.path);
      requestActivity = eventLoopMonitor.trackRequest?.({
        sse: req.method === 'POST'
          && route.agentApi
          && route.path === '/assistant/query-stream'
      });
      requestAbort = createRequestAbortContext({
        enabled: tracksRunContext && config.workflowEnhancements?.requestAbortEnabled,
        req,
        res,
        onAbort(reason) {
          eventLoopMonitor.recordCancellation?.();
          runLogger(JSON.stringify({
            event: 'assistant_request_cancelled',
            request_id: requestId,
            reason: String(reason?.code || 'client_disconnected')
          }));
        }
      });

      if (req.method === 'GET' && ['/health', '/healthz'].includes(route.path)) {
        try {
          await applicationReady();
        } catch (error) {
          return sendJson(res, 503, {
            ok: false,
            service: SERVICE_NAME,
            error: publicErrorCode(error, 503)
          });
        }
        return sendJson(res, 200, {
          ok: true,
          service: SERVICE_NAME,
          engine: config.agentEngine,
          api_version: 'v1'
        });
      }

      if (
        req.method === 'GET'
        && ['/livez', '/startupz', '/actuator/health/liveness'].includes(route.path)
      ) {
        return sendJson(res, 200, {
          status: 'UP',
          service: SERVICE_NAME
        });
      }

      if (
        req.method === 'GET'
        && ['/readyz', '/actuator/health', '/actuator/health/readiness'].includes(route.path)
      ) {
        try {
          await applicationReady();
        } catch {
          return sendJson(res, 503, {
            status: 'DOWN',
            service: SERVICE_NAME
          });
        }
        return sendJson(res, 200, {
          status: 'UP',
          service: SERVICE_NAME
        });
      }

      if (req.method === 'GET' && route.path === '/favicon.ico') {
        return sendText(res, 204, '', 'image/x-icon');
      }

      if (!route.agentApi || !isAllowedAssistantApiRoute(req.method, route.path)) {
        return sendJson(res, 404, {
          ok: false,
          error: 'not_found'
        });
      }

      if (config.localDemo?.enabled && req.method === 'POST' && !isJsonRequest(req)) {
        return sendJson(res, 415, {
          ok: false,
          error: { code: 'application_json_required' }
        });
      }

      if (req.method === 'GET' && isConversationHistoryRoute(route.path)) {
        const auth = await gatewayAuthVerifier(withOptionalAbortSignal({
          headers: req.headers,
          identityResolver
        }, requestAbort.signal));
        if (!auth.ok) {
          logGatewayAuthRejection(runLogger, route.path, auth);
          return sendJson(res, auth.statusCode || 401, authErrorResponse(auth));
        }
        if (!hasCompleteIdentityScope(auth.authContext)) {
          logGatewayAuthRejection(runLogger, route.path, {
            statusCode: 401,
            reason: 'identity_rejected'
          });
          return sendJson(res, 401, authErrorResponse({
            reason: 'identity_rejected',
            message: 'The authenticated identity was rejected.'
          }));
        }

        if (route.path === '/assistant/conversations') {
          const conversations = await runtime.conversations.list({
            limit: url.searchParams.get('limit') || undefined,
            cursor: url.searchParams.get('cursor') || '',
            q: url.searchParams.get('q') || '',
            exact_identity_scope: true,
            auth_context: auth.authContext
          });
          if (!Array.isArray(conversations?.conversations)) {
            throw runtimeConfigError('conversation_history_unavailable');
          }
          return sendJson(res, 200, publicConversationListProjection(conversations));
        }

        const conversation = await runtime.conversations.get({
          conversation_id: route.path.slice('/assistant/conversations/'.length),
          limit: url.searchParams.get('limit') || '50',
          cursor: url.searchParams.get('cursor') || '',
          page_direction: 'forward',
          exact_identity_scope: true,
          auth_context: auth.authContext
        });
        if (!Array.isArray(conversation?.turns)) {
          throw runtimeConfigError('conversation_history_unavailable');
        }
        const visibleTurns = conversation.turns.filter(turn => (
          canReadExactRuntimeScopedRecord(
            identityScopeFromRecord(turn),
            auth.authContext
          )
        ));
        if (visibleTurns.length === 0) {
          return sendJson(res, 404, {
            ok: false,
            error: 'not_found'
          });
        }
        return sendJson(res, 200, publicConversationDetailProjection({
          ...conversation,
          turns: visibleTurns,
          ...(conversation.pagination && typeof conversation.pagination === 'object'
            ? { pagination: { ...conversation.pagination, returned: visibleTurns.length } }
            : {})
        }));
      }

      const { json } = await readJson(req, config.http);
      const requestInput = assertAssistantRequestEnvelope(
        stripBrowserIdentityFields(json),
        { requireMessage: route.path !== '/assistant/context-cards' }
      );
      requestId = safeCorrelationId(requestInput.request_id || requestInput.requestId);
      requestInput.request_id = requestId;
      workflowIo = tracksRunContext
        ? createWorkflowIoTracker({
            runContext: createRunContext({
              requestId,
              ioDetailEnabled: config.workflowEnhancements?.ioDetailEnabled
            }),
            ioLogger: runLogger,
            onStep(context, status) {
              emitRunStep(context, runLogger, status);
            }
          })
        : null;
      workflowIo?.emitStep();
      let runContext = workflowIo?.current() || null;
      const auth = workflowIo
        ? await workflowIo.run('gateway_auth', () => gatewayAuthVerifier(withOptionalAbortSignal({
            headers: req.headers,
            identityResolver
          }, requestAbort.signal)), {
            statusForResult: result => result.ok ? 'ok' : 'error',
            reasonForResult: result => result.reason || ''
          })
        : await gatewayAuthVerifier(withOptionalAbortSignal({
            headers: req.headers,
            identityResolver
          }, requestAbort.signal));
      if (!auth.ok) {
        if (!workflowIo) logGatewayAuthRejection(runLogger, route.path, auth);
        return sendWorkflowJson(res, auth.statusCode || 401, authErrorResponse(auth), workflowIo);
      }
      if (workflowIo) {
        workflowIo.advance('authorized');
        runContext = workflowIo.current();
      }

      try {
        if (workflowIo) {
          await workflowIo.run('request_readiness', requestReady);
        } else {
          await requestReady();
        }
      } catch (error) {
        return sendWorkflowJson(res, 503, {
          ok: false,
          service: SERVICE_NAME,
          error: publicErrorCode(error, 503)
        }, workflowIo);
      }

      const gatewayAuthContext = auth.authContext || null;
      if (req.method === 'POST' && route.path === '/assistant/query') {
        const input = withGatewayAuthContext(
          requestInput,
          gatewayAuthContext
        );
        const endpoint = '/v1/assistant/query';
        const reservation = await workflowIo.run(
          'interaction_reservation',
          () => reserveAssistantInteraction(runtime, { endpoint, input })
        );
        workflowIo.count('interaction_reservations');
        workflowIo.advance('reserved');
        runContext = workflowIo.current();
        if (reservation?.replay === true) {
          completeReplayRunContext(runContext, runLogger);
          return sendWorkflowJson(
            res,
            Number(reservation.http_status) || 200,
            publicAnswerProjection(reservation.response || {}),
            workflowIo
          );
        }
        if (reservation?.in_progress === true) {
          throw interactionInProgressError();
        }
        let answer;
        try {
          answer = await orchestrator.askAssistant(input, withOptionalAbortSignal({
            runContext,
            workflowIo,
            onRunStep(context) {
              emitRunStep(context, runLogger);
            }
          }, requestAbort.signal));
          answer = prepareAnswerForCompletion(answer, {
            runContext,
            runLogger,
            config
          });
          workflowIo.replace(answer.run_context);
          if (requestAbort.signal?.aborted) {
            throw abortReason(requestAbort.signal);
          }
        } catch (error) {
          if (isRequestAbort(error, requestAbort.signal)) {
            if (error?.runContext) workflowIo.replace(error.runContext);
            await releaseAssistantInteractionWithIo(
              runtime,
              reservation,
              workflowIo
            ).catch(() => null);
            return null;
          }
          try {
            await workflowIo.run(
              'interaction_commit',
              () => recordAssistantFailureInteraction(runtime, {
                endpoint,
                input,
                reservation,
                error,
                runContext: error?.runContext || runContext,
                runLogger,
                config
              })
            );
          } catch {
            await releaseAssistantInteractionWithIo(
              runtime,
              reservation,
              workflowIo
            ).catch(() => null);
          }
          throw error;
        }
        try {
          await workflowIo.run('interaction_commit', () => recordAssistantInteraction(runtime, {
            endpoint,
            input,
            answer,
            reservation
          }));
        } catch (error) {
          await releaseAssistantInteractionWithIo(
            runtime,
            reservation,
            workflowIo
          ).catch(() => null);
          throw error;
        }
        answer = {
          ...answer,
          run_context: workflowIo.current()
        };
        const completedAnswer = completeAnswerRunContext(answer, {
          config,
          runLogger
        });
        workflowIo.replace(completedAnswer.run_context);
        return sendWorkflowJson(res, 200, publicAnswerProjection(completedAnswer), workflowIo);
      }

      if (req.method === 'POST' && route.path === '/assistant/query-stream') {
        const endpoint = '/v1/assistant/query-stream';
        const input = withGatewayAuthContext(
          requestInput,
          gatewayAuthContext
        );
        const reservation = await workflowIo.run(
          'interaction_reservation',
          () => reserveAssistantInteraction(runtime, { endpoint, input })
        );
        workflowIo.count('interaction_reservations');
        workflowIo.advance('reserved');
        runContext = workflowIo.current();
        if (reservation?.replay === true) {
          completeReplayRunContext(runContext, runLogger);
          return await sendAssistantReplayStream({
            res,
            answer: publicAnswerProjection(reservation.response || {}),
            backpressureEnabled: config.workflowEnhancements?.sseBackpressureEnabled,
            config,
            onBackpressure: recordSseBackpressure,
            signal: requestAbort.signal,
            workflowIo
          });
        }
        if (reservation?.in_progress === true) {
          throw interactionInProgressError();
        }
        return await sendAssistantQueryStream({
          res,
          orchestrator,
          runtime,
          input,
          reservation,
          runContext,
          runLogger,
          config,
          onBackpressure: recordSseBackpressure,
          workflowIo,
          signal: requestAbort.signal
        });
      }

      if (req.method === 'POST' && route.path === '/assistant/context-cards') {
        const cards = await orchestrator.suggestContextCards(withGatewayAuthContext(
          requestInput,
          gatewayAuthContext
        ));
        return sendJson(res, 200, publicContextCardsProjection(cards));
      }

      return sendJson(res, 404, {
        ok: false,
        error: 'not_found'
      });
    } catch (error) {
      if (isRequestAbort(error, requestAbort.signal)) return null;
      const status = Number.isInteger(error.statusCode) ? error.statusCode : 500;
      if (res.destroyed || res.writableEnded) return null;
      return sendJson(res, status, {
        ok: false,
        error: publicErrorCode(error, status)
      });
    } finally {
      requestAbort.close();
      requestActivity?.close();
    }
  });
  server.once('close', () => {
    eventLoopMonitor.close?.();
  });
  server.modelReady = modelReady;
  server.knowledgeReady = knowledgeReady;
  server.runtimeReady = runtimeReady;
  server.requestReady = requestReady;
  server.serviceReady = serviceReady;
  server.setStartupModelReadiness = (readiness) => {
    startupModelReadiness = Promise.resolve(readiness).catch(() => null);
  };
  server.setServiceDiscoveryReady = (check) => {
    serviceDiscoveryReady = typeof check === 'function' ? check : async () => {};
  };
  return server;
}

export function assertRuntimeConfigReady(config = {}) {
  const runtimeTable = String(
    config.dynamoDb?.runtimeTable
      || config.runStore?.dynamoDb?.runtimeTable
      || ''
  ).trim();
  const runtimeStoreProvider = String(
    config.runtimeStore?.provider || (runtimeTable ? 'dynamodb' : 'memory')
  ).trim().toLowerCase();

  if (!['memory', 'dynamodb'].includes(runtimeStoreProvider)) {
    throw runtimeConfigError('runtime_store_provider_not_supported');
  }
  if (runtimeStoreProvider === 'dynamodb' && !runtimeTable) {
    throw runtimeConfigError('dynamodb_runtime_table_not_configured');
  }
  if (runtimeStoreProvider === 'dynamodb') {
    const retentionDays = Number(
      config.dynamoDb?.retentionDays ?? config.runStore?.dynamoDb?.retentionDays
    );
    const retentionConfigured = config.dynamoDb?.retentionDaysConfigured
      ?? config.runStore?.dynamoDb?.retentionDaysConfigured
      ?? Number.isInteger(retentionDays);
    if (!retentionConfigured) {
      throw runtimeConfigError('dynamodb_retention_days_not_configured');
    }
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 36_500) {
      throw runtimeConfigError('dynamodb_retention_days_invalid');
    }
  }
  if (config.gatewayAuth?.production !== true) return;

  const configuredKnowledgePaths = (Array.isArray(config.knowledgePaths)
    ? config.knowledgePaths
    : [config.knowledgePath])
    .map(value => String(value || '').trim())
    .filter(Boolean)
    .map(value => path.resolve(value));
  const bundledExampleKnowledge = path.resolve(
    config.packageRoot || process.cwd(),
    'knowledge/support-knowledge.example.json'
  );
  if (configuredKnowledgePaths.includes(bundledExampleKnowledge)) {
    throw runtimeConfigError('example_knowledge_not_allowed_in_production');
  }
  if (config.knowledge?.enabled === false || configuredKnowledgePaths.length === 0) {
    throw runtimeConfigError('knowledge_source_not_configured');
  }

  const modelProvider = String(config.model?.provider || 'openai-compatible')
    .trim()
    .toLowerCase();
  if (!supportedModelProviders().includes(modelProvider)) {
    throw runtimeConfigError('model_provider_not_supported');
  }
  if (!['openai-compatible', 'anthropic-compatible'].includes(modelProvider)) {
    throw runtimeConfigError('production_model_provider_not_supported');
  }
  if (modelProvider === 'anthropic-compatible') {
    const anthropicBaseUrl = String(config.anthropic?.baseUrl || '').trim();
    const anthropicApiKey = String(config.anthropic?.apiKey || '').trim();
    if (!anthropicBaseUrl) {
      throw runtimeConfigError('anthropic_base_url_not_configured');
    }
    if (!String(config.anthropic?.model || '').trim()) {
      throw runtimeConfigError('anthropic_model_not_configured');
    }
    if (!anthropicApiKey && !isLoopbackUrl(anthropicBaseUrl)) {
      throw runtimeConfigError('anthropic_api_key_not_configured');
    }
  } else if (modelProvider === 'openai-compatible') {
    const modelApiKey = String(config.llm?.apiKey || '').trim();
    if (!modelApiKey) {
      throw runtimeConfigError('model_api_key_not_configured');
    }
    if (!['default', 'messages'].includes(String(config.llm?.requestVariant || 'default'))) {
      throw runtimeConfigError('model_request_variant_invalid');
    }
  }

  const regionConfigured = Boolean(
    config.dynamoDb?.regionConfigured
      || config.runStore?.dynamoDb?.regionConfigured
  );
  if (runtimeStoreProvider === 'dynamodb' && !regionConfigured) {
    throw runtimeConfigError('dynamodb_region_not_configured');
  }
}

function isLoopbackUrl(value) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === '127.0.0.1'
      || hostname === 'localhost'
      || hostname === '::1';
  } catch {
    return false;
  }
}

export function startGatewayServer(options = {}) {
  const config = options.config || loadConfig();
  const server = createGatewayServer({
    ...options,
    config
  });
  const logger = options.logger || console;
  const nacosRegistrar = options.nacosRegistrar || createNacosRegistrar(config.nacos, {
    clientFactory: options.nacosClientFactory,
    healthCheck: server.serviceReady,
    logger,
    now: options.now
  });
  server.nacosRegistration = nacosRegistrar;
  server.setServiceDiscoveryReady(() => nacosRegistrar.assertReady());
  server.once('close', () => {
    server.nacosRegistrationStop ||= nacosRegistrar.stop().catch(() => null);
  });

  if (options.installSignalHandlers === true) {
    installGatewayShutdownHandlers({ server, logger, nacosRegistrar });
  }

  const startupModelReadiness = Promise.resolve()
    .then(() => server.modelReady())
    .catch((error) => {
      logger.warn?.('gateway_startup_model_readiness_blocked', {
        code: error?.code || 'model_provider_not_ready'
      });
      return null;
    });
  server.startupModelReadiness = startupModelReadiness;
  server.setStartupModelReadiness(startupModelReadiness);
  const startupKnowledgeReadiness = Promise.resolve()
    .then(() => server.knowledgeReady());
  startupKnowledgeReadiness
    .then((result) => {
      logger.info?.('gateway_startup_knowledge_ready', result);
    })
    .catch((error) => {
      logger.warn?.('gateway_startup_knowledge_readiness_blocked', {
        code: error?.code || 'knowledge_not_ready'
      });
    });
  server.startupKnowledgeReadiness = startupKnowledgeReadiness;

  const listenHost = options.listenHost
    || (config.localDemo?.enabled ? '127.0.0.1' : '');
  const listenArgs = listenHost
    ? [config.port, listenHost]
    : [config.port];
  server.listen(...listenArgs, () => {
    const address = server.address();
    const listenedPort = address && typeof address === 'object' ? address.port : config.port;
    if (typeof logger.log === 'function') {
      logger.log(`${SERVICE_NAME} listening on :${listenedPort}`);
    }
    server.nacosRegistrationStart = startNacosRegistrationWhenReady({
      server,
      nacosRegistrar,
      port: listenedPort,
      logger,
      retryMs: positiveStartupRetryMs(options.nacosStartupRetryMs),
      startupKnowledgeReadiness,
      startupModelReadiness
    });
  });
  return server;
}

function positiveStartupRetryMs(value) {
  const retryMs = Number(value);
  return Number.isFinite(retryMs) && retryMs >= 1
    ? Math.min(Math.floor(retryMs), 30_000)
    : 1_000;
}

async function startNacosRegistrationWhenReady({
  server,
  nacosRegistrar,
  port,
  logger,
  retryMs,
  startupKnowledgeReadiness,
  startupModelReadiness
} = {}) {
  let initialAttempt = true;
  while (server.listening) {
    try {
      if (initialAttempt) {
        await Promise.all([startupKnowledgeReadiness, startupModelReadiness]);
        initialAttempt = false;
      } else {
        await Promise.all([server.knowledgeReady(), server.modelReady()]);
      }
    } catch (error) {
      initialAttempt = false;
      logger.warn?.('nacos_registration_blocked', {
        code: error?.code || 'nacos_registration_error',
        reason: error?.reason || 'unknown'
      });
      if (!await waitForStartupRetry(server, retryMs)) return null;
      continue;
    }

    try {
      return await nacosRegistrar.start({ port });
    } catch (error) {
      logger.warn?.('nacos_registration_blocked', {
        code: error?.code || 'nacos_registration_error',
        reason: error?.reason || 'unknown'
      });
      return null;
    }
  }
  return null;
}

function waitForStartupRetry(server, retryMs) {
  if (!server.listening) return Promise.resolve(false);
  return new Promise((resolve) => {
    const finish = (shouldRetry) => {
      clearTimeout(timer);
      server.removeListener('close', handleClose);
      resolve(shouldRetry);
    };
    const handleClose = () => finish(false);
    const timer = setTimeout(() => finish(server.listening), retryMs);
    timer.unref?.();
    server.once('close', handleClose);
  });
}

if (isMainModule()) {
  startGatewayServer({ installSignalHandlers: true });
}

function installGatewayShutdownHandlers({ server, logger, nacosRegistrar }) {
  let shuttingDown = false;
  const handleSignal = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const exitCode = signal === 'SIGINT' ? 130 : 143;
    const forceExit = setTimeout(() => process.exit(exitCode), 5_000);
    if (typeof forceExit.unref === 'function') forceExit.unref();
    server.nacosRegistrationStop = nacosRegistrar.stop();
    server.nacosRegistrationStop.then(() => closeServer(server)).then(() => {
      process.exit(exitCode);
    }).catch((error) => {
      if (typeof logger?.warn === 'function') {
        logger.warn('gateway_shutdown_error', {
          code: error?.code || 'shutdown_error'
        });
      }
      process.exit(exitCode);
    });
  };
  process.once('SIGTERM', handleSignal);
  process.once('SIGINT', handleSignal);
}

function closeServer(server) {
  if (!server.listening) return Promise.resolve();
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

function configureRuntimeRunStore({ config, options, runtime }) {
  if (options.configureRunStore === false) {
    return async () => {};
  }

  const configure = runtime.runs?.configure;
  let configured = typeof configure !== 'function';
  let configurePromise = null;

  return async () => {
    if (!configured) {
      if (!configurePromise) {
        configurePromise = Promise.resolve()
          .then(() => configure.call(runtime.runs, config.runStore))
          .then((result) => {
            configured = true;
            return result;
          })
          .finally(() => {
            configurePromise = null;
          });
      }
      await configurePromise;
    }
    if (typeof runtime.runs?.ready === 'function') {
      await runtime.runs.ready();
    }
  };
}

function configureRuntimeReadiness({
  config,
  runStoreReady,
  knowledgeReady,
  modelReady
} = {}) {
  return async () => {
    assertRuntimeConfigReady(config);
    await runStoreReady();
    await knowledgeReady();
    await modelReady();
  };
}

function configureKnowledgeReadiness(runtime = {}) {
  let readinessPromise = null;

  return async () => {
    if (typeof runtime?.knowledge?.warmup !== 'function') {
      return { ok: true, skipped: true };
    }
    if (!readinessPromise) {
      readinessPromise = Promise.resolve()
        .then(() => runtime.knowledge.warmup())
        .catch((error) => {
          readinessPromise = null;
          throw error;
        });
    }
    return readinessPromise;
  };
}

function configureModelReadiness(runtime = {}) {
  let readinessPromise = null;

  return async () => {
    if (typeof runtime?.model?.ready !== 'function') {
      return { ok: true, skipped: true };
    }
    if (!readinessPromise) {
      readinessPromise = Promise.resolve()
        .then(() => runtime.model.ready())
        .catch((error) => {
          readinessPromise = null;
          throw error;
        });
    }
    return readinessPromise;
  };
}

function runtimeConfigError(code) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = 503;
  return error;
}

async function readJson(req, { maxBodyBytes } = {}) {
  const raw = await readRawBody(req, { maxBodyBytes });
  return {
    raw,
    json: parseJsonBody(raw)
  };
}

async function readRawBody(req, { maxBodyBytes } = {}) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.byteLength;
    if (Number.isFinite(maxBodyBytes) && totalBytes > maxBodyBytes) {
      const error = new Error('request_body_too_large');
      error.code = 'request_body_too_large';
      error.statusCode = 413;
      throw error;
    }
    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf8');
}

function parseJsonBody(raw) {
  if (!raw) {
    const error = new Error('empty_json_body');
    error.code = 'empty_json_body';
    error.statusCode = 400;
    throw error;
  }
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error('invalid_json_body');
    error.code = 'invalid_json_body';
    error.statusCode = 400;
    throw error;
  }
}

function publicErrorCode(error, status) {
  if (typeof error?.code === 'string' && /^[a-z0-9_.-]+$/i.test(error.code)) {
    return error.code;
  }
  return status >= 500 ? 'internal_error' : 'invalid_request';
}

function sendJson(res, status, value, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-customer-support-agent-version': 'v1',
    ...securityHeaders(),
    ...extraHeaders
  });
  res.end(`${JSON.stringify(value, null, 2)}\n`);
}

function sendText(res, status, value, contentType, extraHeaders = {}) {
  res.writeHead(status, {
    'content-type': contentType,
    'x-customer-support-agent-version': 'v1',
    ...securityHeaders(),
    ...extraHeaders
  });
  res.end(value);
}

function sendWorkflowJson(res, status, value, workflowIo) {
  sendJson(res, status, value);
  workflowIo?.record('response_write', {
    status: 'ok',
    attempts: 1,
    latencyMs: 0
  });
}

async function sendAssistantQueryStream({
  res,
  orchestrator,
  runtime,
  input,
  reservation,
  runContext,
  runLogger,
  config,
  onBackpressure,
  workflowIo,
  signal
} = {}) {
  beginSse(res);
  const sseWriter = createSseWriter({
    res,
    requestId: input?.request_id || null,
    signal,
    backpressureEnabled: config?.workflowEnhancements?.sseBackpressureEnabled,
    onBackpressure
  });
  await sseWriter.writeEvent('start', {
    schema_version: 'assistant.query_stream.v1',
    request_id: input?.request_id || null
  });
  const emitStreamStatus = createStreamStatusEmitter({
    requestId: input?.request_id || null,
    sseWriter
  });
  const streamWorkflowIo = createStreamWorkflowIo({
    emitStreamStatus,
    workflowIo
  });

  let interactionCommitted = false;
  try {
    let answer = await orchestrator.askAssistant(input, withOptionalAbortSignal({
      runContext,
      workflowIo: streamWorkflowIo,
      onRunStep(context) {
        emitRunStep(context, runLogger);
        emitStreamStatus(context);
      },
      onReplyDelta() {
        // Provider deltas are unvalidated candidate text until the interaction commits.
      }
    }, signal));
    answer = prepareAnswerForCompletion(answer, {
      runContext,
      runLogger,
      config,
      onRunStep: emitStreamStatus
    });
    workflowIo?.replace(answer.run_context);
    if (signal?.aborted) throw abortReason(signal);
    if (workflowIo) {
      await workflowIo.run('interaction_commit', () => recordAssistantInteraction(runtime, {
        endpoint: '/v1/assistant/query-stream',
        input,
        answer,
        reservation
      }));
      answer = {
        ...answer,
        run_context: workflowIo.current()
      };
    } else {
      await recordAssistantInteraction(runtime, {
        endpoint: '/v1/assistant/query-stream',
        input,
        answer,
        reservation
      });
    }
    interactionCommitted = true;
    answer = completeAnswerRunContext(answer, {
      config,
      runLogger,
      onRunStep: emitStreamStatus
    });
    workflowIo?.replace(answer.run_context);
    const projected = publicAnswerProjection(answer);
    const requestId = projected?.request_id || answer?.request_id || input?.request_id || null;
    const finalReply = String(projected?.reply || '');
    if (finalReply) {
      await writeCommittedReply({
        config,
        reply: finalReply,
        signal,
        sseWriter
      });
    }
    if (!res.destroyed && !res.writableEnded) {
      await sseWriter.writeEvent('done', {
        schema_version: 'assistant.query_stream_done.v1',
        request_id: requestId,
        answer: projected
      });
      res.end();
      workflowIo?.record('response_write', {
        status: 'ok',
        attempts: 1,
        latencyMs: 0
      });
    }
    return null;
  } catch (error) {
    if (isRequestAbort(error, signal)) {
      if (error?.runContext) workflowIo?.replace(error.runContext);
      if (!interactionCommitted) {
        await releaseAssistantInteractionWithIo(
          runtime,
          reservation,
          workflowIo
        ).catch(() => null);
      }
      return null;
    }
    if (interactionCommitted) {
      workflowIo?.record('response_write', {
        status: 'error',
        attempts: 1,
        latencyMs: 0,
        reason: publicErrorCode(error, Number(error?.statusCode) || 500)
      });
      if (!res.destroyed && !res.writableEnded) res.end();
      return null;
    }
    const recordFailure = () => recordAssistantFailureInteraction(runtime, {
      endpoint: '/v1/assistant/query-stream',
      input,
      reservation,
      error,
      runContext: error?.runContext || runContext,
      runLogger,
      config,
      customerVisible: true,
      onRunStep: emitStreamStatus
    });
    let failedAnswer = null;
    try {
      failedAnswer = await (
        workflowIo
          ? workflowIo.run('interaction_commit', recordFailure)
          : recordFailure()
      );
    } catch {
      await releaseAssistantInteractionWithIo(
        runtime,
        reservation,
        workflowIo
      ).catch(() => null);
    }
    if (!res.destroyed && !res.writableEnded) {
      if (failedAnswer?.reply) {
        const projected = publicAnswerProjection(failedAnswer);
        await writeCommittedReply({
          config,
          reply: projected.reply,
          signal,
          sseWriter
        });
        await sseWriter.writeEvent('done', {
          schema_version: 'assistant.query_stream_done.v1',
          request_id: projected.request_id || input?.request_id || null,
          answer: projected
        });
      } else {
        await sseWriter.writeEvent('error', {
          schema_version: 'assistant.query_stream_error.v1',
          ok: false,
          error: {
            code: publicErrorCode(error, Number(error?.statusCode) || 500),
            message: publicErrorMessage(error)
          }
        });
      }
      res.end();
      workflowIo?.record('response_write', {
        status: 'ok',
        attempts: 1,
        latencyMs: 0
      });
    }
    return null;
  } finally {
    sseWriter.close();
  }
}

function beginSse(res) {
  res.socket?.setNoDelay?.(true);
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-store, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
    'x-customer-support-agent-version': 'v1',
    ...securityHeaders()
  });
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
}

function publicErrorMessage(error = {}) {
  const status = Number(error?.statusCode) || 500;
  if (status >= 500) return 'Assistant stream failed.';
  return String(error?.message || 'Assistant stream failed.').slice(0, 200);
}

function stripApiVersion(pathname) {
  if (pathname === '/v1') return '/';
  if (pathname.startsWith('/v1/')) return pathname.slice(3);
  return pathname;
}

function resolveRoute(pathname = '') {
  const requestPath = String(pathname || '/');
  if (requestPath === '/v1' || requestPath.startsWith('/v1/')) {
    return {
      agentApi: true,
      path: decodeConversationHistoryPath(stripApiVersion(requestPath))
    };
  }
  return {
    agentApi: false,
    path: decodeConversationHistoryPath(requestPath)
  };
}

function decodeConversationHistoryPath(pathname) {
  const detailPrefix = '/assistant/conversations/';
  if (!pathname.startsWith(detailPrefix)) return pathname;
  const encodedId = pathname.slice(detailPrefix.length);
  if (!encodedId || encodedId.includes('/')) return pathname;
  try {
    return `${detailPrefix}${decodeURIComponent(encodedId)}`;
  } catch {
    return pathname;
  }
}

function isAllowedAssistantApiRoute(method, routePath) {
  const normalizedMethod = String(method || '').toUpperCase();
  if (normalizedMethod === 'GET' && isConversationHistoryRoute(routePath)) {
    return true;
  }
  return [
    { method: 'POST', path: '/assistant/query' },
    { method: 'POST', path: '/assistant/query-stream' },
    { method: 'POST', path: '/assistant/context-cards' }
  ].some(route => route.method === normalizedMethod && route.path === routePath);
}

function isConversationHistoryRoute(routePath) {
  if (routePath === '/assistant/conversations') return true;
  const detailPrefix = '/assistant/conversations/';
  if (!routePath.startsWith(detailPrefix)) return false;
  const conversationId = routePath.slice(detailPrefix.length);
  return /^[a-z0-9][a-z0-9._:-]{0,179}$/i.test(conversationId);
}

function logGatewayAuthRejection(runLogger, routePath, auth = {}) {
  if (typeof runLogger !== 'function') return;
  const route = routePath === '/assistant/conversations'
    ? '/assistant/conversations'
    : isConversationHistoryRoute(routePath)
      ? '/assistant/conversations/:conversationId'
      : routePath === '/assistant/context-cards'
        ? '/assistant/context-cards'
        : routePath === '/assistant/query'
          ? '/assistant/query'
          : routePath === '/assistant/query-stream'
            ? '/assistant/query-stream'
            : '/assistant/unknown';
  const status = Number(auth.statusCode);
  const reason = String(auth.reason || 'gateway_auth_failed');

  try {
    runLogger(JSON.stringify({
      event: 'gateway_auth_rejected',
      route,
      status: Number.isInteger(status) && status >= 400 && status < 600 ? status : 401,
      reason: /^[a-z0-9_]{1,80}$/iu.test(reason) ? reason : 'gateway_auth_failed'
    }));
  } catch {
    // Audit logging must never replace the fail-closed authorization response.
  }
}

function securityHeaders() {
  return {
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff'
  };
}

async function recordAssistantInteraction(runtime, input = {}) {
  assertAtomicInteractionStore(runtime);
  const event = assistantResponseEvent(input);
  const conversation = {
    ...input,
    public_response: publicAnswerProjection(input.answer)
  };
  return runtime.interactions.record({
    conversation,
    event,
    reservation: input.reservation
  });
}

async function reserveAssistantInteraction(runtime, input = {}) {
  assertAtomicInteractionStore(runtime);
  return runtime.interactions.reserve(input);
}

async function releaseAssistantInteraction(runtime, reservation) {
  if (typeof runtime?.interactions?.release !== 'function') return {
    ok: true,
    skipped: true,
    reason: 'release_not_configured'
  };
  return runtime.interactions.release({ reservation });
}

async function releaseAssistantInteractionWithIo(runtime, reservation, workflowIo) {
  const release = () => releaseAssistantInteraction(runtime, reservation);
  if (!workflowIo) return release();
  return workflowIo.run('interaction_release', release, {
    statusForResult: result => (
      result?.skipped === true || result?.released === false
        ? 'skipped'
        : 'ok'
    ),
    reasonForResult: result => result?.reason || ''
  });
}

function assertAtomicInteractionStore(runtime) {
  if (
    typeof runtime?.interactions?.reserve !== 'function'
    || typeof runtime?.interactions?.record !== 'function'
  ) {
    throw runtimeConfigError('atomic_interaction_store_not_configured');
  }
}

function prepareAnswerForCompletion(answer = {}, {
  runContext,
  runLogger,
  config,
  onRunStep
} = {}) {
  let context = answer.run_context || runContext;
  if (!context) return answer;
  for (const state of ['classified', 'grounded', 'generated', 'validated']) {
    if (context.state === state) continue;
    const currentIndex = ['received', 'authorized', 'reserved', 'classified', 'grounded', 'generated', 'validated', 'completed']
      .indexOf(context.state);
    const targetIndex = ['received', 'authorized', 'reserved', 'classified', 'grounded', 'generated', 'validated', 'completed']
      .indexOf(state);
    if (currentIndex >= targetIndex) continue;
    context = advanceRunContext(context, state);
    emitRunStep(context, runLogger);
    onRunStep?.(context);
  }
  context = recordRunIo(context, 'completion_writes');
  assertRunIoBudget(context, {
    strict: Boolean(config?.runContext?.strictIoBudget)
  });
  return {
    ...answer,
    run_context: context
  };
}

function completeAnswerRunContext(answer = {}, {
  config,
  runLogger,
  onRunStep
} = {}) {
  const context = answer.run_context;
  if (!context) return answer;
  assertRunIoBudget(context, {
    strict: Boolean(config?.runContext?.strictIoBudget)
  });
  const completed = advanceRunContext(context, 'completed');
  emitRunStep(completed, runLogger);
  onRunStep?.(completed);
  return {
    ...answer,
    run_context: completed
  };
}

async function recordAssistantFailureInteraction(runtime, {
  endpoint,
  input,
  reservation,
  error,
  runContext,
  runLogger,
  config,
  customerVisible = false,
  onRunStep
} = {}) {
  const statusCode = Number.isInteger(error?.statusCode) ? error.statusCode : 500;
  const publicResponse = {
    ok: false,
    error: publicErrorCode(error, statusCode)
  };
  const failedAnswer = prepareFailedAnswerForCompletion({
    input,
    publicResponse,
    runContext,
    runLogger,
    config,
    customerVisible,
    onRunStep
  });
  await runtime.interactions.record({
    conversation: {
      endpoint,
      input,
      answer: failedAnswer,
      terminal_status: 'failed',
      http_status: customerVisible ? 200 : statusCode,
      public_response: customerVisible
        ? publicAnswerProjection(failedAnswer)
        : publicResponse
    },
    event: assistantResponseEvent({
      endpoint,
      input,
      answer: failedAnswer,
      terminalStatus: 'failed'
    }),
    reservation
  });
  const completedRunContext = completeFailedRunContext(failedAnswer.run_context, {
    config,
    runLogger,
    onRunStep
  });
  return {
    ...failedAnswer,
    run_context: completedRunContext
  };
}

function prepareFailedAnswerForCompletion({
  input = {},
  publicResponse = {},
  runContext,
  runLogger,
  config,
  customerVisible = false,
  onRunStep
} = {}) {
  let context = runContext;
  for (const state of ['classified', 'grounded', 'generated', 'validated']) {
    const currentIndex = runStateIndex(context?.state);
    const targetIndex = runStateIndex(state);
    if (currentIndex >= targetIndex) continue;
    context = advanceRunContext(context, state);
    emitRunStep(context, runLogger, 'failed');
    onRunStep?.(context, 'failed');
  }
  context = recordRunIo(context, 'completion_writes');
  assertRunIoBudget(context, {
    strict: Boolean(config?.runContext?.strictIoBudget)
  });
  return {
    schema_version: 'assistant.response.v1',
    request_id: input.request_id || null,
    idempotency_key: input.idempotency_key || null,
    mode: customerVisible ? 'answer' : 'error',
    product: config?.assistant?.product || 'Customer Support',
    reply: customerVisible
      ? localizedText('model_degraded', input.response_language)
      : '',
    intent: 'general_support',
    needs_handoff: customerVisible,
    model_status: {
      degraded: true,
      reason: publicResponse.error || 'provider_error'
    },
    run_context: context
  };
}

function completeFailedRunContext(context, {
  config,
  runLogger,
  onRunStep
} = {}) {
  assertRunIoBudget(context, {
    strict: Boolean(config?.runContext?.strictIoBudget)
  });
  const completed = advanceRunContext(context, 'completed');
  emitRunStep(completed, runLogger, 'failed');
  onRunStep?.(completed, 'failed');
  return completed;
}

function runStateIndex(state) {
  return [
    'received',
    'authorized',
    'reserved',
    'classified',
    'grounded',
    'generated',
    'validated',
    'completed'
  ].indexOf(state);
}

function emitRunStep(context, runLogger, status = 'ok') {
  if (!context || typeof runLogger !== 'function') return;
  logRunContextStep(context, {
    logger: runLogger,
    status
  });
}

function createStreamStatusEmitter({ requestId, sseWriter } = {}) {
  const seen = new Set();
  return function emitStreamStatus(context, status = 'ok') {
    const step = Number(context?.step);
    const state = String(context?.state || '').trim();
    if (!Number.isInteger(step) || !state || seen.has(step)) return;
    seen.add(step);
    sseWriter.writeEvent('status', {
      schema_version: 'assistant.query_stream_status.v1',
      request_id: requestId || context?.request_id || null,
      step,
      state,
      status
    }).catch(() => null);
  };
}

function createStreamWorkflowIo({ emitStreamStatus, workflowIo } = {}) {
  if (!workflowIo || typeof emitStreamStatus !== 'function') return workflowIo;
  return {
    advance(nextState, status = 'ok') {
      const context = workflowIo.advance(nextState, status);
      emitStreamStatus(context, status);
      return context;
    },
    count(...args) {
      return workflowIo.count(...args);
    },
    current() {
      return workflowIo.current();
    },
    emitStep(status = 'ok') {
      const context = workflowIo.emitStep(status);
      emitStreamStatus(context, status);
      return context;
    },
    record(...args) {
      return workflowIo.record(...args);
    },
    replace(...args) {
      return workflowIo.replace(...args);
    },
    run(...args) {
      return workflowIo.run(...args);
    }
  };
}

async function writeCommittedReply({
  config,
  reply,
  signal,
  sseWriter
} = {}) {
  const chunks = splitCommittedReply(reply, {
    maxChars: config?.workflowEnhancements?.sseReplyChunkChars
  });
  const delayMs = committedReplyDelayMs(config, chunks.length);
  for (let index = 0; index < chunks.length; index += 1) {
    await sseWriter.pushDelta(chunks[index]);
    await sseWriter.flush();
    if (index < chunks.length - 1 && delayMs > 0) {
      await waitForCommittedReplyPace(delayMs, signal);
    }
  }
}

function splitCommittedReply(value, { maxChars = 4 } = {}) {
  const max = Math.max(2, Math.min(48, Math.round(Number(maxChars) || 4)));
  const min = Math.max(1, Math.floor(max / 2));
  const chunks = [];
  let current = [];
  for (const char of Array.from(String(value || ''))) {
    current.push(char);
    if (
      current.length >= max
      || (current.length >= min && STREAM_REPLY_BOUNDARY.test(char))
    ) {
      chunks.push(current.join(''));
      current = [];
    }
  }
  if (current.length > 0) chunks.push(current.join(''));
  return chunks;
}

function committedReplyDelayMs(config, chunkCount) {
  if (!Number.isFinite(chunkCount) || chunkCount <= 1) return 0;
  const configured = config?.workflowEnhancements || {};
  const baseDelay = Math.max(0, Math.min(80, Math.round(
    Number(configured.sseReplyChunkDelayMs) || 0
  )));
  const maxDelay = Math.max(0, Math.min(3_000, Math.round(
    Number(configured.sseReplyMaxDelayMs) || 0
  )));
  if (baseDelay <= 0 || maxDelay <= 0) return 0;
  return Math.max(1, Math.min(baseDelay, Math.floor(maxDelay / (chunkCount - 1))));
}

function waitForCommittedReplyPace(delayMs, signal) {
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', handleAbort);
      resolve();
    }, delayMs);
    timer.unref?.();
    const handleAbort = () => {
      clearTimeout(timer);
      reject(abortReason(signal));
    };
    signal?.addEventListener?.('abort', handleAbort, { once: true });
  });
}

function completeReplayRunContext(runContext, runLogger) {
  let context = recordRunIo(runContext, 'replay_reads');
  for (const state of ['classified', 'grounded', 'generated', 'validated', 'completed']) {
    context = advanceRunContext(context, state);
    emitRunStep(context, runLogger);
  }
  assertRunIoBudget(context);
  return context;
}

function interactionInProgressError() {
  const error = new Error('dynamodb_interaction_in_progress');
  error.code = 'dynamodb_interaction_in_progress';
  error.statusCode = 409;
  return error;
}

async function sendAssistantReplayStream({
  res,
  answer = {},
  signal,
  backpressureEnabled = false,
  config,
  onBackpressure,
  workflowIo
} = {}) {
  beginSse(res);
  const requestId = answer.request_id || null;
  const sseWriter = createSseWriter({
    res,
    requestId,
    signal,
    backpressureEnabled,
    onBackpressure
  });
  try {
    await sseWriter.writeEvent('start', {
      schema_version: 'assistant.query_stream.v1',
      request_id: requestId
    });
    await writeCommittedReply({
      config,
      reply: String(answer.reply || ''),
      signal,
      sseWriter
    });
    await sseWriter.writeEvent('done', {
      schema_version: 'assistant.query_stream_done.v1',
      request_id: requestId,
      answer
    });
    res.end();
    workflowIo?.record('response_write', {
      status: 'ok',
      attempts: 1,
      latencyMs: 0
    });
    return null;
  } finally {
    sseWriter.close();
  }
}

function assistantResponseEvent({
  endpoint = '',
  input = {},
  answer = {},
  terminalStatus = 'completed'
} = {}) {
  const identityScope = safeGatewayAuthContext(input.auth_context || input.identity_scope || {});
  const sessionId = String(
    input.session_id
      || input.sessionId
      || input.conversation?.session_id
      || input.conversation?.sessionId
      || ''
  );
  const conversationId = String(
    input.conversation_id
      || input.conversationId
      || input.conversation?.conversation_id
      || input.conversation?.conversationId
      || input.conversation?.id
      || sessionId
      || ''
  );
  const requestId = String(answer.request_id || input.request_id || input.requestId || '');

  return {
    request_id: requestId,
    caller: input.caller || '',
    auth_context: identityScope,
    identity_scope: identityScope,
    event: {
      event_type: `assistant.response.${terminalStatus}`,
      session_id: sessionId,
      conversation_id: conversationId,
      assistant_request_id: requestId,
      page_context: input.page_context || input.pageContext || {},
      payload: {
        endpoint,
        intent: answer.intent || '',
        mode: answer.mode || '',
        has_reliable_answer: Boolean(answer.has_reliable_answer),
        model_degraded: Boolean(answer.model_status?.degraded)
      }
    }
  };
}

function publicAnswerProjection(answer = {}) {
  const sources = publicAnswerSourcesProjection(answer);
  const handoff = publicAnswerHandoffProjection(answer);
  const normalizedReply = customerVisibleReply(
    sanitizePageContextText(answer.reply, 4_000)
  ).reply;
  return {
    schema_version: 'assistant.response.v1',
    request_id: publicOpaqueId(answer.request_id, 120, null),
    idempotency_key: publicOpaqueId(answer.idempotency_key, 300, null),
    mode: publicSourceText(answer.mode, 40) || 'answer',
    product: publicSourceText(answer.product, 120) || 'Customer Support',
    reply: hasUnsafeExecutionClaim(normalizedReply)
      ? localizedText('execution_boundary')
      : normalizedReply,
    intent: publicSourceText(answer.intent, 80) || 'general_support',
    model_status: publicModelStatusProjection(answer.model_status),
    needs_handoff: Boolean(handoff),
    evidence: sources.map(({ id, title, url, kind }) => ({
      id,
      title,
      source: kind,
      url,
      citation_allowed: true,
      visibility: 'customer'
    })),
    actions: publicAnswerActionsProjection(answer.actions),
    session: publicSessionProjection(answer.session),
    sources,
    ...(handoff ? { handoff } : {})
  };
}

function publicAnswerActionsProjection(actions = []) {
  return (Array.isArray(actions) ? actions : [])
    .filter((action) => action?.type === 'open_url')
    .map((action) => {
      const url = normalizePublicSourceUrl(action.url);
      return url ? {
        type: 'open_url',
        label: publicSourceText(action.label, 200) || publicSourceTitle(new URL(url)),
        url
      } : null;
    })
    .filter(Boolean)
    .slice(0, 4);
}

function publicSessionProjection(session = {}) {
  const safeSession = session && typeof session === 'object' ? session : {};
  return {
    schema_version: 'assistant.session.v1',
    id: publicOpaqueId(safeSession.id, 180),
    status: ['active', 'closed'].includes(String(safeSession.status || ''))
      ? String(safeSession.status)
      : 'active',
    request_id: publicCorrelationId(safeSession.request_id, null),
    conversation_id: publicOpaqueId(safeSession.conversation_id, 180, null)
  };
}

function publicAnswerHandoffProjection(answer = {}) {
  if (answer.handoff?.recommended === true || answer.needs_handoff === true) {
    const source = answer.handoff?.recommended === true
      ? answer.handoff
      : answer.handoff_decision || {};
    const priority = ['P0', 'P1', 'P2'].includes(String(source.priority || ''))
      ? String(source.priority)
      : '';
    const type = [
      'sensitive_or_high_risk',
      'production_incident_or_high_impact',
      'human_authority_or_judgment_required',
      'agent_unable_to_resolve_reliably',
      'explicit_human_request'
    ].includes(String(source.type || ''))
      ? String(source.type)
      : '';
    const reason = /^[a-z0-9_]{1,80}$/i.test(String(source.reason || ''))
      ? String(source.reason)
      : '';
    return {
      recommended: true,
      ...(priority ? { priority } : {}),
      ...(type ? { type } : {}),
      ...(reason ? { reason } : {})
    };
  }
  return null;
}

function publicModelStatusProjection(value = {}) {
  const degraded = Boolean(value.degraded);
  return {
    degraded,
    ...(degraded && value.reason ? { reason: publicModelDegradationReason(value.reason) } : {})
  };
}

function publicModelDegradationReason(reason = '') {
  const text = String(reason || '').toLowerCase();
  if ([
    'timeout',
    'no_grounding',
    'missing_model_config',
    'model_queue_full',
    'model_queue_timeout',
    'answer_boundary_replaced'
  ].includes(text)) return text;
  return 'provider_error';
}

function publicAnswerSourcesProjection(answer = {}) {
  const rawItems = Array.isArray(answer.citations) && answer.citations.length > 0
    ? answer.citations
    : (Array.isArray(answer.evidence) ? answer.evidence : []);
  const seen = new Map();
  const projected = [];
  for (const item of rawItems) {
    const card = publicAnswerSourceProjection(item);
    if (!card) continue;
    const signature = card.url;
    if (seen.has(signature)) continue;
    seen.set(signature, projected.length);
    projected.push(card);
    if (projected.length >= 4) break;
  }
  return projected;
}

function publicAnswerSourceProjection(item = {}) {
  if (!item || typeof item !== 'object') return null;
  if (item.citation_allowed !== true && item.visibility !== 'customer') return null;
  const url = normalizePublicSourceUrl(item.url);
  if (!url) return null;
  const parsedUrl = new URL(url);
  return {
    id: publicSourceText(item.id, 200) || url,
    title: publicSourceText(item.title, 200)
      || publicSourceTitle(parsedUrl),
    label: publicSourceText(item.label, 80) || DOCUMENTATION_HOME_SOURCE.label,
    kind: DOCUMENTATION_HOME_SOURCE.kind,
    url
  };
}

function publicSourceText(value, maxLength) {
  return sanitizePageContextText(value, maxLength);
}

function publicSourceTitle(url) {
  const rawSegment = String(url.pathname || '')
    .split('/')
    .filter(Boolean)
    .at(-1) || '';
  if (!rawSegment) return DOCUMENTATION_HOME_SOURCE.title;

  let segment = rawSegment;
  try {
    segment = decodeURIComponent(rawSegment);
  } catch {
    return DOCUMENTATION_HOME_SOURCE.title;
  }
  return publicSourceText(segment.replace(/[-_]+/g, ' '), 200)
    || DOCUMENTATION_HOME_SOURCE.title;
}

function normalizePublicSourceUrl(value) {
  return normalizePublicDocumentationUrl(value);
}

function publicContextCardsProjection(envelope = {}) {
  return {
    schema_version: 'assistant.context_cards.v1',
    request_id: publicCorrelationId(envelope.request_id, null),
    cards: (Array.isArray(envelope.cards) ? envelope.cards : [])
      .slice(0, 4)
      .map(publicContextCardProjection)
  };
}

function publicContextCardProjection(card = {}) {
  const label = publicContextCardText(card.label || card.question, 120, '建议问题');
  const question = publicContextCardText(card.question || card.label, 500, label);
  return {
    id: publicContextCardText(card.id, 120),
    label,
    question,
    intent: 'general_support',
    action: {
      type: 'ask_assistant',
      label: publicContextCardText(card.action?.label || card.label || card.question, 120, label),
      question: publicContextCardText(card.action?.question || card.question || card.label, 500, question)
    }
  };
}

function publicContextCardText(value, maxLength, fallback = '') {
  if (typeof value !== 'string') return fallback;
  return sanitizePageContextText(value, maxLength) || fallback;
}

function publicCorrelationId(value, fallback = '') {
  return publicOpaqueId(value, 120, fallback);
}

function publicOpaqueId(value, maxLength, fallback = '') {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) return fallback;
  const candidate = value.trim();
  if (!candidate || candidate.length > maxLength
    || !/^[a-z0-9][a-z0-9._:-]*$/iu.test(candidate)) return fallback;
  const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu;
  const withoutUuid = candidate.replace(uuidPattern, 'safe-uuid-token');
  return sanitizePageContextText(withoutUuid, maxLength) === withoutUuid ? candidate : fallback;
}

function publicConversationListProjection(envelope = {}) {
  return {
    schema_version: 'assistant.conversations.list.v2',
    request_id: publicCorrelationId(envelope.request_id, null),
    conversations: (Array.isArray(envelope.conversations)
      ? envelope.conversations
      : [])
      .map(publicConversationSummaryProjection)
      .filter(conversation => conversation.conversation_id),
    pagination: {
      limit: publicPageNumber(envelope.pagination?.limit),
      returned: publicPageNumber(envelope.pagination?.returned),
      total_available: envelope.pagination?.total_available === null
        || envelope.pagination?.total_available === undefined
        ? null
        : Math.max(0, Number(envelope.pagination.total_available) || 0),
      has_more: envelope.pagination?.has_more === true,
      next_cursor: publicCursor(envelope.pagination?.next_cursor)
    }
  };
}

function publicConversationSummaryProjection(conversation = {}) {
  return {
    id: publicOpaqueId(conversation.id, 180),
    conversation_id: publicOpaqueId(conversation.conversation_id, 180),
    request_id: publicCorrelationId(conversation.request_id),
    created_at: publicConversationText(conversation.created_at || conversation.received_at, 80),
    updated_at: publicConversationText(conversation.updated_at || conversation.received_at, 80),
    received_at: publicConversationText(conversation.updated_at || conversation.received_at, 80),
    turn_count: Number(conversation.turn_count) || 0,
    title: publicConversationText(conversation.title || conversation.question, 180),
    summary: publicConversationText(conversation.summary || conversation.answer_preview, 320),
    intent: publicConversationText(conversation.intent, 80),
    mode: publicConversationText(conversation.mode || 'answer', 40),
    fallback: Boolean(conversation.fallback),
    question: publicConversationText(conversation.question || conversation.title, 4_000),
    answer_preview: publicConversationText(conversation.answer_preview || conversation.summary, 320),
    page: publicConversationPageProjection(conversation.page)
  };
}

function publicConversationDetailProjection(envelope = {}) {
  return {
    schema_version: 'assistant.conversation.detail.v1',
    request_id: publicCorrelationId(envelope.request_id, null),
    conversation_id: publicOpaqueId(envelope.conversation_id, 180),
    turns: (Array.isArray(envelope.turns) ? envelope.turns : [])
      .map(publicConversationTurnProjection),
    ...(envelope.pagination && typeof envelope.pagination === 'object'
      ? { pagination: {
          limit: publicPageNumber(envelope.pagination.limit),
          returned: publicPageNumber(envelope.pagination.returned),
          has_more: Boolean(envelope.pagination.has_more),
          next_cursor: publicCursor(envelope.pagination.next_cursor)
        } }
      : {})
  };
}

function publicConversationTurnProjection(turn = {}) {
  return {
    id: publicOpaqueId(turn.id, 180),
    conversation_id: publicOpaqueId(turn.conversation_id, 180),
    request_id: publicCorrelationId(turn.request_id),
    received_at: publicConversationText(turn.received_at, 80),
    question: publicConversationText(turn.question, 4_000),
    answer: publicConversationText(turn.answer, 4_000),
    intent: publicConversationText(turn.intent, 80),
    mode: publicConversationText(turn.mode || 'answer', 40),
    fallback: Boolean(turn.fallback),
    page_context: publicConversationPageProjection(turn.page_context),
    knowledge: publicConversationKnowledgeProjection(turn.knowledge)
  };
}

function publicConversationPageProjection(page = {}) {
  return {
    title: publicConversationText(page?.title, 120),
    product_area: publicConversationText(page?.product_area, 80),
    visible_section: publicConversationText(page?.visible_section, 120)
  };
}

function publicConversationText(value, maxLength) {
  return typeof value === 'string' ? sanitizePageContextText(value, maxLength) : '';
}

function publicPageNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(1_000, Math.trunc(number))) : 0;
}

function publicCursor(value) {
  if (typeof value !== 'string' || value.length > 1_024
    || !/^[a-z0-9_-]+$/iu.test(value)) return null;
  return sanitizePageContextText(value, 1_024) === value ? value : null;
}

function publicConversationKnowledgeProjection(items = []) {
  const seenUrls = new Set();
  const projected = [];
  for (const item of Array.isArray(items) ? items : []) {
    const source = publicAnswerSourceProjection(item);
    if (!source || seenUrls.has(source.url)) continue;
    seenUrls.add(source.url);
    projected.push({
      id: source.id,
      source: source.kind,
      title: source.title,
      url: source.url
    });
    if (projected.length >= 4) break;
  }
  return projected;
}

function withGatewayAuthContext(input = {}, authContext = null) {
  const safeContext = safeGatewayAuthContext(authContext);
  return {
    ...input,
    auth_context: safeContext,
    identity_scope: safeContext,
    metadata: {
      ...(input.metadata || {}),
      auth_context: safeContext,
      identity_scope: safeContext
    }
  };
}

function safeGatewayAuthContext(authContext = {}) {
  return normalizeIdentityScope(authContext || {});
}

function isAllowedLocalDemoRequest(req, server) {
  const address = server.address();
  if (!address || typeof address !== 'object') return false;
  const peerAddress = String(req.socket?.remoteAddress || '').replace(/^::ffff:/u, '');
  if (!isLoopbackHostname(address.address) || !isLoopbackHostname(peerAddress)) return false;
  const host = req.headers.host;
  if (!isLoopbackHostAuthority(host, address.port)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) {
    return ['GET', 'HEAD', 'OPTIONS'].includes(String(req.method || '').toUpperCase());
  }
  return isSameLoopbackOrigin(origin, host);
}

function isJsonRequest(req) {
  const contentType = String(req.headers?.['content-type'] || '')
    .split(';', 1)[0]
    .trim()
    .toLowerCase();
  return /^application\/(?:[a-z0-9.+-]+\+)?json$/u.test(contentType);
}

function isLoopbackHostAuthority(value, expectedPort) {
  if (typeof value !== 'string' || !value || value.trim() !== value) return false;
  if (/[\\/@?#\s]/u.test(value)) return false;
  try {
    const url = new URL(`http://${value}`);
    return !url.username
      && !url.password
      && url.pathname === '/'
      && !url.search
      && !url.hash
      && url.host === value.toLowerCase()
      && isLoopbackHostname(url.hostname)
      && Number(url.port || 80) === Number(expectedPort);
  } catch {
    return false;
  }
}

function isSameLoopbackOrigin(value, hostAuthority) {
  if (typeof value !== 'string' || !value || value.trim() !== value) return false;
  try {
    const host = new URL(`http://${hostAuthority}`);
    const url = new URL(value);
    return url.protocol === 'http:'
      && url.pathname === '/'
      && !url.search
      && !url.hash
      && url.origin.toLowerCase() === value.toLowerCase()
      && url.origin.toLowerCase() === host.origin.toLowerCase()
      && isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}

function isMainModule() {
  return Boolean(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);
}

function createConfiguredIdentityProviderResolver(config = {}) {
  const identityConfig = config.identityProvider || {};
  if (!isIdentityProviderBaseUrl(identityConfig.baseUrl)) return null;
  return createIdentityProviderResolver({
    baseUrl: identityConfig.baseUrl,
    resolvePath: identityConfig.resolvePath,
    healthPath: identityConfig.healthPath,
    timeoutMs: identityConfig.timeoutMs
  });
}
