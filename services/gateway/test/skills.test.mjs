import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildContextAudit } from '../src/agent/contextAudit.mjs';
import {
  retrieveKnowledge,
  warmKnowledge
} from '../src/agent/knowledge.mjs';
import {
  loadMountedSkillContext,
  SKILL_BUNDLE_SCHEMA,
  SKILL_CONTEXT_SCHEMA
} from '../src/agent/skills.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const skillProfilesPath = path.join(packageRoot, 'knowledge/clink-active-skills.json');
const knowledgePaths = [
  path.join(packageRoot, 'knowledge/payments-support.json'),
  path.join(packageRoot, 'knowledge/clink-official-docs.json'),
  path.join(packageRoot, 'knowledge/clink-integ-skills.json'),
  path.join(packageRoot, 'knowledge/clink-payment-skills.json')
];
const knowledgeDataSets = knowledgePaths.map((filePath) => ({
  sourcePath: filePath,
  data: JSON.parse(fs.readFileSync(filePath, 'utf8')),
  inline: false
}));

test('two hierarchical Clink Skills mount on every request without an Agent-side input budget', async () => {
  const registry = JSON.parse(fs.readFileSync(skillProfilesPath, 'utf8'));
  const context = await loadMountedSkillContext({
    enabled: true,
    filePath: skillProfilesPath,
    knowledgeDataSets
  });

  assert.equal(registry.schema_version, SKILL_BUNDLE_SCHEMA);
  assert.equal(context.schema_version, SKILL_CONTEXT_SCHEMA);
  assert.equal(context.status, 'mounted');
  assert.equal(context.mount_mode, 'always');
  assert.deepEqual(context.skills.map((skill) => skill.id), [
    'clink-integ-skills',
    'clink-payment-skills'
  ]);
  assert.equal(context.context_chars > 0, true);
  assert.equal(context.skills.every((skill) => skill.authority.strength === 'guidance_only'), true);
  assert.equal(context.skills.every((skill) => skill.workflow.length >= 3), true);
  assert.equal(context.skills.every((skill) => skill.branches.length >= 3), true);
  assert.equal(context.skills.every((skill) => skill.execution_allowed === false), true);
  assert.equal(context.rejected_profiles.length, 0);
});

test('Skills teach the model where to find facts in all four knowledge mounts', async () => {
  const context = await loadMountedSkillContext({
    enabled: true,
    filePath: skillProfilesPath,
    knowledgeDataSets
  });
  const serialized = JSON.stringify(context.skills);

  for (const mount of [
    'knowledge://payments-support',
    'knowledge://clink-official-docs',
    'knowledge://clink-integ-skills',
    'knowledge://clink-payment-skills'
  ]) {
    assert.match(serialized, new RegExp(mount.replaceAll('/', '\\/'), 'u'));
  }
  assert.equal(
    context.skills[1].branches.some((branch) => branch.id === 'openclaw-compatibility'),
    true
  );
});

test('Skill mounting fails closed for missing, mismatched, or unsafe registries', async () => {
  const missing = await loadMountedSkillContext({
    enabled: true,
    filePath: path.join(os.tmpdir(), 'missing-clink-active-skills.json'),
    knowledgeDataSets
  });
  const mismatched = await loadMountedSkillContext({
    enabled: true,
    filePath: skillProfilesPath,
    knowledgeDataSets: []
  });
  const registry = JSON.parse(fs.readFileSync(skillProfilesPath, 'utf8'));
  const unsafePath = writeTempSkillRegistry({
    ...registry,
    skills: registry.skills.map((skill, index) => (
      index === 0 ? { ...skill, tools: [{ name: 'run_cli' }] } : skill
    ))
  });
  const unsafe = await loadMountedSkillContext({
    enabled: true,
    filePath: unsafePath,
    knowledgeDataSets
  });
  const missingMoneyPath = writeTempSkillRegistry({
    ...registry,
    skills: registry.skills.map((skill) => (
      skill.id === 'clink-payment-skills'
        ? {
            ...skill,
            authority: {
              ...skill.authority,
              cannot_override: skill.authority.cannot_override.filter((item) => (
                item !== 'money_movement_policy'
              ))
            }
          }
        : skill
    ))
  });
  const missingMoney = await loadMountedSkillContext({
    enabled: true,
    filePath: missingMoneyPath,
    knowledgeDataSets
  });

  assert.equal(missing.status, 'unavailable');
  assert.equal(mismatched.status, 'unavailable');
  assert.equal(mismatched.rejected_profiles.length, 2);
  assert.equal(unsafe.status, 'unavailable');
  assert.equal(unsafe.reason, 'unsafe_skill_field');
  assert.equal(missingMoney.status, 'unavailable');
  assert.equal(missingMoney.reason, 'invalid_skill_authority');
});

test('knowledge retrieval keeps one read contract and attaches full Skills non-enumerably', async () => {
  const docs = await retrieveKnowledge({
    message: 'OpenClaw 的支付回调和最终状态是什么关系？',
    paths: knowledgePaths,
    skillsEnabled: true,
    skillProfilesPath,
    fullKnowledgeEnabled: true
  });

  assert.equal(Array.isArray(docs), true);
  assert.equal(Object.prototype.propertyIsEnumerable.call(docs, 'skill_context'), false);
  assert.equal(docs.skill_context.status, 'mounted');
  assert.equal(docs.skill_context.skills.length, 2);
  assert.equal(docs.full_knowledge_context.mode, 'full_reassembled_context');
  assert.equal(docs.full_knowledge_context.mounts.length, 4);
  assert.equal(docs.full_knowledge_context.document_count > 0, true);
  assert.equal(docs.full_knowledge_context.context_chars > 0, true);
  assert.equal(docs.length > 0, true);
  assert.equal(docs.every((doc) => (
    Boolean(doc.mount_id && doc.canonical_id && doc.document_id)
  )), true);
});

test('startup warmup prepares all configured knowledge, indexes, Skills, and full context', async () => {
  const result = await warmKnowledge({
    paths: knowledgePaths,
    skillsEnabled: true,
    skillProfilesPath,
    fullKnowledgeEnabled: true
  });

  assert.equal(result.ok, true);
  assert.equal(result.schema_version, 'assistant.knowledge_warmup.v1');
  assert.equal(result.source_count, 4);
  assert.equal(result.indexed_document_count > 0, true);
  assert.equal(result.full_knowledge_document_count > 0, true);
  assert.equal(result.full_knowledge_context_chars > 0, true);
  assert.equal(result.mounted_skill_count, 2);
  assert.equal(result.latency_ms >= 0, true);
});

test('startup warmup fails closed when a configured knowledge source or Skill registry is missing', async () => {
  await assert.rejects(
    () => warmKnowledge({
      paths: [
        ...knowledgePaths,
        path.join(os.tmpdir(), 'missing-clink-knowledge.json')
      ],
      skillsEnabled: true,
      skillProfilesPath,
      fullKnowledgeEnabled: true
    }),
    error => error.code === 'knowledge_source_missing'
  );
  await assert.rejects(
    () => warmKnowledge({
      paths: knowledgePaths,
      skillsEnabled: true,
      skillProfilesPath: path.join(os.tmpdir(), 'missing-clink-active-skills.json'),
      fullKnowledgeEnabled: true
    }),
    error => error.code === 'skill_registry_unavailable'
  );
});

test('context audit records hierarchical Skill receipts without raw instructions', async () => {
  const context = await loadMountedSkillContext({
    enabled: true,
    filePath: skillProfilesPath,
    knowledgeDataSets
  });
  const audit = buildContextAudit({
    query: {
      message: 'Webhook 怎么处理？',
      page_context: {}
    },
    skills: context.skills,
    skillContext: context
  });
  const serialized = JSON.stringify(audit.provenance.skills);

  assert.deepEqual(audit.provenance.skills.map((skill) => skill.id), [
    'clink-integ-skills',
    'clink-payment-skills'
  ]);
  assert.equal(audit.provenance.skills[0].branches.includes('webhook-api'), true);
  assert.equal(audit.provenance.skill_context.mount_mode, 'always');
  assert.doesNotMatch(serialized, /instruction|locate_integration_facts|knowledge:\/\//iu);
});

function writeTempSkillRegistry(data) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-skill-registry-'));
  const filePath = path.join(dir, 'skills.json');
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return filePath;
}
