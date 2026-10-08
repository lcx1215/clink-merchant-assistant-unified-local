import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  retrieveKnowledge,
  searchMountedKnowledge,
  loadMountedKnowledgeDocument
} from '../src/agent/knowledge.mjs';

const tenantIdentity = {
  schema_version: 'assistant.identity_scope.v2',
  tenant_id: 'tenant-a',
  account_id: 'account-a',
  user_id: 'user-a',
  scoped: true
};
const packageRoot = path.resolve(import.meta.dirname, '../../..');

const documents = [
  {
    id: 'profile-guidance',
    title: 'Update profile preferences',
    aliases: ['change profile settings', 'update contact preferences'],
    content: 'Open profile settings to update your display name and contact preferences.',
    url: 'https://docs.example.com/help/profile'
  },
  {
    id: 'private-account-a',
    title: 'Private account status',
    content: 'Account A has a pending review.',
    identity_scope: tenantIdentity
  },
  {
    id: 'private-account-b',
    title: 'Private account status',
    content: 'Account B has an active account.',
    identity_scope: { ...tenantIdentity, account_id: 'account-b' }
  }
];

test('knowledge retrieval uses configured, domain-neutral documents', async () => {
  const result = await retrieveKnowledge({
    message: 'What is the status of my profile request?',
    documents,
    source: 'support-knowledge-fixture.json',
    identity_scope: tenantIdentity,
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });

  assert.equal(result.some((document) => document.id === 'profile-guidance'), true);
  assert.equal(result.some((document) => document.id === 'private-account-a'), true);
  assert.equal(result.some((document) => document.id === 'private-account-b'), false);
  assert.equal(result[0].mount_id, 'support-knowledge-fixture');
});

test('knowledge JSON sources are rejected before reading when per-file or aggregate bounds are exceeded', async () => {
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), 'support-agent-knowledge-size-'));
  const retrieveFiles = paths => retrieveKnowledge({
    message: 'help',
    paths,
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });
  try {
    const oversizedFile = path.join(temporaryDirectory, 'oversized.json');
    writeFileSync(oversizedFile, '{}');
    truncateSync(oversizedFile, 8 * 1024 * 1024 + 1);
    await assert.rejects(
      () => retrieveFiles([oversizedFile]),
      error => error.code === 'knowledge_source_too_large'
    );

    const aggregatePaths = Array.from({ length: 5 }, (_, index) => {
      const file = path.join(temporaryDirectory, `aggregate-${index}.json`);
      writeFileSync(file, '{}');
      truncateSync(file, 7 * 1024 * 1024);
      return file;
    });
    await assert.rejects(
      () => retrieveFiles(aggregatePaths),
      error => error.code === 'knowledge_source_total_too_large'
    );
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('unscoped requesters receive public knowledge but not account-specific records', async () => {
  const result = await retrieveKnowledge({
    message: 'What is the account status?',
    documents,
    source: 'support-knowledge-fixture.json',
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });

  assert.equal(result.some((document) => document.id === 'private-account-a'), false);
  assert.equal(result.some((document) => document.id === 'private-account-b'), false);
});

test('full knowledge context omits mounts with no requester-readable documents', async () => {
  const otherTenant = {
    ...tenantIdentity,
    tenant_id: 'tenant-b',
    account_id: 'account-b',
    user_id: 'user-b'
  };
  const result = await retrieveKnowledge({
    message: 'How can I get support?',
    documents: [{
      id: 'other-tenant-policy',
      title: 'Other tenant policy',
      content: 'PRIVATE_OTHER_TENANT_POLICY_SENTINEL',
      visibility: 'customer',
      customer_visible: true,
      identity_scope: otherTenant
    }],
    source: 'tenant-scoped-fixture.json',
    identity_scope: tenantIdentity,
    skillsEnabled: false,
    fullKnowledgeEnabled: true
  });

  assert.equal(result.full_knowledge_context.document_count, 0);
  assert.deepEqual(result.full_knowledge_context.mounts, []);
  assert.doesNotMatch(JSON.stringify(result.full_knowledge_context), /PRIVATE_OTHER_TENANT|tenant-scoped-fixture/u);
});

test('knowledge metadata scope aliases fail closed, including incomplete declarations', async () => {
  const scopedAliases = [
    { metadata: { identityScope: tenantIdentity } },
    { metadata: { authContext: tenantIdentity } },
    { metadata: { access_scope: tenantIdentity } },
    { metadata: { accessScope: tenantIdentity } }
  ];
  const documents = [
    ...scopedAliases.map((scope, index) => ({
      id: `metadata-scope-${index}`,
      title: 'Private account status',
      content: `The private account status for customer number ${index} is under review.`,
      ...scope
    })),
    {
      id: 'malformed-metadata-scope',
      title: 'Private account status',
      content: 'The private account status is under review.',
      metadata: { accessScope: { scope: 'tenant' } }
    }
  ];
  const result = await retrieveKnowledge({
    message: 'private account status under review',
    documents,
    source: 'support-knowledge-fixture.json',
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });

  assert.deepEqual(result, []);
});

test('knowledge mounts can be searched and loaded through the configured mount ID', async () => {
  const paths = [path.join(packageRoot, 'knowledge/support-knowledge.example.json')];
  const search = await searchMountedKnowledge({
    query: 'What can the assistant verify about private account state?',
    mount_ids: ['support-knowledge'],
    paths
  });
  assert.equal(search.results[0].id, 'sample-support-boundary');
  assert.equal(search.results[0].mount_id, 'support-knowledge');

  const loaded = await loadMountedKnowledgeDocument({
    id: search.results[0].id,
    mount_id: 'support-knowledge',
    paths
  });
  assert.equal(loaded.document.id, 'sample-support-boundary');
  assert.match(loaded.document.content, /authorized business-data adapter/u);
});

test('knowledge search rejects unknown mount IDs', async () => {
  const paths = [path.join(packageRoot, 'knowledge/support-knowledge.example.json')];
  await assert.rejects(searchMountedKnowledge({
    query: 'support guidance',
    mount_ids: ['unknown-source'],
    paths
  }), { code: 'knowledge_mount_invalid' });
});
