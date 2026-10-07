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
  createKnowledgeToolSession,
  KNOWLEDGE_TOOL_LIMITS,
  mergeKnowledgeEvidence,
  openAIKnowledgeTools,
  shouldForceKnowledgeSearch
} from './knowledgeTools.mjs';
import {
  evaluateKnowledgeLoopCompletion,
  knowledgeLoopEvidence,
  knowledgeRecoveryInstruction
} from './knowledgeLoop.mjs';
import { isSecureEndpoint } from '../../security/secureEndpoint.mjs';

const BUSINESS_EMPTY_RESPONSE_RETRIES = 2;

export function createOpenAICompatibleModelPort({
  config,
  knowledgePort,
  systemKnowledge
}) {
  const missingConfigReason = openAICompatibleMissingReason(config);
  const configured = !missingConfigReason;
  const metadata = openAIProviderMetadata(config, configured);
  let readinessPromise = null;
  let nativeKnowledgeToolsSupported = true;

  return attachPortMethods(
    createPortDescriptor({
      kind: 'model',
      name: 'openai-compatible-model',
      version: 'remote.v1',
      status: configured ? 'ready' : missingConfigReason,
      metadata,
      capabilities: [
      'remote-llm',
      'openai-compatible',
      config.llm.apiStyle,
      'controlled-degraded-response',
      'grounded-support-answering'
      ]
    }),
    {
      async ready() {
        if (!configured) throw providerReadinessError(missingConfigReason);
        if (!readinessPromise) {
          readinessPromise = Promise.resolve()
            .then(() => checkOpenAICompatibleReadiness({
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
        let replyDeltaEmitted = false;
        let requestBytes = 0;
        let systemKnowledgeContext = systemKnowledge?.current?.() || {};
        const onReplyDelta = typeof context.onReplyDelta === 'function'
          ? async (delta) => {
              if (String(delta || '')) replyDeltaEmitted = true;
              await context.onReplyDelta(delta);
            }
          : undefined;

        if (!configured) {
          logProviderRequest({
            requestId,
            metadata,
            status: 'skipped',
            started,
            fallback: true,
            reason: missingConfigReason
          });
          return buildProviderFailureAnswer({
            config,
            grounding,
            result: providerToolResult({
              metadata,
              status: 'skipped',
              reason: missingConfigReason,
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
          const remote = await callOpenAICompatible({
            config,
            query,
            grounding,
            systemKnowledgeContext,
            onReplyDelta,
            signal: context.signal,
            knowledgePort,
            emptyResponseRetries: BUSINESS_EMPTY_RESPONSE_RETRIES,
            onModelRequest: context.onModelRequest,
            onKnowledgeToolCall: context.onKnowledgeToolCall,
            useNativeKnowledgeTools: nativeKnowledgeToolsSupported,
            onNativeKnowledgeToolsUnsupported() {
              nativeKnowledgeToolsSupported = false;
            },
            onRequestPrepared({ requestIndex, requestBytes: preparedBytes }) {
              if (requestIndex === 0) requestBytes = preparedBytes;
            }
          });
          if (replyDeltaEmitted) {
            const parsed = parseStructuredModelOutput(remote.text);
            if (!parsed.ok) {
              throw streamStructuredOutputError(parsed.reason);
            }
          }
          logProviderRequest({
            requestId,
            metadata,
            apiStyle: remote.apiStyle,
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
            apiStyle: remote.apiStyle,
            latencyMs: Date.now() - started,
            metadata
          });
        } catch (error) {
          if (isRequestAbort(error, context.signal)) {
            throw abortReason(context.signal);
          }
          const fallback = !replyDeltaEmitted;
          logProviderRequest({
            requestId,
            metadata,
            status: 'error',
            started,
            fallback,
            reason: safeErrorCode(error),
            diagnostics: providerRequestDiagnostics({
              query,
              grounding,
              systemKnowledgeContext,
              requestBytes
            })
          });
          if (!fallback) {
            throw error;
          }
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

async function checkOpenAICompatibleReadiness({
  config,
  metadata,
  systemKnowledge
}) {
  const started = Date.now();
  const readinessConfig = {
    ...config,
    llm: {
      ...config.llm,
      timeoutMs: Math.min(Number(config.llm.timeoutMs) || 15_000, 15_000)
    }
  };
  try {
    const systemKnowledgeContext = await resolveSystemKnowledge(systemKnowledge);
    const remote = await callOpenAICompatible({
      config: readinessConfig,
      query: readinessQuery(),
      grounding: readinessGrounding(),
      systemKnowledgeContext
    });
    const parsed = parseStructuredModelOutput(remote.text);
    if (!parsed.ok) {
      const error = new Error(`model_readiness_${parsed.reason}`);
      error.code = `model_readiness_${parsed.reason}`;
      throw error;
    }
    logProviderRequest({
      requestId: 'startup_readiness',
      metadata,
      apiStyle: remote.apiStyle,
      status: 'ready',
      started,
      fallback: false
    });
    return Object.freeze({
      ok: true,
      provider: metadata.provider_id,
      api_style: remote.apiStyle,
      request_variant: metadata.request_variant
    });
  } catch (error) {
    logProviderRequest({
      requestId: 'startup_readiness',
      metadata,
      status: 'blocked',
      started,
      fallback: false,
      reason: safeErrorCode(error)
    });
    throw providerReadinessError(safeErrorCode(error));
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
    message: 'Return a short readiness acknowledgement.',
    response_language: 'en-US',
    pageContext: {},
    conversationMemory: {},
    detection: {
      intent: 'general_support',
      confidence: 1
    },
    intent_profile: {
      schema_version: 'assistant.intent_profile.v1',
      domain: 'general',
      goal: 'answer',
      state: 'open',
      scope: 'general',
      risk: 'routine'
    },
    response_strategy: {
      answer_mode: 'open_answer',
      action_requested: false,
      knowledge_specificity: 'none',
      effective_intent: 'general_support'
    },
    knowledge: [],
    knowledge_retrieval: {
      schema_version: 'assistant.knowledge_retrieval.v2',
      candidate_count: 0,
      selected_count: 0,
      context_chars: 0,
      deduplicated_count: 0,
      api_operation_query: false,
      exact_api_operation_found: false,
      api_operation_found: false
    },
    business_context: {
      source: 'readiness-canary',
      account: null,
      records: []
    },
    validation: [],
    handoff: false
  };
}

function providerReadinessError(reason) {
  const code = String(reason || 'model_provider_not_ready')
    .replace(/[^a-zA-Z0-9_.:-]/g, '_')
    .slice(0, 80);
  const error = new Error(code);
  error.code = code;
  error.statusCode = 503;
  return error;
}

function openAICompatibleMissingReason(config) {
  if (!['default', 'messages'].includes(String(config.llm.requestVariant || 'default'))) {
    return 'invalid_model_request_variant';
  }
  if (!config.llm.baseUrl) return 'missing_model_base_url';
  if (!isSecureEndpoint(config.llm.baseUrl)) return 'insecure_model_base_url';
  if (!config.llm.apiKey) return 'missing_api_key';
  if (!config.llm.model) return 'missing_model_name';
  return '';
}

async function callOpenAICompatible({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  onReplyDelta,
  signal,
  knowledgePort,
  emptyResponseRetries = 0,
  onModelRequest,
  onKnowledgeToolCall,
  onRequestPrepared,
  useNativeKnowledgeTools = true,
  onNativeKnowledgeToolsUnsupported
}) {
  const abortScope = createLinkedAbortScope({
    signal,
    timeoutMs: config.llm.timeoutMs,
    timeoutCode: 'timeout'
  });
  try {
    const apiStyle = normalizeApiStyle(config.llm.apiStyle);
    const toolSession = createKnowledgeToolSession({
      knowledgePort,
      signal: abortScope.signal,
      identityScope: query.identity_scope || query.auth_context || {},
      onToolCall: onKnowledgeToolCall
    });
    const tools = toolSession.enabled && useNativeKnowledgeTools
      ? openAIKnowledgeTools({ skillsEnabled: config.skills?.enabled !== false })
      : [];
    if (toolSession.enabled && !useNativeKnowledgeTools) {
      return callOpenAIReadOnlyCompatibility({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        apiStyle,
        signal: abortScope.signal,
        toolSession,
        onReplyDelta,
        onModelRequest,
        onRequestPrepared
      });
    }
    let body = requestBodyFor({
      config,
      query,
      grounding,
      systemKnowledgeContext,
      apiStyle,
      requestVariant: config.llm.requestVariant || 'default',
      tools,
      stream: true
    });
    let modelCalls = 0;
    let remainingEmptyResponseRetries = Math.max(
      0,
      Math.trunc(Number(emptyResponseRetries) || 0)
    );

    for (let requestIndex = 0; requestIndex <= KNOWLEDGE_TOOL_LIMITS.maxRounds; requestIndex += 1) {
      const serializedBody = JSON.stringify(body);
      onRequestPrepared?.({
        requestIndex,
        requestBytes: Buffer.byteLength(serializedBody)
      });
      let data;
      let toolCalls = [];
      let knowledgeRecovery = null;
      let emptyResponseAttempt = 0;
      while (true) {
        await onModelRequest?.({
          requestIndex,
          emptyResponseAttempt
        });
        modelCalls += 1;
        const candidateDeltas = [];
        data = await requestOpenAICompatibleOnce({
          config,
          apiStyle,
          signal: abortScope.signal,
          onReplyDelta: async (delta) => {
            if (String(delta || '')) candidateDeltas.push(String(delta));
          },
          serializedBody
        });
        toolCalls = extractOpenAIToolCalls(data);
        if (toolCalls.length > 0) break;
        const text = extractText(data);
        if (text) {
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
            throw providerError('llm_knowledge_recovery_exhausted', apiStyle);
          }
          if (decision.retry) {
            knowledgeRecovery = {
              data,
              decision
            };
            break;
          }
          if (
            config.modelGateway?.structuredOutput === false
            || parseStructuredModelOutput(text).ok
          ) {
            await flushReplyDeltas(candidateDeltas, onReplyDelta);
          }
          return {
            text,
            apiStyle,
            toolUsage: toolSession.usage,
            knowledgeEvidence: toolSession.evidence,
            modelCalls
          };
        }
        if (remainingEmptyResponseRetries <= 0) {
          if (tools.length > 0) {
            const compatibility = await callOpenAIReadOnlyCompatibility({
              config,
              query,
              grounding,
              systemKnowledgeContext,
              apiStyle,
              signal: abortScope.signal,
              toolSession,
              onReplyDelta,
              onModelRequest,
              onRequestPrepared,
              modelCallsOffset: modelCalls,
              maxModelCalls: Math.max(1, 7 - modelCalls)
            });
            onNativeKnowledgeToolsUnsupported?.();
            return compatibility;
          }
          throw providerError('llm_empty_response', apiStyle);
        }
        remainingEmptyResponseRetries -= 1;
        emptyResponseAttempt += 1;
      }
      if (knowledgeRecovery) {
        body = openAIKnowledgeRecoveryBody({
          config,
          query,
          grounding,
          systemKnowledgeContext,
          data: knowledgeRecovery.data,
          tools,
          decision: knowledgeRecovery.decision,
          priorBody: body
        });
        continue;
      }
      if (requestIndex >= KNOWLEDGE_TOOL_LIMITS.maxRounds) {
        throw providerError('llm_tool_round_limit_exceeded', apiStyle);
      }
      const outputs = await Promise.all(toolCalls.map(async (call) => ({
        type: 'function_call_output',
        call_id: call.call_id,
        output: await toolSession.execute(call.name, call.arguments)
      })));
      body = openAIContinuationBody({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        data,
        outputs,
        tools,
        priorBody: body,
        forcedToolName: toolSession.trace.pending_recovery_tool
      });
    }
    throw providerError('llm_tool_round_limit_exceeded', apiStyle);
  } finally {
    abortScope.close();
  }
}

async function flushReplyDeltas(deltas = [], onReplyDelta) {
  if (typeof onReplyDelta !== 'function') return;
  for (const delta of deltas) await onReplyDelta(delta);
}

async function callOpenAIReadOnlyCompatibility({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  apiStyle,
  signal,
  toolSession,
  onReplyDelta,
  onModelRequest,
  onRequestPrepared,
  modelCallsOffset = 0,
  maxModelCalls = KNOWLEDGE_TOOL_LIMITS.maxRounds
}) {
  const receipts = [];
  let nextTool = shouldForceKnowledgeSearch(query, grounding)
    ? 'search_knowledge'
    : '';
  let modelCalls = 0;

  for (
    let requestIndex = 0;
    requestIndex < Math.max(1, maxModelCalls);
    requestIndex += 1
  ) {
    if (nextTool) {
      const output = await toolSession.execute(
        nextTool,
        compatibilityToolArguments({
          name: nextTool,
          query,
          grounding,
          toolSession
        })
      );
      receipts.push({
        name: nextTool,
        output: safeCompatibilityToolOutput(output)
      });
      nextTool = '';
    }

    const body = openAIReadOnlyCompatibilityBody({
      config,
      query,
      grounding,
      systemKnowledgeContext,
      receipts
    });
    const serializedBody = JSON.stringify(body);
    onRequestPrepared?.({
      requestIndex,
      requestBytes: Buffer.byteLength(serializedBody)
    });
    await onModelRequest?.({
      requestIndex,
      compatibilityMode: true
    });
    modelCalls += 1;
    const candidateDeltas = [];
    const data = await requestOpenAICompatibleOnce({
      config,
      apiStyle,
      signal,
      onReplyDelta: async (delta) => {
        if (String(delta || '')) candidateDeltas.push(String(delta));
      },
      serializedBody
    });
    const text = extractText(data);
    if (!text) {
      if (requestIndex + 1 < Math.max(1, maxModelCalls)) continue;
      throw providerError('llm_empty_response', apiStyle);
    }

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
      throw providerError('llm_knowledge_recovery_exhausted', apiStyle);
    }
    if (decision.retry) {
      nextTool = decision.tool;
      continue;
    }
    if (
      config.modelGateway?.structuredOutput === false
      || parseStructuredModelOutput(text).ok
    ) {
      await flushReplyDeltas(candidateDeltas, onReplyDelta);
    }
    return {
      text,
      apiStyle,
      toolUsage: toolSession.usage,
      knowledgeEvidence: toolSession.evidence,
      modelCalls: modelCallsOffset + modelCalls
    };
  }
  throw providerError('llm_knowledge_recovery_exhausted', apiStyle);
}

async function requestOpenAICompatibleOnce({
  config,
  apiStyle,
  signal,
  onReplyDelta,
  serializedBody
}) {
  const endpoint = endpointFor(config, apiStyle);
  if (!isSecureEndpoint(endpoint)) throw providerError('insecure_model_endpoint', apiStyle);
  const response = await fetch(endpoint, {
    method: 'POST',
    signal,
    redirect: 'error',
    headers: {
      authorization: `Bearer ${config.llm.apiKey}`,
      'content-type': 'application/json'
    },
    body: serializedBody
  });

  if (!response.ok) {
    const error = new Error(`llm_http_${response.status}`);
    error.code = `llm_http_${response.status}`;
    error.status = response.status;
    error.apiStyle = apiStyle;
    throw error;
  }

  return readProviderPayload(response, { onReplyDelta });
}

async function readProviderPayload(response, { onReplyDelta } = {}) {
  const contentType = response.headers?.get?.('content-type') || '';
  if (contentType.includes('text/event-stream') || contentType.includes('text/plain')) {
    return readStreamingProviderPayload(response, { onReplyDelta });
  }
  return response.json();
}

async function readStreamingProviderPayload(response, { onReplyDelta } = {}) {
  const replyExtractor = createStructuredReplyDeltaExtractor(onReplyDelta);
  const state = {
    deltas: [],
    doneText: '',
    parsedEvent: false,
    completed: false,
    response: null,
    toolCalls: new Map(),
    toolCallSeen: false
  };

  if (response.body) {
    const decoder = new TextDecoder();
    let buffer = '';
    for await (const chunk of responseBodyChunks(response.body)) {
      buffer += decoder.decode(chunk, { stream: true });
      buffer = await consumeCompleteSseBlocks(buffer, state, replyExtractor);
    }
    buffer += decoder.decode();
    await consumeProviderEventBlock(buffer, state, replyExtractor);
    return streamingPayload(state, buffer);
  }

  const text = await response.text();
  for (const block of String(text || '').split(/\r?\n\r?\n+/)) {
    await consumeProviderEventBlock(block, state, replyExtractor);
  }
  return streamingPayload(state, text);
}

async function* responseBodyChunks(body) {
  if (typeof body?.[Symbol.asyncIterator] === 'function') {
    yield* body;
    return;
  }

  const reader = body?.getReader?.();
  if (!reader) return;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock?.();
  }
}

async function consumeCompleteSseBlocks(buffer, state, replyExtractor) {
  let remaining = buffer;
  while (true) {
    const boundary = remaining.match(/\r?\n\r?\n/);
    if (!boundary || boundary.index === undefined) return remaining;
    const block = remaining.slice(0, boundary.index);
    remaining = remaining.slice(boundary.index + boundary[0].length);
    await consumeProviderEventBlock(block, state, replyExtractor);
  }
}

async function consumeProviderEventBlock(block, state, replyExtractor) {
  const dataLines = String(block || '')
    .split(/\r?\n/)
    .filter(line => line.startsWith('data:'))
    .map(line => line.slice('data:'.length).trimStart());
  if (dataLines.length === 0) return;

  const dataText = dataLines.join('\n').trim();
  if (!dataText) return;
  state.parsedEvent = true;
  if (dataText === '[DONE]') {
    state.completed = true;
    return;
  }

  let data;
  try {
    data = JSON.parse(dataText);
  } catch {
    return;
  }

  if (data?.type === 'response.completed' || data?.response?.status === 'completed') {
    state.completed = true;
    if (data?.response) state.response = data.response;
  }
  captureStreamingToolCall(data, state);
  if (state.toolCallSeen) {
    const completedText = extractCompletedStreamingText(data);
    if (completedText) state.doneText = completedText;
    return;
  }
  const delta = extractStreamingDelta(data);
  if (delta) {
    state.deltas.push(delta);
    await replyExtractor.push(delta);
    return;
  }

  const completedText = extractCompletedStreamingText(data);
  if (completedText) state.doneText = completedText;
}

function extractStreamingDelta(data) {
  if (typeof data?.delta === 'string') return data.delta;
  const choiceDelta = data?.choices?.[0]?.delta;
  if (typeof choiceDelta?.content === 'string') return choiceDelta.content;
  if (Array.isArray(choiceDelta?.content)) {
    return choiceDelta.content
      .map(part => typeof part?.text === 'string' ? part.text : '')
      .join('');
  }
  return '';
}

function extractCompletedStreamingText(data) {
  if (typeof data?.text === 'string') return data.text;
  if (data?.response) return extractText(data.response);
  return extractText(data);
}

function streamingPayload(state, originalText) {
  const streamed = state.deltas.join('').trim();
  if (state.parsedEvent && !state.completed) {
    const error = new Error('llm_stream_incomplete');
    error.code = 'llm_stream_incomplete';
    throw error;
  }
  const outputText = streamed
    || state.doneText.trim()
    || (state.parsedEvent ? '' : String(originalText || '').trim());
  const responseOutput = state.toolCallSeen
    ? [...state.toolCalls.values()]
    : (Array.isArray(state.response?.output) ? state.response.output : []);
  return {
    ...(state.response && typeof state.response === 'object' ? state.response : {}),
    output: responseOutput,
    output_text: outputText
  };
}

function captureStreamingToolCall(data, state) {
  const item = data?.item;
  if (item?.type === 'function_call') {
    state.toolCallSeen = true;
    const key = String(item.id || item.call_id || data.output_index || state.toolCalls.size);
    state.toolCalls.set(key, {
      type: 'function_call',
      id: String(item.id || ''),
      call_id: String(item.call_id || item.id || ''),
      name: String(item.name || ''),
      arguments: String(item.arguments || '')
    });
  }
  captureChatCompletionToolCall(data, state);
  if (!String(data?.type || '').includes('function_call_arguments')) return;
  state.toolCallSeen = true;
  const key = String(data.item_id || data.call_id || data.output_index || state.toolCalls.size);
  const existing = state.toolCalls.get(key) || {
    type: 'function_call',
    id: String(data.item_id || ''),
    call_id: String(data.call_id || data.item_id || ''),
    name: String(data.name || ''),
    arguments: ''
  };
  if (typeof data.delta === 'string') existing.arguments += data.delta;
  if (typeof data.arguments === 'string') existing.arguments = data.arguments;
  if (data.name) existing.name = String(data.name);
  if (data.call_id) existing.call_id = String(data.call_id);
  state.toolCalls.set(key, existing);
}

function captureChatCompletionToolCall(data, state) {
  const toolCalls = data?.choices?.[0]?.delta?.tool_calls;
  if (!Array.isArray(toolCalls)) return;
  for (const call of toolCalls) {
    state.toolCallSeen = true;
    const key = String(call.index ?? call.id ?? state.toolCalls.size);
    const existing = state.toolCalls.get(key) || {
      type: 'function_call',
      id: String(call.id || ''),
      call_id: String(call.id || ''),
      name: '',
      arguments: ''
    };
    if (call.id) {
      existing.id = String(call.id);
      existing.call_id = String(call.id);
    }
    if (call.function?.name) existing.name = String(call.function.name);
    if (typeof call.function?.arguments === 'string') {
      existing.arguments += call.function.arguments;
    }
    state.toolCalls.set(key, existing);
  }
}

function streamStructuredOutputError(reason) {
  const code = `llm_stream_structured_output_${String(reason || 'invalid')
    .replace(/[^a-zA-Z0-9_.:-]/g, '_')
    .slice(0, 60)}`;
  const error = new Error(code);
  error.code = code;
  return error;
}

function requestBodyFor({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  apiStyle,
  requestVariant = 'default',
  tools = [],
  stream = true
}) {
  const instructions = buildProviderInstructions(
    config,
    grounding,
    systemKnowledgeContext
  );
  const input = buildProviderInput({
    config,
    query,
    grounding,
    systemKnowledgeContext,
    knowledgeToolsAvailable: tools.length > 0
  });
  if (apiStyle === 'chat_completions') {
    return chatCompletionBody({
      config,
      instructions,
      input,
      tools,
      query,
      grounding,
      stream
    });
  }
  const toolFields = tools.length > 0
    ? {
        tools,
        tool_choice: shouldForceKnowledgeSearch(query, grounding)
          ? { type: 'function', name: 'search_knowledge' }
          : 'auto',
        parallel_tool_calls: true
      }
    : {};

  if (requestVariant === 'messages') {
    return {
      model: config.llm.model,
      max_output_tokens: maxOutputTokens(config),
      store: false,
      stream,
      input: [
        { role: 'system', content: [{ type: 'input_text', text: instructions }] },
        { role: 'user', content: [{ type: 'input_text', text: input }] }
      ],
      ...toolFields
    };
  }

  if (requestVariant === 'default') {
    return {
      model: config.llm.model,
      max_output_tokens: maxOutputTokens(config),
      store: false,
      stream,
      instructions,
      input: [
        { role: 'user', content: [{ type: 'input_text', text: input }] }
      ],
      ...toolFields
    };
  }

  const error = new Error('invalid_model_request_variant');
  error.code = 'invalid_model_request_variant';
  throw error;
}

function openAIContinuationBody({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  data,
  outputs,
  tools,
  priorBody,
  forcedToolName = ''
}) {
  if (normalizeApiStyle(config.llm.apiStyle) === 'chat_completions') {
    return chatContinuationBody({
      config,
      query,
      grounding,
      systemKnowledgeContext,
      data,
      outputs,
      tools,
      priorBody,
      forcedToolName
    });
  }
  const body = {
    model: config.llm.model,
    max_output_tokens: maxOutputTokens(config),
    store: false,
    stream: true,
    tools,
    tool_choice: forcedToolName
      ? { type: 'function', name: forcedToolName }
      : 'auto',
    parallel_tool_calls: !forcedToolName,
    input: outputs
  };
  return {
    ...body,
    instructions: buildProviderInstructions(
      config,
      grounding,
      systemKnowledgeContext
    ),
    input: [
      ...openAITranscriptInput({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        tools,
        priorBody
      }),
      ...(Array.isArray(data?.output) ? data.output : []),
      ...outputs
    ]
  };
}

function openAIKnowledgeRecoveryBody({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  data,
  tools,
  decision,
  priorBody
}) {
  if (normalizeApiStyle(config.llm.apiStyle) === 'chat_completions') {
    return chatKnowledgeRecoveryBody({
      config,
      query,
      grounding,
      systemKnowledgeContext,
      data,
      tools,
      decision,
      priorBody
    });
  }
  const body = {
    model: config.llm.model,
    max_output_tokens: maxOutputTokens(config),
    store: false,
    stream: true,
    tools,
    tool_choice: {
      type: 'function',
      name: decision.tool
    },
    parallel_tool_calls: false,
    input: [{
      role: 'user',
      content: [{
        type: 'input_text',
        text: knowledgeRecoveryInstruction(decision)
      }]
    }]
  };
  return {
    ...body,
    instructions: buildProviderInstructions(
      config,
      grounding,
      systemKnowledgeContext
    ),
    input: [
      ...openAITranscriptInput({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        tools,
        priorBody
      }),
      ...(Array.isArray(data?.output) ? data.output : []),
      ...body.input
    ]
  };
}

function openAIReadOnlyCompatibilityBody({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  apiStyle,
  receipts = []
}) {
  const input = buildProviderInput({
    config,
    query,
    grounding,
    systemKnowledgeContext,
    knowledgeToolsAvailable: false
  });
  const receiptText = receipts.length > 0
    ? [
        'The Agent executed bounded read-only knowledge steps because this provider does not support native function calling.',
        'Use the evidence below to answer the current user question.',
        'Return the required structured answer and select only directly supporting public citation ids.',
        JSON.stringify({
          schema_version: 'assistant.read_only_knowledge_receipts.v1',
          receipts
        })
      ].join('\n')
    : '';
  if (apiStyle === 'chat_completions') {
    return {
      model: config.llm.model,
      max_tokens: maxOutputTokens(config),
      stream: true,
      messages: [
        { role: 'system', content: buildProviderInstructions(config, grounding, systemKnowledgeContext) },
        { role: 'user', content: input },
        ...(receiptText ? [{ role: 'user', content: receiptText }] : [])
      ]
    };
  }
  return {
    model: config.llm.model,
    max_output_tokens: maxOutputTokens(config),
    store: false,
    stream: true,
    instructions: buildProviderInstructions(
      config,
      grounding,
      systemKnowledgeContext
    ),
    input: [
      {
        role: 'user',
        content: [{
          type: 'input_text',
          text: input
        }]
      },
      ...(receipts.length > 0 ? [{
        role: 'user',
        content: [{
          type: 'input_text',
          text: receiptText
        }]
      }] : [])
    ]
  };
}

function chatCompletionBody({
  config,
  instructions,
  input,
  tools,
  query,
  grounding,
  stream
}) {
  return {
    model: config.llm.model,
    max_tokens: maxOutputTokens(config),
    stream,
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: input }
    ],
    ...chatToolFields(tools, query, grounding)
  };
}

function chatContinuationBody({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  data,
  outputs,
  tools,
  priorBody,
  forcedToolName
}) {
  return {
    model: config.llm.model,
    max_tokens: maxOutputTokens(config),
    stream: true,
    messages: [
      ...chatTranscriptMessages({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        priorBody,
        tools
      }),
      chatAssistantMessage(data),
      ...outputs.map((output) => ({
        role: 'tool',
        tool_call_id: String(output.call_id || ''),
        content: String(output.output || '')
      }))
    ],
    ...chatToolFields(tools, query, grounding, forcedToolName)
  };
}

function chatKnowledgeRecoveryBody({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  data,
  tools,
  decision,
  priorBody
}) {
  return {
    model: config.llm.model,
    max_tokens: maxOutputTokens(config),
    stream: true,
    messages: [
      ...chatTranscriptMessages({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        priorBody,
        tools
      }),
      chatAssistantMessage(data),
      {
        role: 'user',
        content: knowledgeRecoveryInstruction(decision)
      }
    ],
    ...chatToolFields(tools, query, grounding, decision.tool)
  };
}

function chatTranscriptMessages({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  priorBody,
  tools
}) {
  if (Array.isArray(priorBody?.messages) && priorBody.messages.length > 0) {
    return priorBody.messages;
  }
  return [
    {
      role: 'system',
      content: buildProviderInstructions(config, grounding, systemKnowledgeContext)
    },
    {
      role: 'user',
      content: buildProviderInput({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        knowledgeToolsAvailable: tools.length > 0
      })
    }
  ];
}

function chatAssistantMessage(data = {}) {
  const message = data?.choices?.[0]?.message || {};
  const choiceToolCalls = Array.isArray(message.tool_calls)
    ? message.tool_calls.map((call) => ({
        id: String(call.id || ''),
        type: 'function',
        function: {
          name: String(call.function?.name || ''),
          arguments: String(call.function?.arguments || '{}')
        }
      }))
    : [];
  const outputToolCalls = Array.isArray(data?.output)
    ? data.output
      .filter((call) => call?.type === 'function_call')
      .map((call) => ({
        id: String(call.call_id || call.id || ''),
        type: 'function',
        function: {
          name: String(call.name || ''),
          arguments: String(call.arguments || '{}')
        }
      }))
      .filter((call) => call.id && call.function.name)
    : [];
  const toolCalls = choiceToolCalls.length > 0 ? choiceToolCalls : outputToolCalls;
  return {
    role: 'assistant',
    content: typeof message.content === 'string'
      ? message.content
      : (typeof data?.output_text === 'string' ? data.output_text : null),
    ...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {})
  };
}

function chatToolFields(tools = [], query, grounding, forcedToolName = '') {
  if (tools.length === 0) return {};
  const selectedTool = forcedToolName || (
    shouldForceKnowledgeSearch(query, grounding) ? 'search_knowledge' : ''
  );
  return {
    tools: tools.map(toChatCompletionTool),
    tool_choice: selectedTool
      ? {
          type: 'function',
          function: {
            name: selectedTool
          }
        }
      : 'auto',
    parallel_tool_calls: !selectedTool
  };
}

function toChatCompletionTool(tool = {}) {
  return {
    type: 'function',
    function: {
      name: String(tool.name || ''),
      description: String(tool.description || ''),
      parameters: tool.parameters || { type: 'object', properties: {}, additionalProperties: false },
      strict: tool.strict === true
    }
  };
}

function maxOutputTokens(config = {}) {
  return Math.max(1, Math.round(Number(config.llm?.maxOutputTokens) || 700));
}

function compatibilityToolArguments({
  name,
  query,
  grounding,
  toolSession
}) {
  if (name === 'search_knowledge') {
    const exactUrl = toolSession.evidence.find((item) => item?.url)?.url;
    return {
      query: exactUrl || String(query.message || grounding.message || ''),
      limit: 8
    };
  }
  if (name === 'load_knowledge_document') {
    const document = toolSession.trace.search_documents?.[0] || {};
    return {
      id: String(document.id || toolSession.trace.search_document_ids?.[0] || ''),
      ...(document.mount_id ? { mount_id: String(document.mount_id) } : {}),
      include_adjacent: true
    };
  }
  if (name === 'load_skill') {
    const searchedMounts = new Set(
      (toolSession.trace.search_documents || [])
        .map((item) => String(item?.mount_id || ''))
    );
    return {
      id: searchedMounts.has('support-guidance')
        ? 'support-guidance'
        : 'support-workflows'
    };
  }
  return {};
}

function safeCompatibilityToolOutput(value) {
  try {
    return JSON.parse(String(value || '{}'));
  } catch {
    return {};
  }
}

function openAITranscriptInput({
  config,
  query,
  grounding,
  systemKnowledgeContext,
  tools,
  priorBody
}) {
  const initialInput = {
    role: 'user',
    content: [{
      type: 'input_text',
      text: buildProviderInput({
        config,
        query,
        grounding,
        systemKnowledgeContext,
        knowledgeToolsAvailable: tools.length > 0
      })
    }]
  };
  const priorInput = Array.isArray(priorBody?.input) ? priorBody.input : [];
  return priorInput.length > 0 ? priorInput : [initialInput];
}

function extractOpenAIToolCalls(data) {
  const responseCalls = (Array.isArray(data?.output) ? data.output : [])
    .filter((item) => item?.type === 'function_call')
    .map((item) => ({
      call_id: String(item.call_id || item.id || ''),
      name: String(item.name || ''),
      arguments: item.arguments ?? '{}'
    }))
    .filter((item) => item.call_id && item.name);
  if (responseCalls.length > 0) return responseCalls;
  return (Array.isArray(data?.choices?.[0]?.message?.tool_calls)
    ? data.choices[0].message.tool_calls
    : [])
    .map((call) => ({
      call_id: String(call.id || ''),
      name: String(call.function?.name || ''),
      arguments: call.function?.arguments ?? '{}'
    }))
    .filter((item) => item.call_id && item.name);
}

function providerError(code, apiStyle) {
  const error = new Error(code);
  error.code = code;
  error.apiStyle = apiStyle;
  return error;
}

function buildRemoteAnswer({ config, grounding, reply, apiStyle, latencyMs, metadata }) {
  return buildRemoteAnswerFromModelOutput({
    config,
    grounding,
    rawText: reply,
    latencyMs,
    providerResult: providerToolResult({
      metadata,
      status: 'ok',
      apiStyle: apiStyle || normalizeApiStyle(config.llm.apiStyle),
      fallback: false,
      latency_ms: latencyMs
    }),
    source: 'runtime:model:openai-compatible'
  });
}

function endpointFor(config, apiStyle) {
  const base = String(config.llm.baseUrl || '').replace(/\/+$/, '');
  const explicitPath = String(config.llm.endpointPath || '').trim();
  if (explicitPath) {
    return explicitPath.startsWith('http')
      ? explicitPath
      : `${base}/${explicitPath.replace(/^\/+/, '')}`;
  }
  return `${base}/${apiStyle === 'chat_completions' ? 'chat/completions' : 'responses'}`;
}

function normalizeApiStyle(value) {
  const normalized = String(value || 'responses')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/gu, '_');
  return ['chat', 'chat_completion', 'chat_completions'].includes(normalized)
    ? 'chat_completions'
    : 'responses';
}

function extractText(data) {
  if (typeof data?.output_text === 'string') return data.output_text.trim();
  const output = Array.isArray(data?.output) ? data.output : [];
  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const part of content) {
      if (typeof part?.text === 'string') return part.text.trim();
      if (typeof part?.content === 'string') return part.content.trim();
    }
  }
  const choice = data?.choices?.[0];
  if (typeof choice?.message?.content === 'string') return choice.message.content.trim();
  if (typeof choice?.text === 'string') return choice.text.trim();
  return '';
}

function openAIProviderMetadata(config, configured) {
  return {
    ...modelBatteryMetadata(),
    provider_id: 'openai-compatible',
    provider_slot: 'model_provider',
    runtime_label: 'remote OpenAI-compatible model with controlled degraded response',
    live_external_systems: configured,
    api_style: normalizeApiStyle(config.llm.apiStyle),
    request_variant: config.llm.requestVariant || 'default',
    model: config.llm.model || null,
    tool: 'llm.openaiCompatible',
    source: 'runtime:model:openai-compatible'
  };
}
