import { attachPortMethods, createPortDescriptor } from '../ports.mjs';
import {
  buildRemoteAnswerFromModelOutput,
  parseStructuredModelOutput
} from '../modelOutput.mjs';
import { createStructuredReplyDeltaExtractor } from '../modelStream.mjs';
import {
  buildProviderFailureAnswer,
  buildProviderInput,
  buildProviderInstructions,
  readBoundedProviderText,
  logProviderRequest,
  modelBatteryMetadata,
  providerRequestDiagnostics,
  providerToolResult,
  resolveSystemKnowledge,
  safeErrorCode
} from './common.mjs';
import {
  abortReason,
  createLinkedAbortScope,
  isRequestAbort
} from '../../shared/abort.mjs';
import {
  anthropicKnowledgeTools,
  createKnowledgeToolSession,
  KNOWLEDGE_TOOL_LIMITS,
  mergeKnowledgeEvidence,
  shouldForceKnowledgeSearch
} from './knowledgeTools.mjs';
import {
  evaluateKnowledgeLoopCompletion,
  knowledgeLoopEvidence,
  knowledgeRecoveryInstruction
} from './knowledgeLoop.mjs';
import { isSecureEndpoint } from '../../security/secureEndpoint.mjs';

export function createAnthropicCompatibleModelPort({
  config,
  knowledgePort,
  systemKnowledge
}) {
  const configured = Boolean(isSecureEndpoint(config.anthropic.baseUrl) && config.anthropic.model && (
    config.anthropic.apiKey || isLocalProxyUrl(config.anthropic.baseUrl)
  ));
  const metadata = anthropicProviderMetadata(config, configured);
  let readinessPromise = null;

  return attachPortMethods(
    createPortDescriptor({
      kind: 'model',
      name: 'anthropic-compatible-model',
      version: 'remote.v1',
      status: configured ? 'ready' : 'missing_api_key',
      metadata,
      capabilities: [
        'remote-llm',
        'anthropic-compatible',
        'messages',
        'controlled-degraded-response',
        'grounded-support-answering'
      ]
    }),
    {
      async ready() {
        if (!configured) throw providerReadinessError('missing_api_key');
        if (!readinessPromise) {
          readinessPromise = Promise.resolve()
            .then(() => checkAnthropicCompatibleReadiness({
              config,
              metadata,
              systemKnowledge
            }))
            .catch((error) => {
              readinessPromise = null;
              throw error;
            });
        }
        return readinessPromise;
      },
      async generateAnswer(query, context = {}) {
        const started = Date.now();
        const grounding = context.grounding || {};
        const requestId = query.request_id || 'unknown';
        let requestBytes = 0;
        let systemKnowledgeContext = systemKnowledge?.current?.() || {};

        if (!configured) {
          logProviderRequest({
            requestId,
            metadata,
            status: 'skipped',
            started,
            fallback: true,
            reason: 'missing_api_key'
          });
          return buildProviderFailureAnswer({
            config,
            grounding,
            result: providerToolResult({
              metadata,
              status: 'skipped',
              reason: 'missing_api_key',
              fallback: true
            }),
            source: metadata.source
          });
        }

        if (!grounding.detection) {
          return buildProviderFailureAnswer({
            config,
            grounding,
            result: providerToolResult({
              metadata,
              status: 'skipped',
              reason: 'grounding_missing',
              fallback: true
            }),
            source: metadata.source
          });
        }

        try {
          systemKnowledgeContext = await resolveSystemKnowledge(systemKnowledge);
          const remote = await callAnthropicCompatible({
            config,
            query,
            grounding,
            systemKnowledgeContext,
            signal: context.signal,
            knowledgePort,
            onModelRequest: context.onModelRequest,
            onKnowledgeToolCall: context.onKnowledgeToolCall,
            onRequestPrepared({ requestIndex, requestBytes: preparedBytes }) {
              if (requestIndex === 0) requestBytes = preparedBytes;
            }
          });
          if (config.modelGateway.structuredOutput) {
            const parsed = parseStructuredModelOutput(remote.text);
            if (!parsed.ok) {
              const error = new Error(`anthropic_structured_output_${parsed.reason}`);
              error.code = `anthropic_structured_output_${parsed.reason}`;
              throw error;
            }
          }
          if (context.onReplyDelta) {
            await createStructuredReplyDeltaExtractor(context.onReplyDelta).push(remote.text);
          }
          logProviderRequest({
            requestId,
            metadata,
            status: 'ok',
            started,
            fallback: false,
            diagnostics: providerRequestDiagnostics({
              query,
              grounding,
              systemKnowledgeContext,
              requestBytes
            })
          });
          return buildRemoteAnswer({
            config,
            grounding: {
              ...grounding,
              knowledge: mergeKnowledgeEvidence(
                grounding.knowledge,
                remote.knowledgeEvidence
              )
            },
            reply: remote.text,
            latencyMs: Date.now() - started,
            metadata
          });
        } catch (error) {
          if (isRequestAbort(error, context.signal)) {
            throw abortReason(context.signal);
          }
          logProviderRequest({
            requestId,
            metadata,
            status: 'error',
            started,
            fallback: true,
            reason: safeErrorCode(error),
            diagnostics: providerRequestDiagnostics({
              query,
              grounding,
              systemKnowledgeContext,
              requestBytes
            })
          });
          return buildProviderFailureAnswer({
            config,
            grounding,
            result: providerToolResult({
              metadata,
              status: 'error',
              reason: safeErrorCode(error),
              fallback: true,
              latency_ms: Date.now() - started
            }),
            source: metadata.source
          });
        }
      }
    }
  );
}

async function checkAnthropicCompatibleReadiness({ config, metadata, systemKnowledge }) {
  const started = Date.now();
  const readinessConfig = {
    ...config,
    anthropic: {
      ...config.anthropic,
      timeoutMs: Math.min(Number(config.anthropic.timeoutMs) || 15_000, 15_000)
    }
  };
  const abortScope = createLinkedAbortScope({
    timeoutMs: readinessConfig.anthropic.timeoutMs,
    timeoutCode: 'timeout'
  });
  try {
    const systemKnowledgeContext = await resolveSystemKnowledge(systemKnowledge);
    const response = await requestAnthropicOnce({
      config: readinessConfig,
      signal: abortScope.signal,
      serializedBody: JSON.stringify(requestBodyFor({
        config: readinessConfig,
        query: readinessQuery(),
        grounding: readinessGrounding(),
        systemKnowledgeContext,
        messages: [{
          role: 'user',
          content: 'Return a short JSON readiness acknowledgement.'
        }]
      }))
    });
    const parsed = parseStructuredModelOutput(extractText(response));
    if (!parsed.ok) {
      const error = new Error(`model_readiness_${parsed.reason}`);
      error.code = `model_readiness_${parsed.reason}`;
      throw error;
    }
    return Object.freeze({
      ok: true,
      provider: metadata.provider_id,
      api_style: metadata.api_style,
      latency_ms: Date.now() - started
    });
  } catch (error) {
    const wrapped = new Error(safeErrorCode(error, 'model_provider_not_ready'));
    wrapped.code = safeErrorCode(error, 'model_provider_not_ready');
    wrapped.statusCode = 503;
    throw wrapped;
  } finally {
    abortScope.close();
  }
}

function readinessQuery() {
  return {
    request_id: 'startup_readiness',
    message: 'Return a short readiness acknowledgement.',
    response_language: 'en-US',
    page_context: {},
    conversation: {}
  };
}

function readinessGrounding() {
  return {
    detection: { intent: 'general_support', confidence: 1 },
    response_strategy: { answer_mode: 'open_answer', action_requested: false },
    knowledge: [],
    business_context: { source: 'readiness-canary', user_verified: false }
  };
}

function providerReadinessError(reason) {
  const error = new Error(reason);
  error.code = reason;
  error.statusCode = 503;
  return error;
}

async function callAnthropicCompatible({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  signal,
  knowledgePort,
  onModelRequest,
  onKnowledgeToolCall,
  onRequestPrepared
}) {
  const abortScope = createLinkedAbortScope({
    signal,
    timeoutMs: config.anthropic.timeoutMs,
    timeoutCode: 'timeout'
  });
  try {
    const toolSession = createKnowledgeToolSession({
      knowledgePort,
      signal: abortScope.signal,
      identityScope: query.identity_scope || query.auth_context || {},
      onToolCall: onKnowledgeToolCall
    });
    const tools = toolSession.enabled
      ? anthropicKnowledgeTools()
      : [];
    const messages = [{
      role: 'user',
      content: buildProviderInput({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        knowledgeToolsAvailable: tools.length > 0
      })
    }];
    let forcedToolName = shouldForceKnowledgeSearch(query, grounding)
      ? 'search_knowledge'
      : '';

    for (let requestIndex = 0; requestIndex <= KNOWLEDGE_TOOL_LIMITS.maxRounds; requestIndex += 1) {
      await onModelRequest?.({ requestIndex });
      const body = requestBodyFor({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        messages,
        tools,
        forcedToolName
      });
      const serializedBody = JSON.stringify(body);
      onRequestPrepared?.({
        requestIndex,
        requestBytes: Buffer.byteLength(serializedBody)
      });
      const data = await requestAnthropicOnce({
        config,
        signal: abortScope.signal,
        serializedBody
      });
      const toolCalls = extractAnthropicToolCalls(data);
      if (toolCalls.length === 0) {
        const text = extractText(data);
        if (!text) throw anthropicError('anthropic_empty_response');
        const decision = evaluateKnowledgeLoopCompletion({
          config,
          query,
          grounding,
          text,
          toolTrace: toolSession.trace,
          publicEvidence: knowledgeLoopEvidence(
            grounding,
            toolSession.evidence
          ),
          requestIndex,
          toolCalls: toolSession.usage.calls,
          toolsAvailable: toolSession.enabled
        });
        if (decision.exhausted) {
          throw anthropicError('llm_knowledge_recovery_exhausted');
        }
        if (decision.retry) {
          messages.push({
            role: 'assistant',
            content: Array.isArray(data.content) ? data.content : []
          });
          messages.push({
            role: 'user',
            content: knowledgeRecoveryInstruction(decision)
          });
          forcedToolName = decision.tool;
          continue;
        }
        return {
          text,
          knowledgeEvidence: toolSession.evidence
        };
      }
      if (requestIndex >= KNOWLEDGE_TOOL_LIMITS.maxRounds) {
        throw anthropicError('llm_tool_round_limit_exceeded');
      }
      const toolResults = await Promise.all(toolCalls.map(async (call) => ({
        type: 'tool_result',
        tool_use_id: call.id,
        content: await toolSession.execute(call.name, call.input)
      })));
      messages.push({
        role: 'assistant',
        content: Array.isArray(data.content) ? data.content : []
      });
      messages.push({
        role: 'user',
        content: toolResults
      });
      forcedToolName = toolSession.trace.pending_recovery_tool || '';
    }
    throw anthropicError('llm_tool_round_limit_exceeded');
  } finally {
    abortScope.close();
  }
}

async function requestAnthropicOnce({ config, signal, serializedBody }) {
  const endpoint = endpointFor(config);
  if (!isSecureEndpoint(endpoint)) throw anthropicError('insecure_model_endpoint');
  const response = await fetch(endpoint, {
    method: 'POST',
    signal,
    redirect: 'error',
    headers: {
      'content-type': 'application/json',
      'anthropic-version': config.anthropic.version,
      'x-api-key': anthropicApiKey(config)
    },
    body: serializedBody
  });
  if (!response.ok) {
    cancelResponseBody(response);
    throw anthropicError(`anthropic_http_${response.status}`);
  }
  return JSON.parse(await readBoundedProviderText(response));
}

function cancelResponseBody(response) {
  try {
    const cancellation = response?.body?.cancel?.();
    if (cancellation && typeof cancellation.catch === 'function') {
      cancellation.catch(() => {});
    }
  } catch {
    // Provider error bodies are not needed for public errors or diagnostics.
  }
}

function endpointFor(config) {
  const base = String(config.anthropic.baseUrl || '').replace(/\/+$/, '');
  return `${base}/v1/messages`;
}

function anthropicApiKey(config) {
  if (config.anthropic.apiKey) return config.anthropic.apiKey;
  return isLocalProxyUrl(config.anthropic.baseUrl) ? 'local-proxy' : '';
}

function requestBodyFor({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  messages,
  tools = [],
  forcedToolName = ''
}) {
  return {
    model: config.anthropic.model,
    system: buildProviderInstructions(
      config,
      grounding,
      systemKnowledgeContext
    ),
    max_tokens: config.anthropic.maxOutputTokens,
    messages,
    ...(tools.length > 0 ? {
      tools,
      tool_choice: forcedToolName
        ? { type: 'tool', name: forcedToolName }
        : { type: 'auto' }
    } : {})
  };
}

function buildRemoteAnswer({ config, grounding, reply, latencyMs, metadata }) {
  return buildRemoteAnswerFromModelOutput({
    config,
    grounding,
    rawText: reply,
    latencyMs,
    providerResult: providerToolResult({
      metadata,
      status: 'ok',
      fallback: false,
      latency_ms: latencyMs
    }),
    source: 'runtime:model:anthropic-compatible'
  });
}

function extractText(data) {
  const content = Array.isArray(data?.content) ? data.content : [];
  const text = content
    .map(part => typeof part?.text === 'string' ? part.text : '')
    .filter(Boolean)
    .join('\n')
    .trim();
  return text;
}

function extractAnthropicToolCalls(data) {
  return (Array.isArray(data?.content) ? data.content : [])
    .filter((part) => part?.type === 'tool_use')
    .map((part) => ({
      id: String(part.id || ''),
      name: String(part.name || ''),
      input: part.input || {}
    }))
    .filter((part) => part.id && part.name);
}

function anthropicError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function isLocalProxyUrl(value) {
  return isSecureEndpoint(value) && /^http:/iu.test(String(value || '').trim());
}

function anthropicProviderMetadata(config, configured) {
  return {
    ...modelBatteryMetadata(),
    provider_id: 'anthropic-compatible',
    provider_slot: 'model_provider',
    runtime_label: 'remote Anthropic-compatible model through provider adapter with local fallback',
    live_external_systems: configured,
    api_style: 'messages',
    model: config.anthropic.model || null,
    tool: 'llm.anthropicCompatible',
    source: 'runtime:model:anthropic-compatible'
  };
}
