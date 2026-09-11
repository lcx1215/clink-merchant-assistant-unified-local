import { normalizeIdentityScope } from './identityScope.mjs';

export function createLocalDemoGatewayAuth(config = {}) {
  const identity = normalizeIdentityScope({
    tenant_id: config.localDemo?.tenantId || 'local-tenant',
    merchant_id: config.localDemo?.merchantId || 'local-merchant',
    person_id: config.localDemo?.personId || 'local-person',
    scoped: true,
    source: 'local_demo',
    roles: ['local-demo'],
    scopes: ['customer-support-agent']
  });

  return async function verifyLocalDemoGatewayAuth() {
    return {
      ok: true,
      reason: 'local_demo_identity_resolved',
      tokenTransport: 'local-demo',
      tokenRole: 'local-demo',
      authContext: identity
    };
  };
}

export function createLocalDemoIdentityResolver(config = {}) {
  const verify = createLocalDemoGatewayAuth(config);
  return async () => (await verify()).authContext;
}

export function createLocalDemoFeatureAccessResolver() {
  return async () => true;
}
