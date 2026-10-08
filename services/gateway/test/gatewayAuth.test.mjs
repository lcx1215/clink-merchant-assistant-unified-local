import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authErrorResponse,
  verifyCustomerSupportAgentGatewayAuth,
  verifyCustomerSupportAgentGatewayAuthAsync
} from '../src/security/gatewayAuth.mjs';

const headers = {
  authorization: 'Bearer fixture-session-token',
  clientid: 'fixture-client-id'
};

test('gateway auth resolves a trusted identity and never echoes credentials', async () => {
  const calls = [];
  const identityResolver = async input => {
    calls.push(input);
    return resolvedIdentity();
  };
  const result = await verifyCustomerSupportAgentGatewayAuth({
    headers: { ...headers, 'x-agent-tenant-id': 'browser-spoof' },
    identityResolver
  });
  const asyncResult = await verifyCustomerSupportAgentGatewayAuthAsync({
    headers,
    identityResolver
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'identity_provider_resolved');
  assert.equal(result.authContext.source, 'identity_provider');
  assert.deepEqual(calls, [
    { authorization: headers.authorization, clientId: headers.clientid },
    { authorization: headers.authorization, clientId: headers.clientid }
  ]);
  assert.deepEqual(asyncResult, result);
  assert.doesNotMatch(JSON.stringify(result), /fixture-session-token|fixture-client-id/);
});

test('gateway auth rejects missing credentials before invoking the identity provider', async () => {
  let calls = 0;
  for (const inputHeaders of [{}, { authorization: headers.authorization }, { clientid: headers.clientid }]) {
    const result = await verifyCustomerSupportAgentGatewayAuth({
      headers: inputHeaders,
      identityResolver: async () => { calls += 1; return resolvedIdentity(); }
    });
    assert.equal(result.statusCode, 401);
    assert.equal(result.reason, 'gateway_login_headers_missing');
  }
  assert.equal(calls, 0);
});

test('gateway auth requires an identity adapter and maps upstream failures safely', async () => {
  const missing = await verifyCustomerSupportAgentGatewayAuth({ headers });
  assert.equal(missing.statusCode, 503);
  assert.equal(missing.reason, 'identity_unavailable');

  for (const [code, expected] of [
    ['identity_rejected', 401],
    ['identity_provider_timeout', 503]
  ]) {
    const result = await verifyCustomerSupportAgentGatewayAuth({
      headers,
      identityResolver: async () => {
        const error = new Error('sensitive provider response');
        error.code = code;
        error.statusCode = 418;
        throw error;
      }
    });
    assert.equal(result.statusCode, expected);
    assert.doesNotMatch(JSON.stringify(result), /sensitive provider response|fixture-session-token/);
  }
});

test('gateway auth rejects incomplete or unscoped identities', async () => {
  for (const identity of [
    {},
    { tenant_id: 'tenant_a', account_id: 'account_a', user_id: 'user_a' },
    { scoped: true, tenant_id: 'tenant_a', user_id: 'user_a' },
    { scoped: true, tenant_id: 'tenant_a', account_id: 'account_a' },
    { scoped: true, tenant_id: 'tenant_a', account_id: 'account_a', user_id: 1 }
  ]) {
    const result = await verifyCustomerSupportAgentGatewayAuth({
      headers,
      identityResolver: async () => identity
    });
    assert.equal(result.statusCode, 401);
    assert.equal(result.reason, 'identity_rejected');
  }
});

test('gateway auth propagates cancellation and produces a stable error envelope', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    verifyCustomerSupportAgentGatewayAuth({
      headers,
      signal: controller.signal,
      identityResolver: async () => {
        const error = new Error('cancelled');
        error.code = 'request_cancelled';
        throw error;
      }
    }),
    { code: 'request_cancelled' }
  );

  assert.deepEqual(authErrorResponse({ reason: 'identity_rejected' }), {
    ok: false,
    error: { code: 'identity_rejected', message: 'The gateway rejected the request.' }
  });
});

function resolvedIdentity() {
  return {
    schema_version: 'assistant.identity_scope.v2',
    tenant_id: 'tenant_example',
    account_id: 'account_example',
    user_id: 'user_example',
    scoped: true,
    source: 'identity_provider',
    roles: ['support_agent'],
    scopes: ['assistant:query']
  };
}
