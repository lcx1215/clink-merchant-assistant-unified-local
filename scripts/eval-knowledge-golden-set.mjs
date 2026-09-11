#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../services/gateway/src/config.mjs';
import { createDefaultRuntime } from '../services/gateway/src/runtime/defaultRuntime.mjs';
import {
  assessSupportEscalation,
  detectIntent
} from '../services/gateway/src/agent/intents.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');
const defaultGoldenPath = path.join(packageRoot, 'verification/knowledge-golden-set.json');

const args = new Set(process.argv.slice(2));
const jsonOutput = args.has('--json');
const goldenPath = valueAfter('--golden') || defaultGoldenPath;

const golden = readJson(goldenPath);
const config = loadConfig({
  ...process.env,
  WORKSPACE_ROOT: packageRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_MODEL_PROVIDER: 'disabled'
});
const runtime = createDefaultRuntime(config);
const failures = [];

const warmup = await runtime.knowledge.warmup();
const assets = await verifyAssets({ golden, config, runtime, warmup, failures });
const mountChecks = await verifyMountChecks({ golden, runtime, failures });
const retrieval = await verifyGoldenCases({ golden, runtime, failures });
const escalation = verifyEscalationCases({ golden, failures });

const top1Rate = ratio(retrieval.top1_passed, retrieval.top1_total);
const top3Rate = ratio(retrieval.top3_passed, retrieval.top3_total);
if (top1Rate < Number(golden.thresholds?.top1_rate ?? 1)) {
  failures.push(`top1_rate_below_threshold:${top1Rate}`);
}
if (top3Rate < Number(golden.thresholds?.top3_rate ?? 1)) {
  failures.push(`top3_rate_below_threshold:${top3Rate}`);
}

const report = {
  schema_version: 'assistant.knowledge_golden_report.v1',
  status: failures.length === 0 ? 'pass' : 'fail',
  golden_set: portablePath(goldenPath),
  assets,
	  mount_checks: mountChecks,
	  escalation,
	  retrieval: {
    ...retrieval,
    top1_rate: top1Rate,
    top3_rate: top3Rate
  },
  failures
};

if (jsonOutput) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  process.stdout.write(
	    `knowledge golden ${report.status}: `
	    + `${retrieval.top1_passed}/${retrieval.top1_total} Top1, `
	    + `${retrieval.top3_passed}/${retrieval.top3_total} Top3, `
	    + `${escalation.passed}/${escalation.total} escalation\n`
	  );
  for (const failure of failures) process.stdout.write(`- ${failure}\n`);
}

if (failures.length > 0) process.exitCode = 1;

async function verifyAssets({ golden: goldenSet, config: runtimeConfig, runtime: runtimeValue, warmup: warmupValue, failures: failureList }) {
  const mounts = await runtimeValue.knowledge.listMounts({});
  const expectedMounts = goldenSet.assets?.json_mounts || [];
  const actualMounts = mounts.mounts.map((mount) => mount.id);
  if (JSON.stringify(actualMounts) !== JSON.stringify(expectedMounts)) {
    failureList.push(`json_mounts_mismatch:${actualMounts.join(',')}`);
  }

  const mountDetails = mounts.mounts.map((mount) => {
    const configuredPath = runtimeConfig.knowledgePaths.find((filePath) => (
      path.basename(filePath, '.json') === mount.id
      || (mount.id === 'payments-support' && path.basename(filePath) === 'payments-support.json')
      || (mount.id === 'clink-official-docs' && path.basename(filePath) === 'clink-official-docs.json')
      || (mount.id === 'clink-integ-skills' && path.basename(filePath) === 'clink-integ-skills.json')
      || (mount.id === 'clink-payment-skills' && path.basename(filePath) === 'clink-payment-skills.json')
    ));
    const bundle = configuredPath ? readJson(configuredPath) : {};
    if (!configuredPath) failureList.push(`mount_path_missing:${mount.id}`);
    if (bundle.knowledge_schema_version !== 'knowledge.chunk.v2') {
      failureList.push(`mount_schema_invalid:${mount.id}`);
    }
    if (mount.document_count !== (bundle.documents || []).length) {
      failureList.push(`mount_document_count_mismatch:${mount.id}`);
    }
    return {
      id: mount.id,
      uri: mount.uri,
      role: mount.role,
      documents: mount.document_count,
      file: configuredPath ? portablePath(configuredPath) : null
    };
  });

  const skillRegistryPath = runtimeConfig.skills?.profilesPath;
  const skillRegistry = readJson(skillRegistryPath);
  const skillIds = (skillRegistry.skills || []).map((skill) => skill.id);
  for (const expectedSkill of goldenSet.assets?.active_skills || []) {
    if (!skillIds.includes(expectedSkill)) failureList.push(`active_skill_missing:${expectedSkill}`);
    const loaded = await runtimeValue.knowledge.loadSkill({ id: expectedSkill });
    if (!Array.isArray(loaded.skill?.workflow) || loaded.skill.workflow.length === 0) {
      failureList.push(`active_skill_workflow_empty:${expectedSkill}`);
    }
  }

  const systemReferencePath = path.join(packageRoot, goldenSet.assets?.system_reference || '');
  const systemReferenceMetaPath = path.join(packageRoot, goldenSet.assets?.system_reference_meta || '');
  const systemMeta = readJson(systemReferenceMetaPath);
  const currentSystemKnowledge = runtimeValue.systemKnowledge.current();
  if (warmupValue.system_knowledge_status !== 'loaded' || currentSystemKnowledge.status !== 'loaded') {
    failureList.push('system_reference_not_loaded');
  }
  if (currentSystemKnowledge.sha256 !== systemMeta.sha256) {
    failureList.push('system_reference_sha_mismatch');
  }
  if (!fs.existsSync(systemReferencePath) || fs.statSync(systemReferencePath).size < 100_000) {
    failureList.push('system_reference_too_small');
  }

  return {
    json_mounts: mountDetails,
    active_skills: skillIds,
    skill_registry: portablePath(skillRegistryPath),
    system_reference: {
      file: portablePath(systemReferencePath),
      status: currentSystemKnowledge.status,
      bytes: currentSystemKnowledge.bytes,
      sha256: currentSystemKnowledge.sha256
    }
  };
}

async function verifyMountChecks({ golden: goldenSet, runtime: runtimeValue, failures: failureList }) {
  const results = [];
  for (const item of goldenSet.mount_checks || []) {
    const search = await runtimeValue.knowledge.search({
      query: item.query,
      mount_ids: [item.mount_id],
      limit: 3
    });
    const topIds = search.results.map((result) => result.id);
    const pass = topIds[0] === item.expected_top1;
    if (!pass) failureList.push(`${item.id}:mount_top1:${topIds[0] || 'none'}`);
    results.push({
      id: item.id,
      mount_id: item.mount_id,
      status: pass ? 'pass' : 'fail',
      expected_top1: item.expected_top1,
      top_ids: topIds
    });
  }
  return results;
}

async function verifyGoldenCases({ golden: goldenSet, runtime: runtimeValue, failures: failureList }) {
  const cases = [];
  let top1Total = 0;
  let top1Passed = 0;
  let top3Total = 0;
  let top3Passed = 0;
  let sourceLinePassed = 0;
  let sourceLineTotal = 0;
  let loadDocumentPassed = 0;
  let loadDocumentTotal = 0;

  for (const item of goldenSet.cases || []) {
    const docs = await runtimeValue.knowledge.retrieve({
      message: item.message,
      pageContext: item.page_context || {},
      limit: Math.max(6, Number(item.limit) || 6),
      selectionLimit: Math.max(6, Number(item.limit) || 6),
      selectionMaxChars: Number(item.selection_max_chars) || 10_000
    });
    const topIds = docs.slice(0, 3).map((doc) => doc.id);
    const top1 = docs[0] || {};
    const expectedTargetId = item.expected_top1 || item.expected_in_top3;
    const target = docs.find((doc) => doc.id === expectedTargetId)
      || docs.find((doc) => doc.canonical_id === expectedTargetId)
      || top1;
    const caseFailures = [];

    if (item.expected_top1) {
      top1Total += 1;
      if (top1.id === item.expected_top1) top1Passed += 1;
      else caseFailures.push(`top1:${top1.id || 'none'}`);
    }
    if (item.expected_top3 || item.expected_top1) {
      top3Total += 1;
      const expectedTop3 = item.expected_top3 || [item.expected_top1];
      const top3Ok = expectedTop3.every((id) => topIds.includes(id));
      if (top3Ok) top3Passed += 1;
      else caseFailures.push(`top3:${topIds.join(',')}`);
    }
    if (item.expected_mount && top1.mount_id !== item.expected_mount) {
      caseFailures.push(`mount:${top1.mount_id || 'none'}`);
    }
    if (item.expected_source_kind && top1.source_kind !== item.expected_source_kind) {
      caseFailures.push(`source_kind:${top1.source_kind || 'none'}`);
    }
    if (item.expected_source_line) {
      sourceLineTotal += 1;
      const hasLine = String(target.content || target.answer_template || '').includes(item.expected_source_line);
      if (hasLine) sourceLinePassed += 1;
      else caseFailures.push('source_line_missing');
    }
    if (item.expected_public_url && top1.url !== item.expected_public_url) {
      caseFailures.push(`public_url:${top1.url || 'none'}`);
    }
    if (!['supported', 'partial', 'unsupported'].includes(item.evidence_status)) {
      caseFailures.push(`evidence_status_invalid:${item.evidence_status || 'missing'}`);
    }
    if (item.require_load_document) {
      loadDocumentTotal += 1;
	      const loaded = await runtimeValue.knowledge.loadDocument({
	        id: target.canonical_id || target.id,
	        mount_id: item.expected_mount || target.mount_id,
	        include_adjacent: Boolean(item.include_adjacent)
	      });
      const loadedContent = String(loaded.document?.content || '');
      const loadOk = Boolean(loaded.document?.id)
        && (!item.expected_load_contains || loadedContent.includes(item.expected_load_contains));
      if (loadOk) loadDocumentPassed += 1;
      else caseFailures.push(`load_document:${loaded.document?.id || 'none'}`);
    }

    if (caseFailures.length > 0) {
      failureList.push(`${item.id}:${caseFailures.join('|')}`);
    }
    cases.push({
      id: item.id,
      status: caseFailures.length === 0 ? 'pass' : 'fail',
      expected_top1: item.expected_top1 || null,
      top_ids: topIds,
      top_mounts: docs.slice(0, 3).map((doc) => doc.mount_id),
      top_source_kinds: docs.slice(0, 3).map((doc) => doc.source_kind),
      failures: caseFailures
    });
  }

  return {
    total: cases.length,
    top1_total: top1Total,
    top1_passed: top1Passed,
    top3_total: top3Total,
    top3_passed: top3Passed,
    source_line_total: sourceLineTotal,
    source_line_passed: sourceLinePassed,
    load_document_total: loadDocumentTotal,
    load_document_passed: loadDocumentPassed,
    cases
  };
}

function verifyEscalationCases({ golden: goldenSet, failures: failureList }) {
  const results = [];
  let passed = 0;
  for (const item of goldenSet.escalation_cases || []) {
    const decision = assessSupportEscalation(item.message, {
      detection: detectIntent(item.message)
    });
    const caseFailures = [];
    if (decision.recommended !== item.expected_recommended) {
      caseFailures.push(`recommended:${decision.recommended}`);
    }
    if (item.expected_priority && decision.priority !== item.expected_priority) {
      caseFailures.push(`priority:${decision.priority || 'none'}`);
    }
    if (item.expected_type && decision.type !== item.expected_type) {
      caseFailures.push(`type:${decision.type || 'none'}`);
    }
    if (item.expected_reason && decision.reason !== item.expected_reason) {
      caseFailures.push(`reason:${decision.reason || 'none'}`);
    }
    if (caseFailures.length === 0) passed += 1;
    else failureList.push(`${item.id}:escalation:${caseFailures.join('|')}`);
    results.push({
      id: item.id,
      status: caseFailures.length === 0 ? 'pass' : 'fail',
      decision,
      failures: caseFailures
    });
  }
  return {
    total: results.length,
    passed,
    cases: results
  };
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function valueAfter(flag) {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : '';
}

function ratio(passed, total) {
  return total > 0 ? Number((passed / total).toFixed(4)) : 1;
}

function portablePath(filePath) {
  const relative = path.relative(packageRoot, filePath);
  return relative && !relative.startsWith('..') ? relative : filePath;
}
