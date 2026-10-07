import test from 'node:test';
import assert from 'node:assert/strict';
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
