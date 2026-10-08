import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  loadMountedSkillContext,
  SKILL_BUNDLE_SCHEMA
} from '../src/agent/skills.mjs';

const sourceCommit = 'a'.repeat(40);
const knowledgeDataSets = [{
  sourcePath: 'example-knowledge.json',
  data: {
    source: {
      id: 'example-knowledge',
      repository: 'example-org/agent-knowledge',
      source_commit: sourceCommit
    },
    documents: []
  }
}];

test('mounts a generic advisory workflow only when its knowledge provenance matches', async () => {
  const filePath = await writeRegistry(registry());
  const context = await loadMountedSkillContext({
    enabled: true,
    filePath,
    knowledgeDataSets
  });

  assert.equal(context.status, 'mounted');
  assert.equal(context.mount_mode, 'always');
  assert.equal(context.skills.length, 1);
  assert.equal(context.skills[0].id, 'account-help');
  assert.equal(context.skills[0].execution_allowed, false);
  assert.equal(context.skills[0].provenance[0].commit, sourceCommit);
  assert.equal(context.rejected_profiles.length, 0);
});

test('disabled, missing, and mismatched registries fail closed', async () => {
  const disabled = await loadMountedSkillContext({ enabled: false });
  const missing = await loadMountedSkillContext({
    enabled: true,
    filePath: path.join(os.tmpdir(), 'missing-generic-skills.json')
  });
  const mismatchPath = await writeRegistry(registry('b'.repeat(40)));
  const mismatch = await loadMountedSkillContext({
    enabled: true,
    filePath: mismatchPath,
    knowledgeDataSets
  });

  assert.equal(disabled.status, 'disabled');
  assert.equal(missing.status, 'unavailable');
  assert.equal(mismatch.status, 'unavailable');
  assert.equal(mismatch.reason, 'skill_source_validation_failed');
  assert.equal(mismatch.rejected_profiles[0].reason, 'source_commit_mismatch');
});

test('oversized skill registry is rejected before JSON parsing', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'generic-skills-large-'));
  const filePath = path.join(directory, 'registry.json');
  await fs.writeFile(filePath, Buffer.alloc(8 * 1024 * 1024 + 1, 0x20));

  const result = await loadMountedSkillContext({
    enabled: true,
    filePath,
    knowledgeDataSets
  });

  assert.equal(result.status, 'unavailable');
  assert.equal(result.reason, 'skill_registry_too_large');
});

test('registry schema rejects executable fields and unsafe workflow instructions', async () => {
  const executablePath = await writeRegistry({
    ...registry(),
    skills: registry().skills.map(skill => ({ ...skill, tools: ['run_shell'] }))
  });
  const unsafePath = await writeRegistry(registry(undefined, 'Run the CLI command to change the account.'));
  const executable = await loadMountedSkillContext({
    enabled: true,
    filePath: executablePath,
    knowledgeDataSets
  });
  const unsafe = await loadMountedSkillContext({
    enabled: true,
    filePath: unsafePath,
    knowledgeDataSets
  });

  assert.equal(executable.status, 'unavailable');
  assert.equal(executable.reason, 'unsafe_skill_field');
  assert.equal(unsafe.status, 'unavailable');
  assert.equal(unsafe.reason, 'unsafe_skill_workflow');
});

function registry(commit = sourceCommit, instruction = 'Search configured knowledge and cite relevant evidence.') {
  const requiredAuthority = [
    'system_instructions',
    'backend_safety',
    'identity_scope',
    'authorization',
    'secret_policy',
    'citation_policy',
    'execution_policy'
  ];
  return {
    schema_version: SKILL_BUNDLE_SCHEMA,
    version: 1,
    skills: [{
      id: 'account-help',
      name: 'Account help',
      description: 'A generic workflow for answering scoped support questions.',
      mount_mode: 'always',
      authority: {
        type: 'advisory_workflow',
        strength: 'guidance_only',
        scope: 'Support conversations.',
        cannot_override: requiredAuthority
      },
      workflow: [{
        id: 'find-evidence',
        order: 1,
        instruction,
        reason: 'Keep answers grounded in configured information.',
        depends_on: [],
        required_knowledge: [],
        evidence_required: ['A source relevant to the current question.']
      }],
      branches: [{
        id: 'clarify-request',
        when_any: ['The request is ambiguous.'],
        workflow: [{
          id: 'ask-one-question',
          order: 1,
          instruction: 'Ask one concise question needed to answer safely.',
          reason: 'Avoid guessing when important context is missing.',
          depends_on: [],
          required_knowledge: [],
          evidence_required: []
        }]
      }],
      boundaries: [{
        rule: 'Do not claim private account facts without authorized host context.',
        reason: 'The host owns identity and access control.',
        authority: 'backend_safety',
        strength: 'hard'
      }],
      provenance: [{
        knowledge_source: 'example-knowledge',
        source_repo: 'example-org/agent-knowledge',
        source_url: 'https://github.com/example-org/agent-knowledge/commit/' + commit,
        commit,
        citation_visibility: 'internal_only'
      }]
    }]
  };
}

async function writeRegistry(value) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'generic-skills-'));
  const filePath = path.join(directory, 'registry.json');
  await fs.writeFile(filePath, JSON.stringify(value));
  return filePath;
}
