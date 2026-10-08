#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../services/gateway/src/config.mjs';
import { createDefaultRuntime } from '../services/gateway/src/runtime/defaultRuntime.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');
const defaultGoldenPath = path.join(packageRoot, 'verification/knowledge-golden-set.json');
const args = new Set(process.argv.slice(2));
const jsonOutput = args.has('--json');
const goldenPath = valueAfter('--golden') || defaultGoldenPath;
const golden = JSON.parse(fs.readFileSync(goldenPath, 'utf8'));
const config = loadConfig({
  ...process.env,
  WORKSPACE_ROOT: packageRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_MODEL_PROVIDER: 'disabled',
  ASSISTANT_KNOWLEDGE_ENABLED: 'true',
  ASSISTANT_KNOWLEDGE_MODE: 'retrieval',
  ASSISTANT_SYSTEM_KNOWLEDGE_ENABLED: 'false',
  ASSISTANT_SKILLS_ENABLED: 'false'
});
const runtime = createDefaultRuntime(config);
const failures = [];

await runtime.knowledge.warmup();
const mounts = await runtime.knowledge.listMounts({});
const actualMounts = mounts.mounts.map((mount) => mount.id);
const expectedMounts = golden.assets?.json_mounts || [];
if (JSON.stringify(actualMounts) !== JSON.stringify(expectedMounts)) {
  failures.push(`json_mounts_mismatch:${actualMounts.join(',')}`);
}

const mountChecks = [];
for (const item of golden.mount_checks || []) {
  const search = await runtime.knowledge.search({
    query: item.query,
    mount_ids: [item.mount_id],
    limit: 3
  });
  const ids = search.results.map((result) => result.id);
  const pass = ids[0] === item.expected_top1;
  if (!pass) failures.push(`${item.id}:mount_top1:${ids[0] || 'none'}`);
  mountChecks.push({ id: item.id, status: pass ? 'pass' : 'fail', top_ids: ids });
}

const cases = [];
let top1Passed = 0;
let top3Passed = 0;
for (const item of golden.cases || []) {
  const documents = await runtime.knowledge.retrieve({
    message: item.message,
    pageContext: item.page_context || {},
    limit: Math.max(3, Number(item.limit) || 3),
    selectionLimit: Math.max(3, Number(item.limit) || 3)
  });
  const ids = documents.map((document) => document.id);
  const caseFailures = [];
  const top1Pass = !item.expected_top1 || ids[0] === item.expected_top1;
  const expectedTop3 = item.expected_top3 || (item.expected_top1 ? [item.expected_top1] : []);
  const top3Pass = expectedTop3.every((id) => ids.slice(0, 3).includes(id));
  if (top1Pass) top1Passed += 1;
  else caseFailures.push(`top1:${ids[0] || 'none'}`);
  if (top3Pass) top3Passed += 1;
  else caseFailures.push(`top3:${ids.slice(0, 3).join(',')}`);

  if (item.expected_mount && documents[0]?.mount_id !== item.expected_mount) {
    caseFailures.push(`mount:${documents[0]?.mount_id || 'none'}`);
  }
  if (item.expected_load_contains) {
    const target = documents.find((document) => document.id === item.expected_top1) || documents[0];
    const loaded = target && await runtime.knowledge.loadDocument({
      id: target.canonical_id || target.id,
      mount_id: target.mount_id
    });
    if (!String(loaded?.document?.content || '').includes(item.expected_load_contains)) {
      caseFailures.push('load_document_content_missing');
    }
  }

  if (caseFailures.length) failures.push(`${item.id}:${caseFailures.join('|')}`);
  cases.push({
    id: item.id,
    status: caseFailures.length ? 'fail' : 'pass',
    expected_top1: item.expected_top1 || null,
    top_ids: ids.slice(0, 3),
    failures: caseFailures
  });
}

const top1Rate = ratio(top1Passed, cases.filter((item) => item.expected_top1).length);
const top3Rate = ratio(top3Passed, cases.filter((item) => item.expected_top1 || item.expected_top3).length);
if (top1Rate < Number(golden.thresholds?.top1_rate ?? 1)) failures.push(`top1_rate_below_threshold:${top1Rate}`);
if (top3Rate < Number(golden.thresholds?.top3_rate ?? 1)) failures.push(`top3_rate_below_threshold:${top3Rate}`);

const report = {
  schema_version: 'assistant.knowledge_golden_report.v1',
  status: failures.length ? 'fail' : 'pass',
  golden_set: path.relative(packageRoot, goldenPath),
  mounts: { expected: expectedMounts, actual: actualMounts },
  retrieval: { top1_rate: top1Rate, top3_rate: top3Rate, cases },
  mount_checks: mountChecks,
  failures
};

if (jsonOutput) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
else process.stdout.write(`knowledge golden ${report.status}: ${top1Passed}/${cases.length} Top1, ${top3Passed}/${cases.length} Top3\n`);
if (failures.length) process.exitCode = 1;

function ratio(passed, total) {
  return total > 0 ? Number((passed / total).toFixed(4)) : 1;
}

function valueAfter(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : '';
}
