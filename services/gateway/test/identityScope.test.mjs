import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canReadExactRuntimeScopedRecord,
  canReadIdentityScopedRecord,
  canReadSensitiveScopedRecord,
  hasCompleteIdentityScope,
  normalizeIdentityScope
} from '../src/security/identityScope.mjs';

test('normalizes identity scope as a backend-owned tenant merchant person contract', () => {
  const scope = normalizeIdentityScope({
    tenantId: 'tnt_clinkpay',
    merchantId: 'mch_demo',
    personId: 'person_ops',
    scoped: true,
    source: 'token_scope_binding',
    roles: ['admin'],
    scopes: ['assistant:read']
  });

  assert.deepEqual(scope, {
    schema_version: 'assistant.identity_scope.v1',
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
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
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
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

test('requires exact merchant and person match for person-scoped records', () => {
  const recordScope = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const samePerson = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const otherPerson = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_finance',
    scoped: true
  });
  const tenantOnly = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    scoped: true
  });

  assert.equal(canReadIdentityScopedRecord(recordScope, samePerson), true);
  assert.equal(canReadIdentityScopedRecord(recordScope, otherPerson), false);
  assert.equal(canReadIdentityScopedRecord(recordScope, tenantOnly), false);
});

test('allows full identities to read legacy tenant-only records without weakening person-scoped records', () => {
  const legacyTenantRecord = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    scoped: true
  });
  const personScope = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const otherTenant = normalizeIdentityScope({
    tenant_id: 'tnt_other',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });

  assert.equal(canReadIdentityScopedRecord(legacyTenantRecord, personScope), true);
  assert.equal(canReadIdentityScopedRecord(legacyTenantRecord, otherTenant), false);
  assert.equal(canReadIdentityScopedRecord({}, personScope), true);
});

test('exact runtime reads require a complete tenant merchant person match', () => {
  const personScope = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const samePerson = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const legacyTenantRecord = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    scoped: true
  });
  const legacyMerchantRecord = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    scoped: true
  });
  const otherPerson = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_finance',
    scoped: true
  });

  assert.equal(canReadExactRuntimeScopedRecord(samePerson, personScope), true);
  assert.equal(canReadExactRuntimeScopedRecord(legacyTenantRecord, personScope), false);
  assert.equal(canReadExactRuntimeScopedRecord(legacyMerchantRecord, personScope), false);
  assert.equal(canReadExactRuntimeScopedRecord(otherPerson, personScope), false);
});

test('fails closed for sensitive records without a scoped record identity', () => {
  const personScope = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const otherTenant = normalizeIdentityScope({
    tenant_id: 'tnt_other',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });
  const recordScope = normalizeIdentityScope({
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_demo',
    person_id: 'person_ops',
    scoped: true
  });

  assert.equal(canReadSensitiveScopedRecord({}, personScope), false);
  assert.equal(canReadSensitiveScopedRecord(recordScope, {}), false);
  assert.equal(canReadSensitiveScopedRecord(recordScope, personScope), true);
  assert.equal(canReadSensitiveScopedRecord(recordScope, otherTenant), false);
});
