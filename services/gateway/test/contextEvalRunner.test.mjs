import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const runnerPath = path.join(packageRoot, 'scripts/eval-context-quality.mjs');

test('context eval covers generic support, safety, and context quality contracts', () => {
  const result = spawnSync(process.execPath, [runnerPath, '--json'], {
    cwd: packageRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      WORKSPACE_ROOT: packageRoot,
      AGENT_PACKAGE_ROOT: packageRoot,
      AGENT_ENGINE: 'local',
      ASSISTANT_KNOWLEDGE_ENABLED: 'true',
      ASSISTANT_KNOWLEDGE_MODE: 'retrieval',
      ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'false'
    }
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.schema_version, 'assistant.context_eval_report.v1');
  assert.equal(report.status, 'pass');
  assert.equal(report.failed, 0);
  assert.equal(report.total, 8);
  assert.equal(report.sources.scenarios.endsWith('verification/context-scenarios.json'), true);
  assert.equal(report.boundary.database_rag, 'out_of_scope');
  assert.equal(report.boundary.knowledge_mode, 'package-local-json');
  assert.equal(report.coverage.schema_version, 'assistant.context_eval_coverage.v1');
  assert.deepEqual(report.coverage.missing.required_query_intents, []);
  assert.deepEqual(report.coverage.missing.required_assignment_routes, []);
  assert.deepEqual(report.coverage.missing.required_context_cards, []);
  assert.deepEqual(report.coverage.missing.required_audit_sources, []);
  assert.deepEqual(report.coverage.missing.required_context_quality_labels, []);

  for (const id of [
    'general-question',
    'human-request',
    'unauthorized-access-boundary',
    'operator-action-boundary',
    'thin-context',
    'rich-context',
    'context-card-for-page',
    'context-card-without-page'
  ]) {
    assert.equal(report.results.some((item) => item.id === id && item.status === 'pass'), true, id);
  }
});
