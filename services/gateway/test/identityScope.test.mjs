import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canReadExactRuntimeScopedRecord,
  canReadIdentityScopedRecord,
  canReadSensitiveScopedRecord,
  hasCompleteIdentityScope,
  normalizeIdentityScope
} from '../src/security/identityScope.mjs';

test('normalizes identity scope as a backend-owned tenant account user contract', () => {
  const scope = normalizeIdentityScope({
    tenantId: 'tenant_example',
    accountId: 'acct_demo',
    userId: 'user_ops',
    scoped: true,
    source: 'token_scope_binding',
    roles: ['admin'],
    scopes: ['assistant:read']
  });

  assert.deepEqual(scope, {
    schema_version: 'assistant.identity_scope.v2',
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true,
    source: 'token_scope_binding',
    roles: ['admin'],
    scopes: ['assistant:read']
  });
});

test('rejects overlong identity ids instead of truncating them into colliding scopes', () => {
  const sharedPrefix = 't'.repeat(120);
  const first = {
    tenant_id: `${sharedPrefix}a`,
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  };
  const second = {
    ...first,
    tenant_id: `${sharedPrefix}b`
  };

  assert.equal(hasCompleteIdentityScope(first), false);
  assert.equal(hasCompleteIdentityScope(second), false);
  assert.equal(normalizeIdentityScope(first).tenant_id, '');
  assert.equal(normalizeIdentityScope(second).tenant_id, '');
  assert.equal(normalizeIdentityScope({
    ...first,
    tenant_id: sharedPrefix
  }).tenant_id, sharedPrefix);
});

test('requires exact account and user match for user-scoped records', () => {
  const recordScope = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const sameUser = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const otherUser = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_finance',
    scoped: true
  });
  const tenantOnly = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    scoped: true
  });

  assert.equal(canReadIdentityScopedRecord(recordScope, sameUser), true);
  assert.equal(canReadIdentityScopedRecord(recordScope, otherUser), false);
  assert.equal(canReadIdentityScopedRecord(recordScope, tenantOnly), false);
});

test('allows full identities to read legacy tenant-only records without weakening user-scoped records', () => {
  const legacyTenantRecord = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    scoped: true
  });
  const userScope = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const otherTenant = normalizeIdentityScope({
    tenant_id: 'tnt_other',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });

  assert.equal(canReadIdentityScopedRecord(legacyTenantRecord, userScope), true);
  assert.equal(canReadIdentityScopedRecord(legacyTenantRecord, otherTenant), false);
  assert.equal(canReadIdentityScopedRecord({}, userScope), true);
});

test('fails closed for partial or malformed declared identity scopes', () => {
  const requester = {
    tenant_id: 'tenant-a',
    account_id: 'account-a',
    user_id: 'user-a',
    scoped: true
  };

  for (const malformed of [
    { tenant_id: 'tenant-a' },
    { scoped: true },
    { scope: 'tenant' },
    []
  ]) {
    assert.equal(canReadIdentityScopedRecord(malformed, requester), false);
  }
  assert.equal(canReadIdentityScopedRecord({}, requester), true);
});

test('exact runtime reads require a complete tenant account user match', () => {
  const userScope = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const sameUser = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const legacyTenantRecord = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    scoped: true
  });
  const legacyAccountRecord = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    scoped: true
  });
  const otherUser = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_finance',
    scoped: true
  });

  assert.equal(canReadExactRuntimeScopedRecord(sameUser, userScope), true);
  assert.equal(canReadExactRuntimeScopedRecord(legacyTenantRecord, userScope), false);
  assert.equal(canReadExactRuntimeScopedRecord(legacyAccountRecord, userScope), false);
  assert.equal(canReadExactRuntimeScopedRecord(otherUser, userScope), false);
});

test('fails closed for sensitive records without a scoped record identity', () => {
  const userScope = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const otherTenant = normalizeIdentityScope({
    tenant_id: 'tnt_other',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });
  const recordScope = normalizeIdentityScope({
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true
  });

  assert.equal(canReadSensitiveScopedRecord({}, userScope), false);
  assert.equal(canReadSensitiveScopedRecord(recordScope, {}), false);
  assert.equal(canReadSensitiveScopedRecord(recordScope, userScope), true);
  assert.equal(canReadSensitiveScopedRecord(recordScope, otherTenant), false);
});
