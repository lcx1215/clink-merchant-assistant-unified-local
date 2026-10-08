import { attachPortMethods, createPortDescriptor } from '../ports.mjs';
import { createAnthropicCompatibleModelPort } from './anthropicCompatibleModel.mjs';
import {
  modelBatteryMetadata,
  providerToolResult
} from './common.mjs';
import { createOpenAICompatibleModelPort } from './openaiCompatibleModel.mjs';
import { localizedText } from '../../agent/language.mjs';
import { normalizePublicDocumentationUrl } from '../../agent/publicSources.mjs';
import { isCustomerVisibleKnowledge } from '../../agent/knowledgeVisibility.mjs';
import { businessContextToolResult } from '../modelOutput.mjs';
import {
  createLocalSupportModel,
  selectSupportKnowledge
} from './localSupportModel.mjs';

const providerFactories = {
  'anthropic-compatible': createAnthropicCompatibleModelPort,
  'openai-compatible': createOpenAICompatibleModelPort
};

export function createModelProviderPort({
  config,
  knowledgePort,
  systemKnowledge
}) {
  if (config.model.provider === 'disabled') {
    return createDisabledModelPort({ config });
  }

  if (config.model.provider === 'local-knowledge') {
    return createLocalKnowledgeModelPort({ config });
  }

  if (config.model.provider === 'local-rule') {
    return createLocalRuleModelPort({ config });
  }

  const factory = providerFactories[config.model.provider];
  if (!factory) {
    return createUnsupportedModelPort({ config });
  }

  return factory({ config, knowledgePort, systemKnowledge });
}

export function supportedModelProviders() {
  return [
    ...Object.keys(providerFactories),
    'local-knowledge',
    'local-rule',
    'disabled'
  ];
}

function createLocalRuleModelPort({ config }) {
  return createLocalKnowledgeModelPort({
    config,
    degraded: true,
    providerId: 'local-rule'
  });
}

function createUnsupportedModelPort({ config }) {
  const provider = String(config.model.provider || '').trim().toLowerCase();
  const reason = `unsupported_model_provider:${provider || 'missing'}`;
  return attachPortMethods(
    createPortDescriptor({
      kind: 'model_provider',
      name: 'unsupported-model-provider',
      version: 'provider-slot.v1',
      status: 'unsupported_model_provider',
      capabilities: ['explicit-unavailable-state', 'stable-public-contract'],
      metadata: {
        ...modelBatteryMetadata(),
        provider_id: provider,
        provider_slot: 'model_provider',
        runtime_label: 'configured model provider is unsupported',
        live_external_systems: false,
        api_style: null,
        model: null,
        tool: 'llm.unsupported',
        source: 'runtime:model:unsupported-provider'
      }
    }),
    {
      async ready() {
        const error = new Error(reason);
        error.code = reason;
        error.statusCode = 503;
        throw error;
      },
      async generateAnswer() {
        const error = new Error(reason);
        error.code = reason;
        error.statusCode = 503;
        throw error;
      }
    }
  );
}

function createLocalKnowledgeModelPort({
  config,
  degraded = false,
  providerId = 'local-knowledge'
}) {
  const localModel = createLocalSupportModel();
  const metadata = {
    ...modelBatteryMetadata(),
    provider_id: providerId,
    provider_slot: 'model_provider',
    runtime_label: degraded
      ? 'local degraded support model adapter'
      : 'local bundled support model adapter',
    live_external_systems: false,
    api_style: 'local-knowledge',
    model: providerId,
    tool: degraded ? 'llm.localRule' : 'llm.localKnowledge',
    model_type: localModel.type,
    inference_engine: localModel.id,
    source: degraded
      ? 'runtime:model:local-rule-fallback'
      : 'runtime:model:local-knowledge-model',
    fallback_provider: config.model.fallbackProvider || 'local-rule'
  };
  return attachPortMethods(
    createPortDescriptor({
      kind: 'model_provider',
      name: degraded ? 'local-rule-model' : 'local-knowledge-model',
      capabilities: degraded
        ? ['controlled-degraded-response', 'local-inference', 'stable-public-contract']
        : [
            'local-inference',
            'offline-grounded-answering',
            'bundled-knowledge-synthesis',
            'stable-public-contract'
          ],
      metadata
    }),
    {
      async generateAnswer(query, context = {}) {
        const grounding = context.grounding || {};
        const safeKnowledge = selectSupportKnowledge(grounding.knowledge);
        const inference = localModel.infer({
          message: query.message,
          responseLanguage: query.response_language,
          knowledge: safeKnowledge
        });
        const citations = localKnowledgeCitations(safeKnowledge);
        return {
          reply: inference.reply,
          intent: grounding.detection?.intent || 'general_support',
          confidence: inference.confidence,
          needs_handoff: inference.needs_handoff,
          citations,
          audit_knowledge: safeKnowledge,
          tool_results: [
            businessContextToolResult(grounding.business_context),
            providerToolResult({
              metadata,
              status: 'ok',
              fallback: false
            })
          ],
          source: metadata.source,
          knowledge_base: config.assistant.knowledgeBase,
          response_strategy: grounding.response_strategy || {},
          model_gateway: {
            schema_version: 'model.gateway.v1',
            provider: degraded ? 'local-rule-model' : 'local-knowledge-model',
            fallback: degraded,
            queued_ms: 0,
            inference: true,
            model_id: inference.model_id,
            model_type: inference.model_type,
            feature_count: inference.feature_count,
            inferred_intent: inference.intent
          }
        };
      }
    }
  );
}

function localKnowledgeCitations(knowledge = []) {
  const citations = [];
  const seen = new Set();
  for (const item of Array.isArray(knowledge) ? knowledge : []) {
    if (!isCustomerVisibleKnowledge(item)) continue;
    const url = normalizePublicDocumentationUrl(item?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const citation = {
      id: item.id || item.canonical_id || url,
      ...(item.document_id ? { document_id: item.document_id } : {}),
      ...(item.mount_id ? { mount_id: item.mount_id } : {}),
      ...(item.canonical_id ? { canonical_id: item.canonical_id } : {}),
      title: item.title || 'Support documentation',
      source: item.source || 'configured_knowledge',
      url
    };
    Object.defineProperty(citation, 'citation_allowed', { value: true });
    citations.push(citation);
    if (citations.length >= 2) break;
  }
  return citations;
}

function createDisabledModelPort({ config }) {
  return attachPortMethods(
    createPortDescriptor({
      kind: 'model_provider',
      name: 'disabled-model-provider',
      version: 'provider-slot.v1',
      status: 'missing_model_provider',
      capabilities: ['explicit-unavailable-state', 'stable-public-contract'],
      metadata: {
        ...modelBatteryMetadata(),
        provider_id: 'disabled',
        provider_slot: 'model_provider',
        runtime_label: 'model provider is not installed',
        live_external_systems: false,
        api_style: null,
        model: null,
        tool: 'llm.disabled',
        source: 'runtime:model:missing-provider'
      }
    }),
    {
      async generateAnswer(query) {
        return {
          reply: localizedText('provider_unavailable', query.response_language),
          intent: 'model_unavailable',
          confidence: 0,
          needs_handoff: true,
          citations: [],
          tool_results: [
            {
              tool: 'model.providerSlot',
              status: 'missing',
              provider: 'disabled',
              reason: 'model_provider_not_installed',
              fallback: false
            }
          ],
          source: 'runtime:model:missing-provider',
          knowledge_base: config.assistant.knowledgeBase,
          model_gateway: {
            schema_version: 'model.gateway.v1',
            provider: 'disabled-model-provider',
            fallback: false,
            queued_ms: 0
          },
          page_context_used: {
            title: query.page_context?.title || ''
          }
        };
      }
    }
  );
}
