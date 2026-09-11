import {
  abortReason,
  createLinkedAbortScope,
  isRequestAbort
} from '../shared/abort.mjs';

const CUSTOMER_SUPPORT_ACCESS_PATH = '/platform/customer-support-agent/enabled';
const ACCESS_UNAVAILABLE = 'customer_support_access_unavailable';
const IDENTITY_REJECTED = 'identity_rejected';

export function createCompanyFeatureAccessResolver({
  baseUrl,
  timeoutMs = 3_000,
  fetchImpl = globalThis.fetch
} = {}) {
  const accessBaseUrl = normalizeBaseUrl(baseUrl);

  return async function resolveCompanyFeatureAccess({
    authorization,
    clientId,
    signal
  } = {}) {
    if (!accessBaseUrl || typeof fetchImpl !== 'function') {
      throw accessError(
        503,
        ACCESS_UNAVAILABLE,
        'Customer support access is temporarily unavailable.'
      );
    }

    const decision = await requestFeatureAccess({
      baseUrl: accessBaseUrl,
      path: CUSTOMER_SUPPORT_ACCESS_PATH,
      headers: {
        accept: 'application/json',
        authorization: requiredCredential(authorization),
        ClientID: requiredCredential(clientId)
      },
      timeoutMs,
      fetchImpl,
      signal
    });

    return decision;
  };
}

export function featureAccessFromResponse(value) {
  if (typeof value === 'boolean') {
    return value;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw accessError(
      503,
      ACCESS_UNAVAILABLE,
      'Customer support access returned an invalid response.'
    );
  }
  if (typeof value.enabled !== 'boolean') {
    throw accessError(
      503,
      ACCESS_UNAVAILABLE,
      'Customer support access returned an invalid response.'
    );
  }
  return value.enabled;
}

async function requestFeatureAccess({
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
    timeoutCode: 'customer_support_access_timeout'
  });

  try {
    const response = await fetchImpl(companyServiceUrl(baseUrl, path), {
      method: 'GET',
      headers,
      redirect: 'error',
      signal: abortScope.signal
    });
    if (response.status === 401 || response.status === 403) {
      throw accessError(
        401,
        IDENTITY_REJECTED,
        'The company login session is no longer valid.'
      );
    }
    if (!response.ok) {
      throw accessError(
        503,
        ACCESS_UNAVAILABLE,
        'Customer support access is temporarily unavailable.'
      );
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw accessError(
        503,
        ACCESS_UNAVAILABLE,
        'Customer support access returned an invalid response.'
      );
    }
    return featureAccessFromResponse(unwrapCompanyResponse(payload));
  } catch (error) {
    if (error?.code && Number.isInteger(error?.statusCode)) throw error;
    if (isRequestAbort(error, signal)) throw abortReason(signal);
    if (error?.name === 'AbortError') {
      throw accessError(
        503,
        ACCESS_UNAVAILABLE,
        'Customer support access timed out.'
      );
    }
    throw accessError(
      503,
      ACCESS_UNAVAILABLE,
      'Customer support access is temporarily unavailable.'
    );
  } finally {
    abortScope.close();
  }
}

function unwrapCompanyResponse(payload) {
  if (
    typeof payload !== 'boolean'
    && (!payload || typeof payload !== 'object' || Array.isArray(payload))
  ) {
    throw accessError(
      503,
      ACCESS_UNAVAILABLE,
      'Customer support access returned an invalid response.'
    );
  }

  if (typeof payload === 'object' && 'code' in payload) {
    const code = String(payload.code ?? '');
    if (!['0', '200'].includes(code)) {
      if (['401', '403'].includes(code)) {
        throw accessError(
          401,
          IDENTITY_REJECTED,
          'The company login session is no longer valid.'
        );
      }
      throw accessError(
        503,
        ACCESS_UNAVAILABLE,
        'Customer support access is temporarily unavailable.'
      );
    }
    return payload.data;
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

function companyServiceUrl(baseUrl, path) {
  return new URL(String(path || '').replace(/^\/+/, ''), baseUrl);
}

function requiredCredential(value) {
  const text = String(value || '').trim();
  if (!text || text.length > 8_192 || /[\r\n]/.test(text)) {
    throw accessError(
      401,
      IDENTITY_REJECTED,
      'Authorization and ClientID are invalid.'
    );
  }
  return text;
}

function accessError(statusCode, code, publicMessage) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = statusCode;
  error.publicMessage = publicMessage;
  return error;
}
