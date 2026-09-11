import { normalizeIdentityScope } from './identityScope.mjs';
import {
  abortReason,
  createLinkedAbortScope,
  isRequestAbort
} from '../shared/abort.mjs';

const USER_INFO_PATH = '/platform/user/getInfo';
const CURRENT_MERCHANT_PATH = '/platform/merchant-auth/dynamic/current';
const IDENTITY_REJECTED = 'identity_rejected';
const IDENTITY_UNAVAILABLE = 'identity_unavailable';

export function createCompanyIdentityResolver({
  baseUrl,
  timeoutMs = 3_000,
  fetchImpl = globalThis.fetch
} = {}) {
  const identityBaseUrl = normalizeBaseUrl(baseUrl);

  return async function resolveCompanyIdentity({
    authorization,
    clientId,
    signal
  } = {}) {
    if (!identityBaseUrl) {
      throw identityError(
        503,
        IDENTITY_UNAVAILABLE,
        'Company identity service is not configured.'
      );
    }
    if (typeof fetchImpl !== 'function') {
      throw identityError(
        503,
        IDENTITY_UNAVAILABLE,
        'Company identity service is unavailable.'
      );
    }

    const headers = {
      accept: 'application/json',
      authorization: requiredCredential(authorization),
      ClientID: requiredCredential(clientId)
    };
    const [userInfo, currentMerchant] = await Promise.all([
      requestIdentityJson({
        baseUrl: identityBaseUrl,
        path: USER_INFO_PATH,
        headers,
        timeoutMs,
        fetchImpl,
        signal
      }),
      requestIdentityJson({
        baseUrl: identityBaseUrl,
        path: CURRENT_MERCHANT_PATH,
        headers,
        timeoutMs,
        fetchImpl,
        signal
      })
    ]);

    return identityFromResponses({ userInfo, currentMerchant });
  };
}

export function isCompanyIdentityBaseUrl(value) {
  return Boolean(normalizeBaseUrl(value));
}

export function identityFromResponses({
  userInfo = {},
  currentMerchant = {}
} = {}) {
  const user = objectValue(userInfo.user) || userInfo;
  const tenant = objectValue(currentMerchant.tenant) || {};
  const merchant = objectValue(currentMerchant.dynamicMerchant) || {};
  const userTenantId = identityValue(user.tenantId ?? user.tenant_id);
  const tenantId = identityValue(
    tenant.tenantId
      ?? tenant.tenant_id
      ?? currentMerchant.tenantId
      ?? currentMerchant.tenant_id
  );
  const merchantId = identityValue(
    merchant.merchantId
      ?? merchant.merchant_id
      ?? currentMerchant.merchantId
      ?? currentMerchant.merchant_id
  );
  const personId = identityValue(
    user.personId
      ?? user.person_id
      ?? user.userId
      ?? user.user_id
      ?? user.id
  );

  if (!userTenantId || !tenantId || !merchantId || !personId) {
    throw identityError(
      401,
      IDENTITY_REJECTED,
      'The current login session has no complete tenant, merchant, and person identity.'
    );
  }
  if (userTenantId && userTenantId !== tenantId) {
    throw identityError(
      401,
      IDENTITY_REJECTED,
      'The current login session tenant does not match the selected merchant tenant.'
    );
  }

  return normalizeIdentityScope({
    tenant_id: tenantId,
    merchant_id: merchantId,
    person_id: personId,
    roles: normalizedList([
      ...listValue(userInfo.roles),
      ...listValue(user.roles).map(role => (
        typeof role === 'object' && role !== null
          ? role.roleKey ?? role.role_key ?? role.name
          : role
      ))
    ]),
    scopes: normalizedList(userInfo.permissions),
    scoped: true,
    source: 'company_identity_services'
  });
}

async function requestIdentityJson({
  baseUrl,
  path,
  headers,
  timeoutMs,
  fetchImpl,
  signal
}) {
  const abortScope = createLinkedAbortScope({
    signal,
    timeoutMs: Math.max(250, Number(timeoutMs) || 3_000),
    timeoutCode: 'identity_timeout'
  });

  try {
    const response = await fetchImpl(identityServiceUrl(baseUrl, path), {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: abortScope.signal
    });
    if (response.status === 401 || response.status === 403) {
      throw identityError(
        401,
        IDENTITY_REJECTED,
        'The company login session is no longer valid.'
      );
    }
    if (!response.ok) {
      throw identityError(
        503,
        IDENTITY_UNAVAILABLE,
        'Company identity service is unavailable.'
      );
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw identityError(
        503,
        IDENTITY_UNAVAILABLE,
        'Company identity service returned an invalid response.'
      );
    }
    return unwrapCompanyResponse(payload);
  } catch (error) {
    if (error?.code && Number.isInteger(error?.statusCode)) throw error;
    if (isRequestAbort(error, signal)) throw abortReason(signal);
    if (error?.name === 'AbortError') {
      throw identityError(
        503,
        IDENTITY_UNAVAILABLE,
        'Company identity service timed out.'
      );
    }
    throw identityError(
      503,
      IDENTITY_UNAVAILABLE,
      'Company identity service is unavailable.'
    );
  } finally {
    abortScope.close();
  }
}

function unwrapCompanyResponse(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw identityError(
      503,
      IDENTITY_UNAVAILABLE,
      'Company identity service returned an invalid response.'
    );
  }

  if ('code' in payload) {
    const code = String(payload.code ?? '');
    if (!['0', '200'].includes(code)) {
      if (['401', '403'].includes(code)) {
        throw identityError(
          401,
          IDENTITY_REJECTED,
          'The company login session is no longer valid.'
        );
      }
      throw identityError(
        503,
        IDENTITY_UNAVAILABLE,
        'Company identity service is unavailable.'
      );
    }
    return objectValue(payload.data) || {};
  }

  return payload;
}

function normalizeBaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return '';
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) return '';
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return '';
  const pathname = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${pathname}/`;
}

function identityServiceUrl(baseUrl, path) {
  return new URL(String(path || '').replace(/^\/+/, ''), baseUrl);
}

function requiredCredential(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 8_192 || /[\r\n]/.test(text)) {
    throw identityError(
      401,
      IDENTITY_REJECTED,
      'Authorization and ClientID are invalid.'
    );
  }
  return text;
}

function identityValue(value) {
  const text = String(value ?? '').trim();
  if (!text || text.length > 160 || /[\r\n]/.test(text)) return '';
  return text;
}

function normalizedList(values) {
  return [...new Set(listValue(values)
    .map(value => String(value ?? '').trim())
    .filter(value => value && value.length <= 96 && !/[\r\n,]/.test(value))
  )].slice(0, 32);
}

function listValue(value) {
  if (Array.isArray(value)) return value;
  return String(value || '')
    .split(',')
    .map(item => item.trim())
    .filter(Boolean);
}

function objectValue(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : null;
}

function identityError(statusCode, code, publicMessage) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}
