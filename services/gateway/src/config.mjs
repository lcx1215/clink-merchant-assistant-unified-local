import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultPackageRoot = path.resolve(here, '../../..');
const defaultWorkspaceRoot = defaultPackageRoot;
function number(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolean(value, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback;
  if (/^(1|true|yes|on)$/iu.test(String(value))) return true;
  if (/^(0|false|no|off)$/iu.test(String(value))) return false;
  return fallback;
}

function metadata(value) {
  const raw = String(value || '').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && !Array.isArray(parsed) && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function tokens(value, fallback) {
  return String(value || fallback || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function paths(value, baseDir) {
  return tokens(value, '')
    .map(item => resolveLocalPath(item, baseDir));
}

function resolveLocalPath(value, baseDir) {
  if (!value) return '';
  return path.isAbsolute(value) ? value : path.resolve(baseDir, value);
}

function llmConfig(env) {
  return {
    baseUrl: String(env.LLM_BASE_URL || '').trim(),
    apiStyle: String(env.LLM_API_STYLE || 'responses').trim().toLowerCase(),
    model: env.LLM_MODEL || env.CODEX_MODEL || 'gpt-5.6-terra',
    maxOutputTokens: Math.max(1, number(env.LLM_MAX_OUTPUT_TOKENS, 700))
  };
}

export function loadConfig(env = process.env) {
  const packageRoot = env.AGENT_PACKAGE_ROOT || defaultPackageRoot;
  const workspaceRoot = env.WORKSPACE_ROOT || env.SANDBOX_ROOT || defaultWorkspaceRoot;
  const modelProvider = resolveModelProvider(env);
  const llm = llmConfig(env);
  const configuredDynamoDbRegion = String(
    env.DYNAMODB_REGION || env.AWS_REGION || env.AWS_DEFAULT_REGION || ''
  ).trim();
  const runtimeTable = env.DYNAMODB_RUNTIME_TABLE || env.ASSISTANT_DYNAMODB_RUNTIME_TABLE || '';
  const runtimeStoreProvider = String(
    env.ASSISTANT_RUNTIME_STORE
      || (boolean(env.AGENT_LOCAL_DEMO_ENABLED, false) ? 'memory' : (runtimeTable ? 'dynamodb' : 'memory'))
  ).trim().toLowerCase();
  const retentionDaysRaw = String(env.DYNAMODB_RETENTION_DAYS || '').trim();
  const retentionDays = /^\d+$/u.test(retentionDaysRaw)
    ? Number(retentionDaysRaw)
    : null;
  const localDemoEnabled = boolean(env.AGENT_LOCAL_DEMO_ENABLED, false);
  const knowledgeEnabled = boolean(env.ASSISTANT_KNOWLEDGE_ENABLED, true);
  const knowledgePath = env.KNOWLEDGE_PATH
    || (env.NODE_ENV === 'production'
      ? ''
      : path.join(packageRoot, 'knowledge/support-knowledge.example.json'));
  const documentationPath = env.ASSISTANT_DOCUMENTATION_PATH || '';
  const workflowKnowledgePath = env.ASSISTANT_WORKFLOWS_PATH || '';
  const skillProfilesPath = env.ASSISTANT_SKILL_PROFILES_PATH || '';
  const knowledgeMode = normalizeKnowledgeMode(
    env.ASSISTANT_KNOWLEDGE_MODE || (knowledgeEnabled ? 'retrieval' : 'disabled')
  );
  const systemKnowledgePath = env.ASSISTANT_SYSTEM_KNOWLEDGE_PATH || '';
  const systemKnowledgeEnabled = boolean(
    env.ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED,
    knowledgeEnabled
      && knowledgeMode === 'system-full'
      && Boolean(systemKnowledgePath)
  );
  const configuredSystemKnowledgeMaxBytes = Math.floor(number(
    env.ASSISTANT_SYSTEM_KNOWLEDGE_MAX_BYTES,
    systemKnowledgeEnabled ? 1_048_576 : 0
  ));
  if (systemKnowledgeEnabled && configuredSystemKnowledgeMaxBytes <= 0) {
    throw new Error('assistant_system_knowledge_max_bytes_must_be_positive');
  }
  const knowledgePaths = knowledgeEnabled
    ? [
        knowledgePath,
        documentationPath,
        workflowKnowledgePath,
        ...paths(env.KNOWLEDGE_ADDITIONAL_PATHS, packageRoot)
      ].filter(Boolean)
    : [];

  return {
    port: number(env.PORT, 19950),
    logLevel: env.LOG_LEVEL || 'info',
    workspaceRoot,
    sandboxRoot: workspaceRoot,
    packageRoot,
    knowledgePath,
    documentationPath,
    workflowKnowledgePath,
    skillProfilesPath,
    knowledgePaths,
      knowledge: {
      enabled: knowledgeEnabled,
      mode: knowledgeMode
    },
    dynamoDb: {
      endpoint: env.DYNAMODB_ENDPOINT || env.AWS_DYNAMODB_ENDPOINT || '',
      region: configuredDynamoDbRegion || 'us-east-1',
      regionConfigured: Boolean(configuredDynamoDbRegion),
      runtimeTable,
      retentionDays,
      retentionDaysConfigured: Boolean(retentionDaysRaw),
      accessKeyId: env.DYNAMODB_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: env.DYNAMODB_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY || '',
      sessionToken: env.DYNAMODB_SESSION_TOKEN || env.AWS_SESSION_TOKEN || ''
    },
    agentEngine: env.AGENT_ENGINE || 'native-assembled',
    assistant: {
      product: env.ASSISTANT_PRODUCT || 'Customer Support',
      knowledgeBase: env.ASSISTANT_KNOWLEDGE_BASE || 'Support Knowledge',
      confidenceThreshold: number(env.ASSISTANT_CONFIDENCE_THRESHOLD, 0.68)
    },
    skills: {
      enabled: knowledgeEnabled && boolean(
        env.ASSISTANT_SKILLS_ENABLED,
        Boolean(skillProfilesPath)
      ),
      profilesPath: skillProfilesPath
    },
    knowledgeMode,
    systemKnowledge: {
      enabled: systemKnowledgeEnabled,
      path: systemKnowledgePath,
      visibility: String(env.ASSISTANT_SYSTEM_KNOWLEDGE_VISIBILITY || '').trim().toLowerCase(),
      sourceUrl: env.ASSISTANT_SYSTEM_KNOWLEDGE_SOURCE_URL || '',
      maxBytes: Math.max(0, configuredSystemKnowledgeMaxBytes)
    },
    fullKnowledge: {
      enabled: boolean(
        env.ASSISTANT_FULL_KNOWLEDGE_ENABLED,
        knowledgeEnabled && knowledgeMode === 'legacy-full'
      )
    },
    model: {
      provider: modelProvider,
      fallbackProvider: env.AGENT_MODEL_FALLBACK_PROVIDER || 'local-rule',
      remoteConfidence: number(env.LLM_REMOTE_CONFIDENCE, 0.78)
    },
    modelGateway: {
      enabled: env.MODEL_GATEWAY_ENABLED !== 'false',
      structuredOutput: env.MODEL_STRUCTURED_OUTPUT !== 'false',
      maxConcurrent: Math.max(1, number(env.MODEL_GATEWAY_MAX_CONCURRENT, 2)),
      maxQueue: Math.max(0, number(env.MODEL_GATEWAY_MAX_QUEUE, 20)),
      queueTimeoutMs: Math.max(250, number(env.MODEL_GATEWAY_QUEUE_TIMEOUT_MS, 5_000))
    },
    runContext: {
      strictIoBudget: boolean(env.RUN_CONTEXT_STRICT_IO_BUDGET, false)
    },
    workflowEnhancements: {
      ioDetailEnabled: boolean(env.RUN_CONTEXT_IO_DETAIL_ENABLED, false),
      requestAbortEnabled: boolean(env.REQUEST_ABORT_PROPAGATION_ENABLED, false),
      sseBackpressureEnabled: boolean(env.SSE_BACKPRESSURE_ENABLED, false),
      sseReplyChunkChars: Math.max(2, Math.min(48, Math.round(number(env.SSE_REPLY_CHUNK_CHARS, 4)))),
      sseReplyChunkDelayMs: Math.max(0, Math.min(100, Math.round(number(env.SSE_REPLY_CHUNK_DELAY_MS, 70)))),
      sseReplyMaxDelayMs: Math.max(0, Math.min(5_000, Math.round(number(env.SSE_REPLY_MAX_DELAY_MS, 2_800)))),
      eventLoopMetricsEnabled: boolean(env.EVENT_LOOP_METRICS_ENABLED, false)
    },
    llm: {
      provider: env.LLM_PROVIDER || 'openai-compatible',
      baseUrl: llm.baseUrl,
      apiKey: env.LLM_API_KEY || env.OPENAI_API_KEY || env.CODEX_API_KEY || '',
      apiStyle: llm.apiStyle,
      requestVariant: String(env.LLM_REQUEST_VARIANT || 'default').trim().toLowerCase(),
      endpointPath: env.LLM_ENDPOINT_PATH || '',
      model: llm.model,
      maxOutputTokens: llm.maxOutputTokens,
      timeoutMs: number(env.LLM_TIMEOUT_MS, 120_000),
      allowUngrounded: env.LLM_ALLOW_UNGROUNDED === 'true'
    },
    anthropic: {
      provider: env.ANTHROPIC_PROVIDER || 'anthropic-compatible',
      baseUrl: env.ANTHROPIC_BASE_URL || 'http://127.0.0.1:15721',
      apiKey: env.ANTHROPIC_API_KEY || '',
      model: env.ANTHROPIC_MODEL || 'claude-opus-4-8',
      version: env.ANTHROPIC_VERSION || '2023-06-01',
      timeoutMs: number(env.ANTHROPIC_TIMEOUT_MS, 20_000),
      maxOutputTokens: number(env.ANTHROPIC_MAX_OUTPUT_TOKENS, 8_192),
      allowUngrounded: env.ANTHROPIC_ALLOW_UNGROUNDED === 'true'
    },
    http: {
      maxBodyBytes: number(env.MAX_REQUEST_BODY_BYTES, 1_048_576)
    },
    serviceDiscovery: {
      serviceName: env.AGENT_SERVICE_NAME || 'customer-support-agent-gateway',
      port: number(env.AGENT_SERVICE_PORT, 19950)
    },
    nacos: {
      enabled: boolean(env.NACOS_ENABLED, false),
      serverAddr: env.NACOS_SERVER_ADDR || env.NACOS_BASE_URL || '',
      ssl: boolean(env.NACOS_SSL, false),
      namespace: env.NACOS_NAMESPACE || '',
      username: env.NACOS_USERNAME || '',
      password: env.NACOS_PASSWORD || '',
      group: env.NACOS_GROUP || 'DEFAULT_GROUP',
      cluster: env.NACOS_CLUSTER || 'DEFAULT',
      serviceName: env.NACOS_SERVICE_NAME || env.AGENT_SERVICE_NAME || 'customer-support-agent-gateway',
      ip: env.NACOS_IP || env.POD_IP || '',
      port: number(env.NACOS_PORT, number(env.PORT, 19950)),
      metadata: metadata(env.NACOS_METADATA),
      ephemeral: true,
      requestTimeoutMs: Math.max(250, number(env.NACOS_REQUEST_TIMEOUT_MS, 3_000)),
      retryInitialMs: Math.max(100, number(env.NACOS_RETRY_INITIAL_MS, 1_000)),
      retryMaxMs: Math.max(1_000, number(env.NACOS_RETRY_MAX_MS, 30_000)),
      deregisterOnShutdown: boolean(env.NACOS_DEREGISTER_ON_SHUTDOWN, true)
    },
    gatewayAuth: {
      production: env.NODE_ENV === 'production'
    },
    runtimeStore: {
      provider: runtimeStoreProvider
    },
    localDemo: {
      enabled: localDemoEnabled,
      tenantId: env.AGENT_LOCAL_DEMO_TENANT_ID || 'local-tenant',
      accountId: env.AGENT_LOCAL_DEMO_ACCOUNT_ID || 'local-account',
      userId: env.AGENT_LOCAL_DEMO_USER_ID || 'local-user'
    },
    identityProvider: {
      baseUrl: env.IDENTITY_PROVIDER_BASE_URL || '',
      resolvePath: env.IDENTITY_PROVIDER_RESOLVE_PATH || '/v1/identity/resolve',
      healthPath: env.IDENTITY_PROVIDER_HEALTH_PATH || '',
      timeoutMs: Math.max(250, number(env.IDENTITY_PROVIDER_TIMEOUT_MS, 3_000))
    },
    runStore: {
      dynamoDb: {
        endpoint: env.DYNAMODB_ENDPOINT || env.AWS_DYNAMODB_ENDPOINT || '',
        region: configuredDynamoDbRegion || 'us-east-1',
        regionConfigured: Boolean(configuredDynamoDbRegion),
        runtimeTable,
        retentionDays,
        retentionDaysConfigured: Boolean(retentionDaysRaw),
        accessKeyId: env.DYNAMODB_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID || '',
        secretAccessKey: env.DYNAMODB_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY || '',
        sessionToken: env.DYNAMODB_SESSION_TOKEN || env.AWS_SESSION_TOKEN || ''
      }
    },
    safety: {
      allowPrivilegedActions: false
    }
  };
}

function resolveModelProvider(env = {}) {
  const configured = String(
    env.AGENT_MODEL_PROVIDER || env.LLM_PROVIDER || 'local-rule'
  ).trim().toLowerCase();
  if (configured !== 'auto') return configured;

  const hasOpenAIEndpoint = Boolean(String(env.LLM_BASE_URL || '').trim());
  const hasAnthropicEndpoint = Boolean(String(env.ANTHROPIC_BASE_URL || '').trim());
  if (hasOpenAIEndpoint && hasAnthropicEndpoint) {
    const error = new Error('model_provider_auto_ambiguous');
    error.code = 'model_provider_auto_ambiguous';
    throw error;
  }
  if (hasOpenAIEndpoint) return 'openai-compatible';
  if (hasAnthropicEndpoint) return 'anthropic-compatible';
  return 'local-knowledge';
}

function normalizeKnowledgeMode(value) {
  const mode = String(value || 'system-full').trim().toLowerCase();
  return ['disabled', 'system-full', 'retrieval', 'legacy-full'].includes(mode)
    ? mode
    : 'disabled';
}
