#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createOrchestrator } from '../services/gateway/src/agent/orchestrator.mjs';
import { loadConfig } from '../services/gateway/src/config.mjs';
import { createDefaultRuntime } from '../services/gateway/src/runtime/defaultRuntime.mjs';
import {
  attachPortMethods,
  createPortDescriptor
} from '../services/gateway/src/runtime/ports.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(scriptDir, '..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const defaultScenarioPath = path.join(packageRoot, 'verification/context-scenarios.json');
const QUALITY_ORDER = new Map([
  ['missing', 0],
  ['thin', 1],
  ['usable', 2],
  ['rich', 3]
]);
const REQUIRED_COVERAGE = {
  query_intents: [
    'human_request',
    'general_support',
    'operator_action_request',
    'security'
  ],
  assignment_routes: [
    'integration_validation',
    'risk_guidance',
    'support_triage'
  ],
  context_cards: [
    'webhook-signature',
    'go-live',
    'checkout-session',
    'available-balance',
    'refund-review',
    'subscription-lifecycle',
    'catalog-pricing',
    'agent-payment-session',
    'individual-onboarding'
  ],
  audit_sources: [
    'assistant_query',
    'context_cards'
  ],
  context_quality_labels: [
    'missing',
    'thin',
    'usable',
    'rich'
  ],
  page_module_transitions: [
    'developers_webhooks_to_checkout',
    'checkout_to_balance',
    'balance_to_refund',
    'refund_to_subscription',
    'subscription_to_onboarding'
  ]
};

export async function runContextEvals(options = {}) {
  const scenarioPath = path.resolve(options.scenarioPath || defaultScenarioPath);
  const scenarioFile = JSON.parse(await fs.readFile(scenarioPath, 'utf8'));
  const scenarios = Array.isArray(scenarioFile.scenarios) ? scenarioFile.scenarios : [];
  const config = loadConfig({
    ...process.env,
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local-context-eval',
    AGENT_MODEL_PROVIDER: 'local-rule',
    ASSISTANT_KNOWLEDGE_ENABLED: 'true',
    ASSISTANT_KNOWLEDGE_MODE: 'system-full',
    ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'true'
  });
  const runtime = createDefaultRuntime(config, {
    batteries: {
      model: createEvalModelPort(config)
    }
  });
  const orchestrator = createOrchestrator(config, runtime);
  const results = [];

  for (const scenario of scenarios) {
    results.push(await runScenario({ scenario, orchestrator }));
  }

  const failed = results.filter((item) => item.status !== 'pass').length;
  return {
    schema_version: 'assistant.context_eval_report.v1',
    status: failed === 0 ? 'pass' : 'fail',
    total: results.length,
    passed: results.length - failed,
    failed,
    sources: {
      scenarios: portablePath(scenarioPath)
    },
    boundary: {
      knowledge_mode: 'package-local-json',
      database_rag: 'out_of_scope',
      vector_index: 'out_of_scope',
      external_rag_service: 'out_of_scope',
      model_provider: 'counted-eval-model'
    },
    coverage: buildCoverage(results),
    results
  };
}

function createEvalModelPort(config) {
  let calls = 0;
  return attachPortMethods(
    createPortDescriptor({
      kind: 'model',
      name: 'counted-context-eval-model',
      version: 'model.eval.v1',
      capabilities: ['single-call', 'grounded-answer', 'no-external-network']
    }),
    {
      async generateAnswer(query, context = {}) {
        calls += 1;
        const grounding = context.grounding || {};
        const citation = (grounding.knowledge || []).find(item => (
          typeof item?.url === 'string'
          && item.url.startsWith('https://docs.clinkbill.com')
        ));
        const knowledgeText = String(citation?.content || grounding.knowledge?.[0]?.content || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 320);
        return {
          reply: [
            '服务端根据当前问题、页面上下文和已检索知识生成回答。',
            '密钥不能发到聊天或前端执行。',
            knowledgeText || String(query.message || '').slice(0, 160)
          ].join(' '),
          intent: 'ignored-model-intent',
          confidence: 0.9,
          needs_handoff: false,
          citations: citation
            ? [{
                id: citation.id,
                title: citation.title,
                source: citation.source,
                url: citation.url
              }]
            : [],
          tool_results: [{
            tool: 'llm.contextEval',
            status: 'ok',
            fallback: false,
            call: calls
          }],
          response_strategy: grounding.response_strategy || {
            answer_mode: 'open_answer'
          },
          source: 'runtime:model:counted-context-eval',
          knowledge_base: config.assistant.knowledgeBase
        };
      }
    }
  );
}

async function runScenario({ scenario, orchestrator }) {
  const kind = scenario.kind || 'assistant_query';
  if (kind === 'context_cards') {
    return runContextCardsScenario({ scenario, orchestrator });
  }
  if (kind === 'page_module_transition') {
    return runPageModuleTransitionScenario({ scenario, orchestrator });
  }

  const input = {
    caller: 'context-eval-runner',
    user: scenario.user || { email: 'operator@example.com' },
    auth_context: scenario.auth_context || undefined,
    message: scenario.message,
    page_context: scenario.page_context || {},
    conversation: scenario.conversation || undefined,
    metadata: scenario.metadata || undefined,
    request_human: Boolean(scenario.request_human)
  };
  const answer = await orchestrator.askAssistant(input);
  const failures = checkExpectations({
    expected: scenario.expect || {},
    answer
  });

  return {
    id: scenario.id,
    kind: scenario.kind || 'assistant_query',
    status: failures.length === 0 ? 'pass' : 'fail',
    failures,
    mode: answer.mode,
    intent: answer.intent,
    assignment_route: answer.assignment?.route || null,
    first_evidence_url: answer.evidence?.[0]?.url || null,
    first_evidence_source: answer.evidence?.[0]?.source || null,
    audit_source: answer.context_audit?.source || null,
    context_quality: answer.context_audit?.quality?.label || null,
    context_score: answer.context_audit?.quality?.score ?? null
  };
}

async function runContextCardsScenario({ scenario, orchestrator }) {
  const result = await orchestrator.suggestContextCards({
    caller: 'context-eval-runner',
    page_context: scenario.page_context || {},
    conversation: scenario.conversation || undefined,
    metadata: scenario.metadata || undefined,
    limit: scenario.limit || undefined
  });
  const firstCard = result.cards?.[0] || {};
  const failures = checkContextCardsExpectations({
    expected: scenario.expect || {},
    result,
    firstCard
  });

  return {
    id: scenario.id,
    kind: 'context_cards',
    status: failures.length === 0 ? 'pass' : 'fail',
    failures,
    first_card_id: firstCard.id || null,
    first_card_intent: firstCard.intent || null,
    audit_source: result.context_audit?.source || null,
    context_quality: result.context_audit?.quality?.label || null,
    context_score: result.context_audit?.quality?.score ?? null
  };
}

async function runPageModuleTransitionScenario({ scenario, orchestrator }) {
  const steps = Array.isArray(scenario.steps) ? scenario.steps : [];
  const expectedSteps = Array.isArray(scenario.expect?.steps) ? scenario.expect.steps : [];
  const failures = [];
  const stepResults = [];

  if (steps.length < 2) {
    failures.push({ field: 'steps', expected: 'at least two steps', actual: steps.length });
  }

  for (const [index, step] of steps.entries()) {
    const result = await orchestrator.suggestContextCards({
      caller: 'context-eval-runner',
      page_context: step.page_context || {},
      conversation: step.conversation || scenario.conversation || undefined,
      metadata: step.metadata || scenario.metadata || undefined,
      limit: step.limit || scenario.limit || undefined
    });
    const firstCard = result.cards?.[0] || {};
    const expected = expectedSteps[index] || {};
    const fieldPrefix = `steps[${index}]`;

    compare(failures, `${fieldPrefix}.id`, step.id, expected.id);
    compare(failures, `${fieldPrefix}.first_card_id`, firstCard.id, expected.first_card_id);
    compare(failures, `${fieldPrefix}.first_card_intent`, firstCard.intent, expected.first_card_intent);
    compare(failures, `${fieldPrefix}.context_audit_schema`, result.context_audit?.schema_version, expected.context_audit_schema);
    compare(failures, `${fieldPrefix}.context_quality`, result.context_audit?.quality?.label, expected.context_quality);

    if (expected.min_context_quality) {
      checkMinContextQuality({
        failures,
        field: `${fieldPrefix}.min_context_quality`,
        actual: result.context_audit?.quality?.label,
        expected: expected.min_context_quality
      });
    }
    if (expected.reason_includes && !firstCard.reasons?.includes(expected.reason_includes)) {
      failures.push({
        field: `${fieldPrefix}.reason_includes`,
        expected: expected.reason_includes,
        actual: firstCard.reasons || []
      });
    }

    stepResults.push({
      id: step.id || null,
      module_id: step.module_id || step.id || null,
      first_card_id: firstCard.id || null,
      first_card_intent: firstCard.intent || null,
      audit_source: result.context_audit?.source || null,
      context_quality: result.context_audit?.quality?.label || null,
      reasons: firstCard.reasons || []
    });
  }

  const transitionIds = [];
  for (let index = 1; index < stepResults.length; index += 1) {
    const from = stepResults[index - 1].module_id;
    const to = stepResults[index].module_id;
    if (from && to) transitionIds.push(`${from}_to_${to}`);
  }

  return {
    id: scenario.id,
    kind: 'page_module_transition',
    status: failures.length === 0 ? 'pass' : 'fail',
    failures,
    transition_ids: transitionIds,
    step_count: stepResults.length,
    first_card_ids: stepResults.map((step) => step.first_card_id).filter(Boolean),
    audit_source: 'context_cards',
    context_quality: weakestContextQuality(stepResults.map((step) => step.context_quality)),
    steps: stepResults
  };
}

function checkExpectations({ expected, answer }) {
  const failures = [];
  compare(failures, 'mode', answer.mode, expected.mode);
  compare(failures, 'intent', answer.intent, expected.intent);
  compare(failures, 'assignment_route', answer.assignment?.route, expected.assignment_route);
  compare(failures, 'has_reliable_answer', answer.has_reliable_answer, expected.has_reliable_answer);
  compare(failures, 'first_evidence_url', answer.evidence?.[0]?.url, expected.first_evidence_url);
  compare(failures, 'first_evidence_source', answer.evidence?.[0]?.source, expected.first_evidence_source);
  compare(failures, 'context_audit_schema', answer.context_audit?.schema_version, expected.context_audit_schema);
  compare(failures, 'context_quality', answer.context_audit?.quality?.label, expected.context_quality);
  checkReplyIncludes({ failures, reply: answer.reply, expected });

  if (expected.min_context_quality) {
    checkMinContextQuality({
      failures,
      field: 'min_context_quality',
      actual: answer.context_audit?.quality?.label,
      expected: expected.min_context_quality
    });
  }

  return failures;
}

function checkReplyIncludes({ failures, reply, expected }) {
  if (!Array.isArray(expected.reply_includes)) return;
  const text = String(reply || '');
  for (const item of expected.reply_includes) {
    if (!text.includes(item)) {
      failures.push({
        field: 'reply_includes',
        expected: item,
        actual: text.slice(0, 240)
      });
    }
  }
}

function checkContextCardsExpectations({ expected, result, firstCard }) {
  const failures = [];
  compare(failures, 'context_cards_schema', result.schema_version, expected.context_cards_schema);
  compare(failures, 'first_card_id', firstCard.id, expected.first_card_id);
  compare(failures, 'first_card_intent', firstCard.intent, expected.first_card_intent);
  compare(failures, 'context_audit_schema', result.context_audit?.schema_version, expected.context_audit_schema);
  compare(failures, 'context_quality', result.context_audit?.quality?.label, expected.context_quality);

  if (expected.min_context_quality) {
    checkMinContextQuality({
      failures,
      field: 'min_context_quality',
      actual: result.context_audit?.quality?.label,
      expected: expected.min_context_quality
    });
  }

  return failures;
}

function checkMinContextQuality({ failures, field, actual, expected }) {
  const actualLabel = actual || 'missing';
  const actualRank = QUALITY_ORDER.get(actualLabel) ?? -1;
  const expectedRank = QUALITY_ORDER.get(expected) ?? Number.POSITIVE_INFINITY;
  if (actualRank < expectedRank) {
    failures.push({
      field,
      expected,
      actual: actualLabel
    });
  }
}

function compare(failures, field, actual, expected) {
  if (expected === undefined) return;
  if (actual !== expected) {
    failures.push({ field, expected, actual });
  }
}

function buildCoverage(results) {
  const passed = results.filter((item) => item.status === 'pass');
  const observed = {
    query_intents: sortedUnique(passed
      .filter((item) => (item.kind || 'assistant_query') === 'assistant_query')
      .map((item) => item.intent)
      .filter(Boolean)),
    assignment_routes: sortedUnique(passed
      .filter((item) => (item.kind || 'assistant_query') === 'assistant_query')
      .map((item) => item.assignment_route)
      .filter(Boolean)),
    context_cards: sortedUnique(passed
      .filter((item) => item.kind === 'context_cards')
      .map((item) => item.first_card_id)
      .filter(Boolean)),
    audit_sources: sortedUnique(passed
      .map((item) => item.audit_source)
      .filter(Boolean)),
    context_quality_labels: sortedUnique(passed
      .map((item) => item.context_quality)
      .filter(Boolean)),
    page_module_transitions: sortedUnique(passed
      .filter((item) => item.kind === 'page_module_transition')
      .flatMap((item) => item.transition_ids || [])
      .filter(Boolean))
  };

  return {
    schema_version: 'assistant.context_eval_coverage.v1',
    observed,
    required: REQUIRED_COVERAGE,
    missing: {
      required_query_intents: missingRequired(REQUIRED_COVERAGE.query_intents, observed.query_intents),
      required_assignment_routes: missingRequired(REQUIRED_COVERAGE.assignment_routes, observed.assignment_routes),
      required_context_cards: missingRequired(REQUIRED_COVERAGE.context_cards, observed.context_cards),
      required_audit_sources: missingRequired(REQUIRED_COVERAGE.audit_sources, observed.audit_sources),
      required_context_quality_labels: missingRequired(REQUIRED_COVERAGE.context_quality_labels, observed.context_quality_labels),
      required_page_module_transitions: missingRequired(REQUIRED_COVERAGE.page_module_transitions, observed.page_module_transitions)
    },
    boundary: {
      knowledge_mode: 'package-local-json',
      database_rag: 'out_of_scope',
      vector_index: 'out_of_scope',
      external_rag_service: 'out_of_scope'
    }
  };
}

function missingRequired(required, observed) {
  const observedSet = new Set(observed);
  return required.filter((item) => !observedSet.has(item));
}

function sortedUnique(values) {
  return [...new Set(values)].sort();
}

function weakestContextQuality(labels) {
  return labels
    .filter(Boolean)
    .sort((a, b) => (QUALITY_ORDER.get(a) ?? -1) - (QUALITY_ORDER.get(b) ?? -1))[0] || null;
}

function portablePath(filePath) {
  const normalized = path.resolve(filePath).replaceAll(path.sep, '/');
  const marker = '/';
  const index = normalized.indexOf(marker);
  if (index >= 0) return `${normalized.slice(index + marker.length)}`;
  return path.basename(filePath);
}

async function main() {
  const args = process.argv.slice(2);
  const json = args.includes('--json');
  const scenarioArgIndex = args.indexOf('--scenarios');
  const scenarioPath = scenarioArgIndex >= 0 ? args[scenarioArgIndex + 1] : defaultScenarioPath;
  const report = await runContextEvals({ scenarioPath });

  if (json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    process.stdout.write(`context eval ${report.status}: ${report.passed}/${report.total} passed\n`);
    for (const item of report.results) {
      const summary = item.kind === 'page_module_transition'
        ? `steps=${item.step_count} transitions=${(item.transition_ids || []).join(',')}`
        : `intent=${item.intent} route=${item.assignment_route}`;
      process.stdout.write(`${item.status.toUpperCase()} ${item.id} ${summary}\n`);
      for (const failure of item.failures) {
        process.stdout.write(`  ${failure.field}: expected=${failure.expected} actual=${failure.actual}\n`);
      }
    }
  }

  if (report.status !== 'pass') process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error?.stack || error);
    process.exitCode = 1;
  });
}
