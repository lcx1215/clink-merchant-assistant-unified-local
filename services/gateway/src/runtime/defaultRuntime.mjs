import { assembleAnswerGrounding } from '../agent/grounding.mjs';
import {
  listKnowledgeMounts,
  loadMountedKnowledgeDocument,
  loadMountedSkill,
  retrieveKnowledge,
  searchMountedKnowledge,
  warmKnowledge
} from '../agent/knowledge.mjs';
import { buildContextCardsEnvelope } from '../agent/contextCards.mjs';
import { createSystemKnowledgeRuntime } from '../agent/systemKnowledge.mjs';
import { loadBillingContext } from '../integrations/payments.mjs';
import { validateClinkSupportInput } from '../integrations/clinkValidation.mjs';
import {
  createModelProviderPort,
  supportedModelProviders
} from './modelProviders/index.mjs';
import { createModelGatewayPort } from './modelGateway.mjs';
import { createDynamoDbRuntimeStorePorts } from './dynamodbRuntimeStore.mjs';
import { createLocalRuntimeStorePorts } from './localRuntimeStore.mjs';
import {
  attachPortMethods,
  createPortDescriptor,
  describeRuntimeBundle,
  describeRuntimePorts,
  ensureRuntimeBundle,
  RUNTIME_BUNDLE_REQUIRED_METHODS,
  ensureRuntimePort
} from './ports.mjs';

export function createDefaultRuntime(config, options = {}) {
  const batteries = runtimeBatteries(options);
  const ports = {};
  const systemKnowledge = createSystemKnowledgeRuntime({
    enabled: config.systemKnowledge?.enabled,
    filePath: config.systemKnowledge?.path,
    maxBytes: config.systemKnowledge?.maxBytes,
    sourceUrl: config.systemKnowledge?.sourceUrl
  });
  const localJsonKnowledgePort = attachPortMethods(
      createPortDescriptor({
        kind: 'knowledge',
        name: 'local-json-knowledge',
        status: config.knowledge?.enabled === false ? 'disabled' : 'ready',
        capabilities: [
          'keyword-retrieval',
          'citations',
          'local-documents',
          'official-clink-docs',
          'openapi-endpoint-summaries',
          'clink-integ-skills-guidance',
          'clink-payment-skills-guidance',
          'mounted-skill-guidance',
          'system-mounted-llms-full',
          'full-reassembled-context',
          'startup-warmup',
          'list-knowledge-mounts',
          'search-mounted-knowledge',
          'load-mounted-knowledge-document',
          'load-mounted-skill'
        ]
      }),
      {
        async warmup(input = {}) {
          if (config.knowledge?.enabled === false
            && input.knowledgeEnabled !== true) {
            return emptyKnowledgeWarmup();
          }
          const [knowledge, loadedSystemKnowledge] = await Promise.all([
            warmKnowledge({
              ...input,
              skillsEnabled: input.skillsEnabled ?? config.skills?.enabled,
              skillProfilesPath: input.skillProfilesPath || config.skills?.profilesPath,
              fullKnowledgeEnabled: input.fullKnowledgeEnabled ?? config.fullKnowledge?.enabled,
              paths: input.paths || configuredKnowledgePaths(config)
            }),
            systemKnowledge.warmup()
          ]);
          return Object.freeze({
            ...knowledge,
            system_knowledge_status: loadedSystemKnowledge.status,
            system_knowledge_bytes: loadedSystemKnowledge.bytes,
            system_knowledge_chars: loadedSystemKnowledge.chars,
            system_knowledge_sha256: loadedSystemKnowledge.sha256
          });
        },
        async retrieve(input) {
          return retrieveKnowledge({
            ...input,
            skillsEnabled: input.skillsEnabled ?? config.skills?.enabled,
            skillProfilesPath: input.skillProfilesPath || config.skills?.profilesPath,
            fullKnowledgeEnabled: input.fullKnowledgeEnabled ?? config.fullKnowledge?.enabled,
            paths: input.paths || config.knowledgePaths || [
              config.knowledgePath,
              config.clinkOfficialDocsPath,
              config.clinkSkillKnowledgePath,
              config.clinkPaymentSkillsKnowledgePath
            ].filter(Boolean)
          });
        },
        async listMounts(input = {}) {
          return listKnowledgeMounts({
            ...input,
            paths: configuredKnowledgePaths(config)
          });
        },
        async search(input = {}) {
          return searchMountedKnowledge({
            ...input,
            paths: configuredKnowledgePaths(config)
          });
        },
        async loadDocument(input = {}) {
          return loadMountedKnowledgeDocument({
            ...input,
            paths: configuredKnowledgePaths(config)
          });
        },
        async loadSkill(input = {}) {
          return loadMountedSkill({
            ...input,
            paths: configuredKnowledgePaths(config),
            skillProfilesPath: config.skills?.profilesPath
          });
        }
      }
    );
  ports.knowledge = selectBatteryPort('knowledge', localJsonKnowledgePort, batteries);
  const productionGeneralSupport = config.gatewayAuth?.production === true;
  ports.tools = selectBatteryPort('tools', attachPortMethods(
      createPortDescriptor({
        kind: 'tool',
        name: productionGeneralSupport
          ? 'general-support-tools'
          : 'local-fixture-business-tools',
        capabilities: productionGeneralSupport
          ? ['no-account-data', 'clink-integration-validation', 'read-only']
          : ['billing-context', 'fixture-payments', 'clink-integration-validation', 'read-only']
      }),
      {
        async loadBillingContext(input) {
          if (productionGeneralSupport) return unavailableBillingContext();
          return loadBillingContext(input, config);
        },
        async validateClinkSupportInput(input) {
          return validateClinkSupportInput(input);
        }
      }
    ), batteries);
  ports.grounding = attachPortMethods(
    createPortDescriptor({
      kind: 'grounding',
      name: 'agent-controlled-grounding',
      version: 'grounding.v1',
      capabilities: [
        'pure-grounding-assembly',
        'no-hidden-io'
      ]
    }),
    {
      assemble(query, context = {}) {
        return assembleAnswerGrounding(query, context);
      }
    }
  );
  const providerPort = createModelProviderPort({
    config,
    knowledgePort: ports.knowledge,
    systemKnowledge
  });
  const providerMetadata = providerPort.metadata || {};
  const defaultModelPort = config.modelGateway.enabled
    ? createModelGatewayPort({
        config,
        providerPort
      })
    : providerPort;
  ports.model = selectBatteryPort('model', defaultModelPort, batteries);
  const effectiveModelMetadata = ports.model.metadata || providerMetadata;
  ports.contextCards = selectBatteryPort('contextCards', attachPortMethods(
      createPortDescriptor({
        kind: 'context_cards',
        name: 'visible-page-card-selector',
        capabilities: ['visible-region-ranking', 'scroll-aware-ranking', 'safe-metadata']
      }),
      {
        async select(input) {
          return buildContextCardsEnvelope(input);
        }
      }
    ), batteries);
  const runtimeStorePorts = config.localDemo?.enabled
    ? createLocalRuntimeStorePorts(config)
    : createDynamoDbRuntimeStorePorts(config);
  ports.events = selectBatteryPort('events', runtimeStorePorts.events, batteries);
  ports.runs = selectBatteryPort('runs', runtimeStorePorts.runs, batteries);
  ports.conversations = selectBatteryPort(
    'conversations',
    runtimeStorePorts.conversations,
    batteries
  );
  ports.interactions = batteries.interactions || runtimeStorePorts.interactions;
  ensureRuntimePort(ports.interactions, ['reserve', 'record', 'release']);

  ensureRuntimeBundle(ports);
  const runtimeBundle = describeRuntimeBundle(ports);

  return {
    ...ports,
    systemKnowledge,
    describe() {
      return {
        schema_version: 'assistant.runtime.v1',
        runtime_bundle: runtimeBundle,
        runtime: describeRuntimePorts(ports),
        contract: {
          public_api: 'HTTP JSON behind company gateway',
          adapter_boundary: 'package-local runtime ports',
          runtime_bundle: runtimeBundle,
          live_external_systems: Boolean(effectiveModelMetadata.live_external_systems),
          default_runtime: effectiveModelMetadata.runtime_label || 'package-local model provider adapter',
          model_provider: effectiveModelMetadata.provider_id || config.model.provider,
          llm_api_style: effectiveModelMetadata.api_style || null,
          llm_model: effectiveModelMetadata.model || null,
          model_battery_contract: {
            schema_version: effectiveModelMetadata.model_battery_contract || 'assistant.model_battery.v1',
            shared_instruction_builder: effectiveModelMetadata.shared_instruction_builder || 'buildProviderInstructions',
            shared_input_builder: effectiveModelMetadata.shared_input_builder || 'buildProviderInput',
            output_contract: effectiveModelMetadata.output_contract || 'model.answer.v1',
            provider_role: effectiveModelMetadata.provider_role || 'draft_user_facing_answer_only',
            safety_layer: effectiveModelMetadata.safety_layer || 'backend_intent_identity_handoff_polisher'
          },
          model_provider_slot: {
            schema_version: 'model.provider_slot.v1',
            slot: effectiveModelMetadata.provider_slot || 'model_provider',
            provider: effectiveModelMetadata.provider_id || config.model.provider,
            adapter: ports.model.name || providerPort.name,
            status: ports.model.status || 'ready'
          },
          supported_model_providers: supportedModelProviders(),
          model_gateway: typeof ports.model.describeGateway === 'function'
            ? ports.model.describeGateway()
            : null,
          execution_boundary: {
            schema_version: 'assistant.execution_boundary.v1',
            default_execution: 'blocked',
            message: 'The customer-support Agent answers and routes support requests only; it does not expose CLI, deployment, secret, or operator action endpoints.'
          }
        }
      };
    }
  };
}

function configuredKnowledgePaths(config) {
  return config.knowledgePaths || [
    config.knowledgePath,
    config.clinkOfficialDocsPath,
    config.clinkSkillKnowledgePath,
    config.clinkPaymentSkillsKnowledgePath
  ].filter(Boolean);
}

function emptyKnowledgeWarmup() {
  return Object.freeze({
    ok: true,
    schema_version: 'assistant.knowledge_warmup.v1',
    status: 'disabled',
    reason: 'knowledge_disabled',
    source_count: 0,
    indexed_document_count: 0,
    full_knowledge_document_count: 0,
    full_knowledge_context_chars: 0,
    mounted_skill_count: 0,
    latency_ms: 0,
    system_knowledge_status: 'disabled',
    system_knowledge_bytes: 0,
    system_knowledge_chars: 0,
    system_knowledge_sha256: ''
  });
}

function runtimeBatteries(options = {}) {
  if (!options || typeof options !== 'object') return {};
  if (options.batteries && typeof options.batteries === 'object') return options.batteries;
  return options;
}

function selectBatteryPort(slot, defaultPort, batteries) {
  const port = batteries?.[slot] || defaultPort;
  ensureRuntimePort(port, RUNTIME_BUNDLE_REQUIRED_METHODS[slot] || []);
  return port;
}

function unavailableBillingContext() {
  return {
    source: 'account-data-not-connected',
    customer: {
      id: null,
      verified: false
    },
    subscriptions: [],
    transactions: [],
    invoices: [],
    refund_eligibility: {
      eligible: 'unknown',
      reason: 'Account-specific data is not connected in the current release.'
    }
  };
}
