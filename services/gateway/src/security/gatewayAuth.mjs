import {
  hasCompleteIdentityScope,
  normalizeIdentityScope
} from './identityScope.mjs';
import { withOptionalAbortSignal } from '../shared/abort.mjs';

const IDENTITY_REJECTED = Object.freeze({
  ok: false,
  statusCode: 401,
  reason: 'identity_rejected',
  message: 'The authenticated identity was rejected.'
});

const IDENTITY_UNAVAILABLE = Object.freeze({
  ok: false,
  statusCode: 503,
  reason: 'identity_unavailable',
  message: 'Identity verification is temporarily unavailable.'
});

export function authErrorResponse(authResult) {
  return {
    ok: false,
    error: {
      code: authResult.reason || 'gateway_auth_failed',
      message: authResult.message || 'The gateway rejected the request.'
    }
  };
}

export async function verifyCustomerSupportAgentGatewayAuth({
  headers = {},
  identityResolver,
  signal
} = {}) {
  const authorization = firstHeader(headers.authorization).trim();
  const clientId = firstHeader(headers.clientid || headers['client-id']).trim();
  if (!authorization || !clientId) {
    return {
      ok: false,
      statusCode: 401,
      reason: 'gateway_login_headers_missing',
      message: 'Authorization and ClientID are required.'
    };
  }
  if (typeof identityResolver !== 'function') return { ...IDENTITY_UNAVAILABLE };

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

  if (!hasCompleteIdentityScope(resolvedIdentity)) return { ...IDENTITY_REJECTED };
  return {
    ok: true,
    reason: 'identity_provider_resolved',
    tokenTransport: 'authorization-clientid',
    tokenRole: 'gateway-session',
    authContext: normalizeIdentityScope(resolvedIdentity)
  };
}

export async function verifyCustomerSupportAgentGatewayAuthAsync(input = {}) {
  return verifyCustomerSupportAgentGatewayAuth(input);
}

function firstHeader(value) {
  return Array.isArray(value) ? String(value[0] || '') : String(value || '');
}
