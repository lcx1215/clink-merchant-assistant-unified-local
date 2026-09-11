import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const runnerPath = path.join(packageRoot, 'scripts/eval-context-quality.mjs');

test('context eval runner reports scenario pass/fail as portable JSON', () => {
  const result = spawnSync(process.execPath, [runnerPath, '--json'], {
    cwd: workspaceRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      WORKSPACE_ROOT: workspaceRoot,
      AGENT_PACKAGE_ROOT: packageRoot,
      AGENT_ENGINE: 'local',
      ASSISTANT_KNOWLEDGE_ENABLED: 'true',
      ASSISTANT_KNOWLEDGE_MODE: 'system-full',
      ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'true'
    }
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);

  assert.equal(report.schema_version, 'assistant.context_eval_report.v1');
  assert.equal(report.status, 'pass');
  assert.equal(report.failed, 0);
  assert.equal(report.total >= 6, true);
  assert.equal(report.sources.scenarios.endsWith('verification/context-scenarios.json'), true);
  assert.equal(report.boundary.database_rag, 'out_of_scope');
  assert.equal(report.boundary.knowledge_mode, 'package-local-json');
  assert.equal(report.coverage.schema_version, 'assistant.context_eval_coverage.v1');
  assert.deepEqual(report.coverage.missing.required_query_intents, []);
  assert.deepEqual(report.coverage.missing.required_assignment_routes, []);
  assert.deepEqual(report.coverage.missing.required_context_cards, []);
  assert.deepEqual(report.coverage.missing.required_audit_sources, []);
  assert.deepEqual(report.coverage.missing.required_context_quality_labels, []);
  assert.deepEqual(report.coverage.missing.required_page_module_transitions, []);
  assert.equal(report.coverage.boundary.database_rag, 'out_of_scope');
  assert.equal(report.results.some((item) => item.id === 'refund-field-docs' && item.status === 'pass'), true);
  assert.equal(report.results.some((item) => (
    item.id === 'clink-cli-docs-boundary'
      && item.status === 'pass'
  )), true);
  assert.equal(report.results.some((item) => item.id === 'go-live-boundary' && item.assignment_route === 'support_triage'), true);
  assert.equal(report.results.some((item) => item.id === 'operator-action-boundary' && item.assignment_route === 'integration_validation'), true);
  assert.equal(report.results.some((item) => item.id === 'checkout-context-card' && item.kind === 'context_cards' && item.first_card_id === 'checkout-session'), true);
  assert.equal(report.results.some((item) => item.id === 'balance-context-card' && item.kind === 'context_cards' && item.first_card_id === 'available-balance'), true);
  const transition = report.results.find((item) => item.id === 'page-module-transition-cards');
  assert.equal(transition.status, 'pass');
  assert.deepEqual(transition.first_card_ids, [
    'webhook-signature',
    'checkout-session',
    'available-balance',
    'refund-review',
    'subscription-lifecycle',
    'individual-onboarding'
  ]);
  assert.deepEqual(transition.transition_ids, [
    'developers_webhooks_to_checkout',
    'checkout_to_balance',
    'balance_to_refund',
    'refund_to_subscription',
    'subscription_to_onboarding'
  ]);
});
