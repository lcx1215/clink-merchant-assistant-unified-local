export const IDENTITY_SCOPE_SCHEMA_VERSION = 'assistant.identity_scope.v2';

const MAX_ID_LENGTH = 120;

export function normalizeIdentityScope(value = {}) {
  const input = value && typeof value === 'object' ? value : {};
  const tenantId = sanitizeIdentityId(input.tenant_id ?? input.tenantId);
  const accountId = sanitizeIdentityId(input.account_id ?? input.accountId);
  const userId = sanitizeIdentityId(input.user_id ?? input.userId);
  const scoped = Boolean(input.scoped);

  return {
    schema_version: IDENTITY_SCOPE_SCHEMA_VERSION,
    tenant_id: tenantId,
    account_id: accountId,
    user_id: userId,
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

export function identityScopeFromRecord(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { scoped: true, source: 'invalid_record_scope' };
  }

  const aliases = [
    'identity_scope', 'identityScope', 'auth_context', 'authContext',
    'access_scope', 'accessScope'
  ];
  const sources = [];
  const metadata = input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
    ? input.metadata
    : null;
  for (const container of [input, metadata]) {
    if (!container) continue;
    for (const key of aliases) {
      if (Object.hasOwn(container, key)) sources.push(container[key]);
    }
  }
  if ([
    'tenant_id', 'tenantId', 'account_id', 'accountId', 'user_id', 'userId', 'scoped'
  ].some(key => Object.hasOwn(input, key))) {
    sources.push(input);
  }
  if (sources.length === 0) return {};
  if (sources.some(value => !isValidRecordScopeDeclaration(value))) {
    return { scoped: true, source: 'invalid_record_scope' };
  }

  const normalized = sources.map(normalizeIdentityScope);
  const first = normalized[0];
  if (normalized.some(scope => (
    scope.scoped !== first.scoped
    || scope.tenant_id !== first.tenant_id
    || scope.account_id !== first.account_id
    || scope.user_id !== first.user_id
  ))) {
    return { scoped: true, source: 'conflicting_record_scope' };
  }
  return first;
}

function isValidRecordScopeDeclaration(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const keys = [
    'tenant_id', 'tenantId', 'account_id', 'accountId', 'user_id', 'userId',
    'scoped', 'source', 'schema_version', 'roles', 'scopes'
  ];
  if (!keys.some(key => Object.hasOwn(value, key))) return false;

  for (const key of ['tenant_id', 'tenantId', 'account_id', 'accountId', 'user_id', 'userId']) {
    if (Object.hasOwn(value, key) && !hasValidIdentityId(value[key])) return false;
  }
  if (Object.hasOwn(value, 'scoped') && typeof value.scoped !== 'boolean') return false;
  if (Object.hasOwn(value, 'source') && typeof value.source !== 'string') return false;
  if (Object.hasOwn(value, 'schema_version') && typeof value.schema_version !== 'string') return false;
  if (Object.hasOwn(value, 'roles') && !Array.isArray(value.roles)) return false;
  if (Object.hasOwn(value, 'scopes') && !Array.isArray(value.scopes)) return false;

  const hasIdentity = [
    'tenant_id', 'tenantId', 'account_id', 'accountId', 'user_id', 'userId'
  ].some(key => Object.hasOwn(value, key));
  if (hasIdentity && value.scoped !== true) return false;
  if (value.scoped === true && !hasValidIdentityId(value.tenant_id ?? value.tenantId)) {
    return false;
  }
  if (value.scoped === false && hasIdentity) return false;
  return true;
}

export function canReadIdentityScopedRecord(recordScopeValue = {}, requesterScopeValue = {}) {
  const recordScope = normalizeIdentityScope(recordScopeValue);
  const requesterScope = normalizeIdentityScope(requesterScopeValue);

  // Public knowledge records intentionally have no identity scope and remain
  // readable by every requester. Sensitive record readers must use the
  // fail-closed variant below instead.
  if (isExplicitlyUnscopedRecord(recordScopeValue)) return true;
  if (!requesterScope.scoped || !requesterScope.tenant_id) return false;
  if (!recordScope.scoped || !recordScope.tenant_id) return false;
  if (recordScope.tenant_id !== requesterScope.tenant_id) return false;
  if (recordScope.account_id && recordScope.account_id !== requesterScope.account_id) return false;
  if (recordScope.user_id && recordScope.user_id !== requesterScope.user_id) return false;

  return true;
}

function isExplicitlyUnscopedRecord(value) {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  if (Object.keys(value).length === 0) return true;

  return value.schema_version === IDENTITY_SCOPE_SCHEMA_VERSION
    && value.source === 'unscoped'
    && value.scoped === false
    && !sanitizeIdentityId(value.tenant_id ?? value.tenantId)
    && !sanitizeIdentityId(value.account_id ?? value.accountId)
    && !sanitizeIdentityId(value.user_id ?? value.userId)
    && !(Array.isArray(value.roles) && value.roles.length > 0)
    && !(Array.isArray(value.scopes) && value.scopes.length > 0)
    && Object.keys(value).every((key) => [
      'schema_version', 'source', 'scoped', 'tenant_id', 'tenantId',
      'account_id', 'accountId', 'user_id', 'userId', 'roles', 'scopes'
    ].includes(key));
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
    && recordScope.account_id === requesterScope.account_id
    && recordScope.user_id === requesterScope.user_id
  );
}

export function identityScopeGranularity(scopeValue = {}) {
  const scope = normalizeIdentityScope(scopeValue);
  if (!scope.scoped || !scope.tenant_id) return 'unscoped';
  if (scope.tenant_id && scope.account_id && scope.user_id) return 'tenant_account_user';
  if (scope.tenant_id && scope.account_id) return 'tenant_account';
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
  if (!hasValidIdentityId(scopeValue.account_id ?? scopeValue.accountId)) return false;
  if (!hasValidIdentityId(scopeValue.user_id ?? scopeValue.userId)) return false;

  const scope = normalizeIdentityScope(scopeValue);
  return Boolean(
    scope.scoped
    && scope.tenant_id
    && scope.account_id
    && scope.user_id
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
