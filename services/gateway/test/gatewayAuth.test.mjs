import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authErrorResponse,
  verifyCustomerSupportAgentGatewayAuth,
  verifyCustomerSupportAgentGatewayAuthAsync
} from '../src/security/gatewayAuth.mjs';

test('customer-support-agent resolves real identity from forwarded login headers', async () => {
  const resolverCalls = [];
  const input = {
    featureAccessResolver: async (credentials) => {
      resolverCalls.push(credentials);
      return true;
    },
    identityResolver: async (credentials) => {
      resolverCalls.push(credentials);
      return resolvedIdentity();
    },
    headers: {
      authorization: 'Bearer dashboard-access-token',
      clientid: 'dashboard-client-id',
      'x-agent-gateway-tenant-id': 'browser-spoof'
    }
  };

  const result = await verifyCustomerSupportAgentGatewayAuth(input);
  const asyncResult = await verifyCustomerSupportAgentGatewayAuthAsync(input);

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'company_gateway_identity_resolved');
  assert.equal(result.tokenTransport, 'authorization-clientid');
  assert.equal(result.tokenRole, 'company-gateway');
  assert.equal('isBrowserToken' in result, false);
  assert.deepEqual(result.authContext, resolvedIdentity());
  assert.doesNotMatch(
    JSON.stringify(result),
    /dashboard-access-token|dashboard-client-id/
  );
  assert.deepEqual(asyncResult, result);
  assert.deepEqual(resolverCalls, [
    {
      authorization: 'Bearer dashboard-access-token',
      clientId: 'dashboard-client-id'
    },
    {
      authorization: 'Bearer dashboard-access-token',
      clientId: 'dashboard-client-id'
    },
    {
      authorization: 'Bearer dashboard-access-token',
      clientId: 'dashboard-client-id'
    },
    {
      authorization: 'Bearer dashboard-access-token',
      clientId: 'dashboard-client-id'
    }
  ]);
});

test('customer-support-agent rejects requests missing either forwarded login header', async () => {
  let resolverCalls = 0;
  for (const headers of [
    {},
    { authorization: 'Bearer dashboard-access-token' },
    { clientid: 'dashboard-client-id' }
  ]) {
    assert.deepEqual(
      await verifyCustomerSupportAgentGatewayAuth({
        headers,
        identityResolver: async () => {
          resolverCalls += 1;
          return resolvedIdentity();
        }
      }),
      {
        ok: false,
        statusCode: 401,
        reason: 'company_gateway_login_headers_missing',
        message: 'Authorization and ClientID are required.'
      }
    );
  }
  assert.equal(resolverCalls, 0);
});

test('customer-support-agent accepts standard Node header array values', async () => {
  const result = await verifyCustomerSupportAgentGatewayAuth({
    featureAccessResolver: async () => true,
    identityResolver: async () => resolvedIdentity(),
    headers: {
      authorization: ['Bearer dashboard-access-token'],
      clientid: ['dashboard-client-id']
    }
  });

  assert.equal(result.ok, true);
  assert.equal(result.authContext.scoped, true);
  assert.equal(result.authContext.source, 'company_identity_services');
});

test('customer-support-agent requires an injected identity resolver', async () => {
  const result = await verifyCustomerSupportAgentGatewayAuth({
    headers: {
      authorization: 'Bearer dashboard-access-token',
      clientid: 'dashboard-client-id'
    }
  });

  assert.deepEqual(result, {
    ok: false,
    statusCode: 503,
    reason: 'identity_unavailable',
    message: 'Company identity is temporarily unavailable.'
  });
  assert.doesNotMatch(JSON.stringify(result), /dashboard-access-token|dashboard-client-id/);
});

test('customer-support-agent requires an injected feature access resolver', async () => {
  const result = await verifyCustomerSupportAgentGatewayAuth({
    identityResolver: async () => resolvedIdentity(),
    headers: {
      authorization: 'Bearer dashboard-access-token',
      clientid: 'dashboard-client-id'
    }
  });

  assert.deepEqual(result, {
    ok: false,
    statusCode: 503,
    reason: 'customer_support_access_unavailable',
    message: 'Customer support access is temporarily unavailable.'
  });
});

test('customer-support-agent denies login users outside feature access', async () => {
  const result = await verifyCustomerSupportAgentGatewayAuth({
    featureAccessResolver: async () => false,
    identityResolver: async () => resolvedIdentity(),
    headers: {
      authorization: 'Bearer dashboard-access-token',
      clientid: 'dashboard-client-id'
    }
  });

  assert.deepEqual(result, {
    ok: false,
    statusCode: 403,
    reason: 'customer_support_agent_not_enabled',
    message: 'Customer support agent is not enabled for this login user.'
  });
});

test('customer-support-agent maps feature access failures without leaking upstream details', async () => {
  for (const fixture of [
    {
      code: 'identity_rejected',
      expected: {
        ok: false,
        statusCode: 401,
        reason: 'identity_rejected',
        message: 'Company identity was rejected.'
      }
    },
    {
      code: 'customer_support_access_unavailable',
      expected: {
        ok: false,
        statusCode: 503,
        reason: 'customer_support_access_unavailable',
        message: 'Customer support access is temporarily unavailable.'
      }
    }
  ]) {
    const result = await verifyCustomerSupportAgentGatewayAuth({
      featureAccessResolver: async () => {
        const error = new Error('sensitive access detail');
        error.code = fixture.code;
        throw error;
      },
      identityResolver: async () => resolvedIdentity(),
      headers: {
        authorization: 'Bearer dashboard-access-token',
        clientid: 'dashboard-client-id'
      }
    });

    assert.deepEqual(result, fixture.expected);
    assert.doesNotMatch(JSON.stringify(result), /sensitive access detail|dashboard-access-token/);
  }
});

test('customer-support-agent maps resolver errors to stable public auth results', async () => {
  for (const fixture of [
    {
      code: 'identity_rejected',
      expected: {
        ok: false,
        statusCode: 401,
        reason: 'identity_rejected',
        message: 'Company identity was rejected.'
      }
    },
    {
      code: 'company_identity_service_unavailable',
      expected: {
        ok: false,
        statusCode: 503,
        reason: 'identity_unavailable',
        message: 'Company identity is temporarily unavailable.'
      }
    }
  ]) {
    const result = await verifyCustomerSupportAgentGatewayAuth({
      identityResolver: async () => {
        const error = new Error('sensitive upstream detail');
        error.code = fixture.code;
        error.statusCode = 418;
        error.publicMessage = 'sensitive public detail';
        throw error;
      },
      featureAccessResolver: async () => true,
      headers: {
        authorization: 'Bearer dashboard-access-token',
        clientid: 'dashboard-client-id'
      }
    });

    assert.deepEqual(result, fixture.expected);
    assert.doesNotMatch(
      JSON.stringify(result),
      /sensitive upstream detail|sensitive public detail|dashboard-access-token/
    );
  }
});

test('customer-support-agent rejects incomplete or unscoped resolver identities', async () => {
  for (const authContext of [
    {},
    { tenant_id: 'tnt_clinkpay', merchant_id: 'mch_live', person_id: 'person_10001' },
    { scoped: true, merchant_id: 'mch_live', person_id: 'person_10001' },
    { scoped: true, tenant_id: 'tnt_clinkpay', person_id: 'person_10001' },
    { scoped: true, tenant_id: 'tnt_clinkpay', merchant_id: 'mch_live' },
    {
      scoped: 'true',
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_live',
      person_id: 'person_10001'
    },
    {
      scoped: true,
      tenant_id: { value: 'tnt_clinkpay' },
      merchant_id: 'mch_live',
      person_id: 'person_10001'
    },
    {
      scoped: true,
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_live',
      person_id: 10001
    },
    {
      scoped: true,
      tenant_id: 't'.repeat(121),
      merchant_id: 'mch_live',
      person_id: 'person_10001'
    }
  ]) {
    const result = await verifyCustomerSupportAgentGatewayAuth({
      identityResolver: async () => authContext,
      featureAccessResolver: async () => assert.fail('invalid identity reached access check'),
      headers: {
        authorization: 'Bearer dashboard-access-token',
        clientid: 'dashboard-client-id'
      }
    });

    assert.deepEqual(result, {
      ok: false,
      statusCode: 401,
      reason: 'identity_rejected',
      message: 'Company identity was rejected.'
    });
  }
});

test('auth error response remains available for injected gateway verifier failures', () => {
  assert.deepEqual(authErrorResponse({
    reason: 'company_gateway_rejected',
    message: 'The company gateway rejected the request.'
  }), {
    ok: false,
    error: {
      code: 'company_gateway_rejected',
      message: 'The company gateway rejected the request.'
    }
  });
});

function resolvedIdentity() {
  return {
    schema_version: 'assistant.identity_scope.v1',
    tenant_id: 'tnt_clinkpay',
    merchant_id: 'mch_live',
    person_id: 'person_10001',
    scoped: true,
    source: 'company_identity_services',
    roles: ['merchant_admin'],
    scopes: ['assistant:query']
  };
}
