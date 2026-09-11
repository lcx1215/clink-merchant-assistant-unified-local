import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCompanyIdentityResolver,
  identityFromResponses,
  isCompanyIdentityBaseUrl
} from '../src/security/companyIdentityResolver.mjs';

test('frozen HTTP adapter preserves the identity base URL path prefix', async () => {
  const calls = [];
  const resolver = createCompanyIdentityResolver({
    baseUrl: 'https://dashboard.clinkbill.dev/prod-api',
    fetchImpl: async (url, options) => {
      calls.push({
        url: String(url),
        headers: options.headers
      });
      if (calls.length === 1) {
        return jsonResponse({
          code: 200,
          data: {
            permissions: ['assistant:query', 'merchant:read'],
            roles: ['merchant_admin'],
            user: {
              tenantId: 'tnt_clinkpay',
              userId: 10001,
              roles: [{ roleKey: 'merchant_developer' }]
            }
          }
        });
      }
      return jsonResponse({
        code: 200,
        data: {
          tenant: {
            tenantId: 'tnt_clinkpay'
          },
          dynamicMerchant: {
            merchantId: 'mch_live'
          }
        }
      });
    }
  });

  const identity = await resolver({
    authorization: 'Bearer dashboard-access-token',
    clientId: 'dashboard-client-id'
  });

  assert.deepEqual(identity, {
    schema_version: 'assistant.identity_scope.v1',
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_live',
    person_id: '10001',
    scoped: true,
    source: 'company_identity_services',
    roles: ['merchant_admin', 'merchant_developer'],
    scopes: ['assistant:query', 'merchant:read']
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(
    calls.map(call => call.url),
    [
      'https://dashboard.clinkbill.dev/prod-api/platform/user/getInfo',
      'https://dashboard.clinkbill.dev/prod-api/platform/merchant-auth/dynamic/current'
    ]
  );
  for (const call of calls) {
    assert.equal(call.headers.authorization, 'Bearer dashboard-access-token');
    assert.equal(call.headers.ClientID, 'dashboard-client-id');
  }
  assert.doesNotMatch(JSON.stringify(identity), /dashboard-access-token|dashboard-client-id/);
});

test('rejects a mismatch between login tenant and selected merchant tenant', () => {
  assert.throws(
    () => identityFromResponses({
      userInfo: {
        user: {
          tenantId: 'tnt_login',
          userId: 'person_1'
        }
      },
      currentMerchant: {
        tenant: {
          tenantId: 'tnt_selected'
        },
        dynamicMerchant: {
          merchantId: 'mch_1'
        }
      }
    }),
    error => (
      error.code === 'identity_rejected'
      && error.statusCode === 401
    )
  );
});

test('rejects incomplete company identity responses', () => {
  for (const fixture of [
    {
      userInfo: {
        user: {
          tenantId: 'tnt_clinkpay',
          userId: 'person_1'
        }
      },
      currentMerchant: {
        tenant: {
          tenantId: 'tnt_clinkpay'
        }
      }
    },
    {
      userInfo: {
        user: {
          userId: 'person_1'
        }
      },
      currentMerchant: {
        tenant: {
          tenantId: 'tnt_clinkpay'
        },
        dynamicMerchant: {
          merchantId: 'mch_1'
        }
      }
    }
  ]) {
    assert.throws(
      () => identityFromResponses(fixture),
      error => (
        error.code === 'identity_rejected'
        && error.statusCode === 401
      )
    );
  }
});

test('maps rejected sessions and service failures without leaking upstream responses', async () => {
  for (const fixture of [
    {
      response: new Response('', { status: 401 }),
      code: 'identity_rejected',
      statusCode: 401
    },
    {
      response: new Response('failure', { status: 500 }),
      code: 'identity_unavailable',
      statusCode: 503
    },
    {
      response: new Response('not-json', { status: 200 }),
      code: 'identity_unavailable',
      statusCode: 503
    }
  ]) {
    const resolver = createCompanyIdentityResolver({
      baseUrl: 'http://identity.internal',
      fetchImpl: async () => fixture.response
    });
    await assert.rejects(
      resolver({
        authorization: 'Bearer token',
        clientId: 'dashboard'
      }),
      error => error.code === fixture.code && error.statusCode === fixture.statusCode
    );
  }
});

test('times out identity calls and requires an explicit base URL', async () => {
  const missing = createCompanyIdentityResolver();
  await assert.rejects(
    missing({
      authorization: 'Bearer token',
      clientId: 'dashboard'
    }),
    error => (
      error.code === 'identity_unavailable'
      && error.statusCode === 503
    )
  );

  const missingFetch = createCompanyIdentityResolver({
    baseUrl: 'http://identity.internal',
    fetchImpl: null
  });
  await assert.rejects(
    missingFetch({
      authorization: 'Bearer token',
      clientId: 'dashboard'
    }),
    error => (
      error.code === 'identity_unavailable'
      && error.statusCode === 503
    )
  );

  const invalidCredential = createCompanyIdentityResolver({
    baseUrl: 'http://identity.internal',
    fetchImpl: async () => assert.fail('invalid credentials reached identity service')
  });
  await assert.rejects(
    invalidCredential({
      authorization: 'Bearer token\r\nspoofed',
      clientId: 'dashboard'
    }),
    error => (
      error.code === 'identity_rejected'
      && error.statusCode === 401
    )
  );

  const timeoutResolver = createCompanyIdentityResolver({
    baseUrl: 'http://identity.internal',
    timeoutMs: 10,
    fetchImpl: async (_url, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    })
  });
  await assert.rejects(
    timeoutResolver({
      authorization: 'Bearer token',
      clientId: 'dashboard'
    }),
    error => (
      error.code === 'identity_unavailable'
      && error.statusCode === 503
    )
  );
});

test('identity adapter propagates a caller abort to both identity requests', async () => {
  const controller = new AbortController();
  const signals = [];
  const resolver = createCompanyIdentityResolver({
    baseUrl: 'http://identity.internal',
    fetchImpl: async (_url, options = {}) => new Promise((resolve, reject) => {
      signals.push(options.signal);
      options.signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    })
  });
  const pending = resolver({
    authorization: 'Bearer token',
    clientId: 'dashboard',
    signal: controller.signal
  });
  await new Promise(resolve => setImmediate(resolve));
  controller.abort(Object.assign(new Error('client disconnected'), {
    code: 'client_disconnected'
  }));

  await assert.rejects(
    () => pending,
    error => error?.code === 'client_disconnected'
  );
  assert.equal(signals.length, 2);
  assert.equal(signals.every(signal => signal.aborted), true);
});

test('identity base URL validation rejects credentials, query strings, fragments, and non-http protocols', () => {
  assert.equal(isCompanyIdentityBaseUrl('http://identity.internal/path'), true);
  assert.equal(isCompanyIdentityBaseUrl('https://identity.internal:8443'), true);
  for (const value of [
    '',
    'not-a-url',
    'ftp://identity.internal',
    'https://user:password@identity.internal',
    'https://identity.internal?token=secret',
    'https://identity.internal#fragment'
  ]) {
    assert.equal(isCompanyIdentityBaseUrl(value), false, value);
  }
});

test('identity adapter maps transport errors and company response envelopes', async () => {
  const networkFailure = createCompanyIdentityResolver({
    baseUrl: 'http://identity.internal',
    fetchImpl: async () => {
      throw new Error('connection reset with upstream detail');
    }
  });
  await assert.rejects(
    networkFailure({
      authorization: 'Bearer token',
      clientId: 'dashboard'
    }),
    error => (
      error.code === 'identity_unavailable'
      && error.statusCode === 503
      && !error.publicMessage.includes('upstream detail')
    )
  );

  for (const [payload, expectedCode, expectedStatus] of [
    [[], 'identity_unavailable', 503],
    [{ code: 403, message: 'expired upstream session' }, 'identity_rejected', 401],
    [{ code: 500, message: 'private upstream failure' }, 'identity_unavailable', 503]
  ]) {
    const resolver = createCompanyIdentityResolver({
      baseUrl: 'http://identity.internal',
      fetchImpl: async () => jsonResponse(payload)
    });
    await assert.rejects(
      resolver({
        authorization: 'Bearer token',
        clientId: 'dashboard'
      }),
      error => (
        error.code === expectedCode
        && error.statusCode === expectedStatus
        && !error.publicMessage.includes('upstream')
      )
    );
  }
});

test('identity response normalization supports bare aliases and filters unsafe role values', () => {
  const identity = identityFromResponses({
    userInfo: {
      tenant_id: 'tenant-1',
      person_id: 'person-1',
      roles: 'admin,admin,bad,role',
      permissions: 'assistant:query,merchant:read'
    },
    currentMerchant: {
      tenant_id: 'tenant-1',
      merchant_id: 'merchant-1'
    }
  });

  assert.equal(identity.tenant_id, 'tenant-1');
  assert.equal(identity.merchant_id, 'merchant-1');
  assert.equal(identity.person_id, 'person-1');
  assert.deepEqual(identity.roles, ['admin', 'bad', 'role']);
  assert.deepEqual(identity.scopes, ['assistant:query', 'merchant:read']);
});

function jsonResponse(value) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: {
      'content-type': 'application/json'
    }
  });
}
