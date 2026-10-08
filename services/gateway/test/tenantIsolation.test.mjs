import test from 'node:test';
import assert from 'node:assert/strict';
import { retrieveKnowledge } from '../src/agent/knowledge.mjs';

const tenantScope = {
  schema_version: 'assistant.identity_scope.v2',
  tenant_id: 'tenant-a',
  account_id: 'account-a',
  user_id: 'user-a',
  scoped: true
};
const documents = [
  {
    id: 'public-help',
    title: 'General profile guidance',
    content: 'Use profile settings to review general account information.'
  },
  {
    id: 'matching-user-record',
    title: 'Profile request status',
    content: 'The request is awaiting review.',
    identity_scope: tenantScope
  },
  {
    id: 'other-account-record',
    title: 'Profile request status',
    content: 'This record belongs to a different account.',
    identity_scope: { ...tenantScope, account_id: 'account-b' }
  },
  {
    id: 'other-user-record',
    title: 'Profile request status',
    content: 'This record belongs to a different user.',
    identity_scope: { ...tenantScope, user_id: 'user-b' }
  }
];

test('matching trusted tenant, account, and user can retrieve scoped knowledge', async () => {
  const result = await retrieveKnowledge({
    message: 'What is the status of my profile request?',
    documents,
    source: 'scope-fixture.json',
    identity_scope: tenantScope,
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });

  assert.equal(result.some(document => document.id === 'matching-user-record'), true);
  assert.equal(result.some(document => document.id === 'other-account-record'), false);
  assert.equal(result.some(document => document.id === 'other-user-record'), false);
});

test('unscoped requesters see public knowledge but no private scoped records', async () => {
  const result = await retrieveKnowledge({
    message: 'What is the status of my profile request?',
    documents,
    source: 'scope-fixture.json',
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });

  assert.equal(result.some(document => document.id === 'public-help'), true);
  assert.equal(result.some(document => document.identity_scope), false);
});

test('a different tenant cannot retrieve another tenant private knowledge', async () => {
  const result = await retrieveKnowledge({
    message: 'What is the status of my profile request?',
    documents,
    source: 'scope-fixture.json',
    identity_scope: { ...tenantScope, tenant_id: 'tenant-b' },
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });

  assert.equal(result.some(document => document.identity_scope), false);
});
