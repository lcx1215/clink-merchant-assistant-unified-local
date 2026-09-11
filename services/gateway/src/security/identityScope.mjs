export const IDENTITY_SCOPE_SCHEMA_VERSION = 'assistant.identity_scope.v1';

const MAX_ID_LENGTH = 120;

export function normalizeIdentityScope(value = {}) {
  const input = value && typeof value === 'object' ? value : {};
  const tenantId = sanitizeIdentityId(input.tenant_id ?? input.tenantId);
  const merchantId = sanitizeIdentityId(input.merchant_id ?? input.merchantId);
  const personId = sanitizeIdentityId(input.person_id ?? input.personId);
  const scoped = Boolean(input.scoped);

  return {
    schema_version: IDENTITY_SCOPE_SCHEMA_VERSION,
    tenant_id: tenantId,
    merchant_id: merchantId,
    person_id: personId,
    scoped,
    source: sanitizeIdentityText(input.source || (scoped ? 'identity_scope' : 'unscoped'), 80),
    roles: sanitizeIdentityList(input.roles),
    scopes: sanitizeIdentityList(input.scopes)
  };
}

export function identityScopeFromInput(input = {}) {
  const metadata = input?.metadata && typeof input.metadata === 'object' ? input.metadata : {};
  return normalizeIdentityScope(
    input.identity_scope
      || input.identityScope
      || input.auth_context
      || input.authContext
      || metadata.identity_scope
      || metadata.identityScope
      || metadata.auth_context
      || metadata.authContext
      || {}
  );
}

export function canReadIdentityScopedRecord(recordScopeValue = {}, requesterScopeValue = {}) {
  const recordScope = normalizeIdentityScope(recordScopeValue);
  const requesterScope = normalizeIdentityScope(requesterScopeValue);

  // Public knowledge records intentionally have no identity scope and remain
  // readable by every requester. Sensitive record readers must use the
  // fail-closed variant below instead.
  if (!recordScope.scoped || !recordScope.tenant_id) return true;
  if (!requesterScope.scoped || !requesterScope.tenant_id) return false;
  if (recordScope.tenant_id !== requesterScope.tenant_id) return false;
  if (recordScope.merchant_id && recordScope.merchant_id !== requesterScope.merchant_id) return false;
  if (recordScope.person_id && recordScope.person_id !== requesterScope.person_id) return false;

  return true;
}

export function canReadSensitiveScopedRecord(recordScopeValue = {}, requesterScopeValue = {}) {
  const recordScope = normalizeIdentityScope(recordScopeValue);
  const requesterScope = normalizeIdentityScope(requesterScopeValue);

  if (!requesterScope.scoped || !requesterScope.tenant_id) return false;
  if (!recordScope.scoped || !recordScope.tenant_id) return false;
  return canReadIdentityScopedRecord(recordScope, requesterScope);
}

export function canReadRuntimeScopedRecord(recordScopeValue = {}, requesterScopeValue = {}) {
  const recordScope = normalizeIdentityScope(recordScopeValue);
  if (!recordScope.scoped || !recordScope.tenant_id) return false;
  return canReadIdentityScopedRecord(recordScope, requesterScopeValue);
}

export function canReadExactRuntimeScopedRecord(
  recordScopeValue = {},
  requesterScopeValue = {}
) {
  if (
    !hasCompleteIdentityScope(recordScopeValue)
    || !hasCompleteIdentityScope(requesterScopeValue)
  ) {
    return false;
  }
  const recordScope = normalizeIdentityScope(recordScopeValue);
  const requesterScope = normalizeIdentityScope(requesterScopeValue);
  return (
    recordScope.tenant_id === requesterScope.tenant_id
    && recordScope.merchant_id === requesterScope.merchant_id
    && recordScope.person_id === requesterScope.person_id
  );
}

export function identityScopeGranularity(scopeValue = {}) {
  const scope = normalizeIdentityScope(scopeValue);
  if (!scope.scoped || !scope.tenant_id) return 'unscoped';
  if (scope.tenant_id && scope.merchant_id && scope.person_id) return 'tenant_merchant_person';
  if (scope.tenant_id && scope.merchant_id) return 'tenant_merchant';
  return 'tenant';
}

export function hasScopedIdentity(scopeValue = {}) {
  const scope = normalizeIdentityScope(scopeValue);
  return Boolean(scope.scoped && scope.tenant_id);
}

export function hasCompleteIdentityScope(scopeValue = {}) {
  if (!scopeValue || typeof scopeValue !== 'object' || Array.isArray(scopeValue)) {
    return false;
  }
  if (scopeValue.scoped !== true) return false;
  if (!hasValidIdentityId(scopeValue.tenant_id ?? scopeValue.tenantId)) return false;
  if (!hasValidIdentityId(scopeValue.merchant_id ?? scopeValue.merchantId)) return false;
  if (!hasValidIdentityId(scopeValue.person_id ?? scopeValue.personId)) return false;

  const scope = normalizeIdentityScope(scopeValue);
  return Boolean(
    scope.scoped
    && scope.tenant_id
    && scope.merchant_id
    && scope.person_id
  );
}

function hasValidIdentityId(value) {
  if (typeof value !== 'string') return false;
  const normalized = sanitizeIdentityId(value);
  return Boolean(normalized && normalized === value.trim());
}

function sanitizeIdentityId(value) {
  const normalized = normalizeIdentityText(value);
  return normalized.length <= MAX_ID_LENGTH ? normalized : '';
}

function sanitizeIdentityList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, 20)
    .map(item => sanitizeIdentityText(item, 80))
    .filter(Boolean);
}

function sanitizeIdentityText(value, maxLength) {
  return normalizeIdentityText(value)
    .slice(0, maxLength);
}

function normalizeIdentityText(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
