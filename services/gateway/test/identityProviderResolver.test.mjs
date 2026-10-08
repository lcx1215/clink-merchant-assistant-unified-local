import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createIdentityProviderResolver,
  identityFromResponse,
  isIdentityProviderBaseUrl
} from '../src/security/identityProviderResolver.mjs';

test('identity provider resolver sends the authenticated session and normalizes its trusted scope', async () => {
  let call;
  const resolver = createIdentityProviderResolver({
    baseUrl: 'https://identity.example.com',
    resolvePath: '/api/v1/resolve',
    fetchImpl: async (url, options) => {
      call = { url: String(url), ...options };
      return jsonResponse({
        identity: {
          tenant_id: 'tenant_demo',
          account_id: 'account_demo',
          user_id: 'user_demo',
          roles: ['support'],
          permissions: ['assistant:query']
        }
      });
    }
  });
  const identity = await resolver({
    authorization: 'Bearer session-token',
    clientId: 'web-client'
  });

  assert.equal(call.url, 'https://identity.example.com/api/v1/resolve');
  assert.equal(call.method, 'POST');
  assert.equal(call.headers.authorization, 'Bearer session-token');
  assert.equal(call.headers.ClientID, 'web-client');
  assert.equal(call.body, '{}');
  assert.equal(call.redirect, 'error');
  assert.deepEqual(identity, {
    schema_version: 'assistant.identity_scope.v2',
    tenant_id: 'tenant_demo',
    account_id: 'account_demo',
    user_id: 'user_demo',
    roles: ['support'],
    scopes: ['assistant:query'],
    scoped: true,
    source: 'identity_provider'
  });
});

test('identity provider readiness uses a bounded unauthenticated health request', async () => {
  let call;
  const resolver = createIdentityProviderResolver({
    baseUrl: 'https://identity.example.com',
    healthPath: '/health/ready',
    timeoutMs: 750,
    fetchImpl: async (url, options) => {
      call = { url: String(url), ...options };
      return jsonResponse({ status: 'UP' });
    }
  });

  assert.deepEqual(await resolver.assertReady(), { ok: true });
  assert.equal(call.url, 'https://identity.example.com/health/ready');
  assert.equal(call.method, 'GET');
  assert.equal(call.redirect, 'error');
  assert.equal('authorization' in call.headers, false);
  assert.equal('ClientID' in call.headers, false);

  const unconfigured = createIdentityProviderResolver({
    baseUrl: 'https://identity.example.com'
  });
  await assert.rejects(unconfigured.assertReady(), {
    code: 'identity_provider_readiness_not_configured'
  });
});

test('identity provider readiness reports an unhealthy dependency', async () => {
  const resolver = createIdentityProviderResolver({
    baseUrl: 'https://identity.example.com',
    healthPath: '/health/ready',
    fetchImpl: async () => jsonResponse({}, 503)
  });

  await assert.rejects(resolver.assertReady(), { code: 'identity_unavailable' });
});

test('identity response supports a canonical scope envelope and rejects incomplete identities', () => {
  assert.equal(identityFromResponse({
    data: {
      identity: {
        tenantId: 'tenant_demo',
        accountId: 'account_demo',
        userId: 'user_demo'
      }
    }
  }).user_id, 'user_demo');

  for (const value of [null, []]) {
    assert.throws(() => identityFromResponse(value), { code: 'identity_unavailable' });
  }
  for (const value of [{}, { ok: false }, { identity: { tenant_id: 'tenant_demo' } }]) {
    assert.throws(() => identityFromResponse(value), { code: 'identity_rejected' });
  }

  const completeIdentity = {
    tenant_id: 'tenant_demo',
    account_id: 'account_demo',
    user_id: 'user_demo'
  };
  for (const value of [
    { data: { authenticated: false, identity: completeIdentity } },
    { data: { ok: false, identity: completeIdentity } },
    { data: { identity: { ...completeIdentity, authenticated: false } } },
    { identity: { ...completeIdentity, ok: false } }
  ]) {
    assert.throws(() => identityFromResponse(value), { code: 'identity_rejected' });
  }
});

test('identity response rejects control characters instead of normalizing identity collisions', () => {
  for (const field of ['tenant_id', 'account_id', 'user_id']) {
    for (const value of [`${field}_safe\u0000attacker`, `${field}_safe\n`]) {
      assert.throws(() => identityFromResponse({
        identity: {
          tenant_id: 'tenant_demo',
          account_id: 'account_demo',
          user_id: 'user_demo',
          [field]: value
        }
      }), { code: 'identity_rejected' });
    }
  }
});

test('identity provider maps unauthorized responses separately from service failures', async () => {
  for (const [status, code] of [[401, 'identity_rejected'], [503, 'identity_unavailable']]) {
    const resolver = createIdentityProviderResolver({
      baseUrl: 'https://identity.example.com',
      fetchImpl: async () => jsonResponse({}, status)
    });
    await assert.rejects(resolver({ authorization: 'Bearer token', clientId: 'client' }), { code });
  }
});

test('identity provider rejects responses larger than its bounded JSON budget', async () => {
  const resolver = createIdentityProviderResolver({
    baseUrl: 'https://identity.example.com',
    fetchImpl: async () => new Response(JSON.stringify({
      identity: {
        tenant_id: 'tenant_demo',
        account_id: 'account_demo',
        user_id: 'user_demo'
      },
      padding: 'x'.repeat(70 * 1024)
    }), { status: 200 })
  });

  await assert.rejects(
    () => resolver({ authorization: 'Bearer token', clientId: 'client' }),
    { code: 'identity_unavailable' }
  );
});

test('identity provider URL validation rejects credentials and non-HTTP schemes', () => {
  assert.equal(isIdentityProviderBaseUrl('https://identity.example.com'), true);
  assert.equal(isIdentityProviderBaseUrl('http://127.0.0.1:8080'), true);
  for (const value of [
    'ftp://identity.example.com',
    'http://identity.example.com',
    'https://user:pass@identity.example.com',
    'https://identity.example.com?token=secret',
    'https://identity.example.com#fragment',
    'not a url'
  ]) {
    assert.equal(isIdentityProviderBaseUrl(value), false, value);
  }
});

test('identity resolver rejects header injection before network access', async () => {
  let calls = 0;
  const resolver = createIdentityProviderResolver({
    baseUrl: 'https://identity.example.com',
    fetchImpl: async () => { calls += 1; return jsonResponse({}); }
  });
  await assert.rejects(resolver({ authorization: 'Bearer token\r\nX-Evil: true', clientId: 'client' }), {
    code: 'identity_rejected'
  });
  assert.equal(calls, 0);
});

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}
