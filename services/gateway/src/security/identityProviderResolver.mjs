import { normalizeIdentityScope } from './identityScope.mjs';
import { isSecureEndpoint } from './secureEndpoint.mjs';
import { readBoundedResponseText } from '../http/readBoundedResponseText.mjs';
import {
  abortReason,
  createLinkedAbortScope,
  isRequestAbort
} from '../shared/abort.mjs';

const IDENTITY_REJECTED = 'identity_rejected';
const IDENTITY_UNAVAILABLE = 'identity_unavailable';
const MAX_IDENTITY_RESPONSE_BYTES = 64 * 1024;

export function createIdentityProviderResolver({
  baseUrl,
  resolvePath = '/v1/identity/resolve',
  healthPath = '',
  timeoutMs = 3_000,
  fetchImpl = globalThis.fetch
} = {}) {
  const identityBaseUrl = normalizeBaseUrl(baseUrl);
  const path = normalizeResolvePath(resolvePath);
  const readinessPath = normalizeResolvePath(healthPath);

  const resolveIdentity = async function resolveIdentity({ authorization, clientId, signal } = {}) {
    if (!identityBaseUrl || !path) {
      throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider is not configured.');
    }
    if (typeof fetchImpl !== 'function') {
      throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider is unavailable.');
    }

    const abortScope = createLinkedAbortScope({
      signal,
      timeoutMs: Math.max(250, Number(timeoutMs) || 3_000),
      timeoutCode: 'identity_timeout'
    });
    try {
      const response = await fetchImpl(new URL(path, identityBaseUrl), {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          authorization: requiredCredential(authorization),
          ClientID: requiredCredential(clientId)
        },
        body: '{}',
        redirect: 'error',
        signal: abortScope.signal
      });
      if (response.status === 401 || response.status === 403) {
        throw identityError(401, IDENTITY_REJECTED, 'The authenticated user could not be verified.');
      }
      if (!response.ok) {
        throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider is unavailable.');
      }
      let payload;
      try {
        payload = JSON.parse(await readBoundedResponseText(
          response,
          MAX_IDENTITY_RESPONSE_BYTES
        ));
      } catch {
        throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider returned an invalid response.');
      }
      return identityFromResponse(payload);
    } catch (error) {
      if (error?.code && Number.isInteger(error?.statusCode)) throw error;
      if (isRequestAbort(error, signal)) throw abortReason(signal);
      if (error?.name === 'AbortError') {
        throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider timed out.');
      }
      throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider is unavailable.');
    } finally {
      abortScope.close();
    }
  };

  resolveIdentity.assertReady = async function assertReady() {
    if (!identityBaseUrl || !readinessPath || typeof fetchImpl !== 'function') {
      throw identityError(503, 'identity_provider_readiness_not_configured', 'Identity provider readiness is not configured.');
    }
    const abortScope = createLinkedAbortScope({
      timeoutMs: Math.max(250, Number(timeoutMs) || 3_000),
      timeoutCode: 'identity_timeout'
    });
    try {
      const response = await fetchImpl(new URL(readinessPath, identityBaseUrl), {
        method: 'GET',
        headers: { accept: 'application/json' },
        redirect: 'error',
        signal: abortScope.signal
      });
      if (!response.ok) {
        throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider is unavailable.');
      }
      return { ok: true };
    } catch (error) {
      if (error?.code && Number.isInteger(error?.statusCode)) throw error;
      if (error?.name === 'AbortError') {
        throw identityError(503, 'identity_timeout', 'Identity provider readiness timed out.');
      }
      throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider is unavailable.');
    } finally {
      abortScope.close();
    }
  };

  return resolveIdentity;
}

export function isIdentityProviderBaseUrl(value) {
  return Boolean(normalizeBaseUrl(value));
}

export function identityFromResponse(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw identityError(503, IDENTITY_UNAVAILABLE, 'Identity provider returned an invalid response.');
  }
  if (isRejectedIdentityEnvelope(value)) {
    throw identityError(401, IDENTITY_REJECTED, 'The authenticated user could not be verified.');
  }
  const envelope = objectValue(value.data) || value;
  if (isRejectedIdentityEnvelope(envelope)) {
    throw identityError(401, IDENTITY_REJECTED, 'The authenticated user could not be verified.');
  }
  const identity = objectValue(envelope.identity) || envelope;
  if (isRejectedIdentityEnvelope(identity)) {
    throw identityError(401, IDENTITY_REJECTED, 'The authenticated user could not be verified.');
  }
  const tenantId = identityValue(identity.tenant_id ?? identity.tenantId);
  const accountId = identityValue(identity.account_id ?? identity.accountId);
  const userId = identityValue(identity.user_id ?? identity.userId ?? identity.sub);
  if (!tenantId || !accountId || !userId) {
    throw identityError(401, IDENTITY_REJECTED, 'Identity provider did not return a complete tenant, account, and user scope.');
  }
  return normalizeIdentityScope({
    tenant_id: tenantId,
    account_id: accountId,
    user_id: userId,
    roles: normalizedList(identity.roles),
    scopes: normalizedList(identity.scopes ?? identity.permissions),
    scoped: true,
    source: 'identity_provider'
  });
}

function normalizeBaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let parsed;
  try { parsed = new URL(raw); } catch { return ''; }
  if (!isSecureEndpoint(raw)) return '';
  parsed.pathname = `${parsed.pathname.replace(/\/+$/u, '')}/`;
  return parsed.toString();
}

function normalizeResolvePath(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 500 || /[?#\\\s]/u.test(raw) || raw.startsWith('//')) return '';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

function requiredCredential(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 8_192 || /[\r\n]/u.test(text)) {
    throw identityError(401, IDENTITY_REJECTED, 'Authorization and ClientID are invalid.');
  }
  return text;
}

function normalizedList(value) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return [...new Set(values.map(item => {
    if (typeof item === 'string' || typeof item === 'number') return String(item).trim();
    if (!item || typeof item !== 'object') return '';
    return String(item.name ?? item.role ?? item.scope ?? item.permission ?? '').trim();
  }).filter(Boolean))];
}

function identityValue(value) {
  const raw = String(value ?? '');
  if (/[\u0000-\u001f\u007f-\u009f]/u.test(raw)) return '';
  const text = raw.trim();
  return text && text.length <= 200 ? text : '';
}

function objectValue(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function isRejectedIdentityEnvelope(value) {
  return value?.ok === false || value?.authenticated === false;
}

function identityError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}
