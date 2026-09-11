import {
  hasCompleteIdentityScope,
  normalizeIdentityScope
} from './identityScope.mjs';
import { withOptionalAbortSignal } from '../shared/abort.mjs';

const IDENTITY_REJECTED = Object.freeze({
  ok: false,
  statusCode: 401,
  reason: 'identity_rejected',
  message: 'Company identity was rejected.'
});

const IDENTITY_UNAVAILABLE = Object.freeze({
  ok: false,
  statusCode: 503,
  reason: 'identity_unavailable',
  message: 'Company identity is temporarily unavailable.'
});

const FEATURE_ACCESS_DENIED = Object.freeze({
  ok: false,
  statusCode: 403,
  reason: 'customer_support_agent_not_enabled',
  message: 'Customer support agent is not enabled for this login user.'
});

const FEATURE_ACCESS_UNAVAILABLE = Object.freeze({
  ok: false,
  statusCode: 503,
  reason: 'customer_support_access_unavailable',
  message: 'Customer support access is temporarily unavailable.'
});

export function authErrorResponse(authResult) {
  return {
    ok: false,
    error: {
      code: authResult.reason || 'company_gateway_auth_failed',
      message: authResult.message || 'The company gateway rejected the request.'
    }
  };
}

export async function verifyCustomerSupportAgentGatewayAuth({
  headers = {},
  featureAccessResolver,
  identityResolver,
  signal
} = {}) {
  const authorization = firstHeader(headers.authorization).trim();
  const clientId = firstHeader(headers.clientid || headers['client-id']).trim();
  if (!authorization || !clientId) {
    return {
      ok: false,
      statusCode: 401,
      reason: 'company_gateway_login_headers_missing',
      message: 'Authorization and ClientID are required.'
    };
  }

  if (typeof identityResolver !== 'function') {
    return { ...IDENTITY_UNAVAILABLE };
  }

  let resolvedIdentity;
  try {
    resolvedIdentity = await identityResolver(withOptionalAbortSignal({
      authorization,
      clientId
    }, signal));
  } catch (error) {
    if (signal?.aborted || ['request_cancelled', 'client_disconnected'].includes(String(error?.code || ''))) {
      throw error;
    }
    return error?.code === 'identity_rejected'
      ? { ...IDENTITY_REJECTED }
      : { ...IDENTITY_UNAVAILABLE };
  }

  if (!hasCompleteIdentityScope(resolvedIdentity)) {
    return { ...IDENTITY_REJECTED };
  }
  const authContext = normalizeIdentityScope(resolvedIdentity);

  if (typeof featureAccessResolver !== 'function') {
    return { ...FEATURE_ACCESS_UNAVAILABLE };
  }

  let featureEnabled;
  try {
    featureEnabled = await featureAccessResolver(withOptionalAbortSignal({
      authorization,
      clientId
    }, signal));
  } catch (error) {
    if (signal?.aborted || ['request_cancelled', 'client_disconnected'].includes(String(error?.code || ''))) {
      throw error;
    }
    if (error?.code === 'identity_rejected') {
      return { ...IDENTITY_REJECTED };
    }
    return { ...FEATURE_ACCESS_UNAVAILABLE };
  }
  if (featureEnabled !== true) {
    return { ...FEATURE_ACCESS_DENIED };
  }

  return {
    ok: true,
    reason: 'company_gateway_identity_resolved',
    tokenTransport: 'authorization-clientid',
    tokenRole: 'company-gateway',
    authContext
  };
}

export async function verifyCustomerSupportAgentGatewayAuthAsync(input = {}) {
  return verifyCustomerSupportAgentGatewayAuth(input);
}

function firstHeader(value) {
  return Array.isArray(value) ? String(value[0] || '') : String(value || '');
}
