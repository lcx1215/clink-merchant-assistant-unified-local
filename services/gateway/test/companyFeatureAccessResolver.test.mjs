import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCompanyFeatureAccessResolver,
  featureAccessFromResponse
} from '../src/security/companyFeatureAccessResolver.mjs';

test('customer support access preserves the company base URL path and forwards login headers', async () => {
  const calls = [];
  const resolver = createCompanyFeatureAccessResolver({
    baseUrl: 'https://dashboard.clinkbill.dev/prod-api',
    fetchImpl: async (url, options) => {
      calls.push({
        url: String(url),
        headers: options.headers
      });
      return jsonResponse({
        code: 200,
        data: {
          enabled: true
        }
      });
    }
  });

  assert.equal(await resolver({
    authorization: 'Bearer dashboard-access-token',
    clientId: 'dashboard-client-id'
  }), true);
  assert.deepEqual(calls, [
    {
      url: 'https://dashboard.clinkbill.dev/prod-api/platform/customer-support-agent/enabled',
      headers: {
        accept: 'application/json',
        authorization: 'Bearer dashboard-access-token',
        ClientID: 'dashboard-client-id'
      }
    }
  ]);
});

test('customer support access accepts boolean envelopes and denies a false decision', async () => {
  const resolver = createCompanyFeatureAccessResolver({
    baseUrl: 'http://platform.internal/prod-api',
    fetchImpl: async () => jsonResponse({
      code: 200,
      data: false
    })
  });

  assert.equal(await resolver({
    authorization: 'Bearer token',
    clientId: 'dashboard'
  }), false);
  assert.equal(featureAccessFromResponse(true), true);
});

test('customer support access fails closed on invalid responses', async () => {
  for (const response of [
    jsonResponse({
      code: 200,
      data: {
        enabled: 'true'
      }
    }),
    new Response('not-json', { status: 200 }),
    new Response('failure', { status: 500 })
  ]) {
    const resolver = createCompanyFeatureAccessResolver({
      baseUrl: 'http://platform.internal/prod-api',
      fetchImpl: async () => response
    });
    await assert.rejects(
      resolver({
        authorization: 'Bearer token',
        clientId: 'dashboard'
      }),
      error => (
        error.code === 'customer_support_access_unavailable'
        && error.statusCode === 503
      )
    );
  }
});

test('customer support access rejects invalid sessions and propagates caller cancellation', async () => {
  const rejected = createCompanyFeatureAccessResolver({
    baseUrl: 'http://platform.internal/prod-api',
    fetchImpl: async () => new Response('', { status: 401 })
  });
  await assert.rejects(
    rejected({
      authorization: 'Bearer token',
      clientId: 'dashboard'
    }),
    error => error.code === 'identity_rejected' && error.statusCode === 401
  );

  const controller = new AbortController();
  const cancelled = createCompanyFeatureAccessResolver({
    baseUrl: 'http://platform.internal/prod-api',
    fetchImpl: async (_url, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      }, { once: true });
    })
  });
  const pending = cancelled({
    authorization: 'Bearer token',
    clientId: 'dashboard',
    signal: controller.signal
  });
  controller.abort(Object.assign(new Error('client disconnected'), {
    code: 'client_disconnected'
  }));
  await assert.rejects(
    pending,
    error => error?.code === 'client_disconnected'
  );
});

function jsonResponse(value) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: {
      'content-type': 'application/json'
    }
  });
}
