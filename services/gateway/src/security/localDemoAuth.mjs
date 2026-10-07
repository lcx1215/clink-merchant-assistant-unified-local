import { normalizeIdentityScope } from './identityScope.mjs';

export function createLocalDemoGatewayAuth(config = {}) {
  const identity = normalizeIdentityScope({
    tenant_id: config.localDemo?.tenantId || 'local-tenant',
    account_id: config.localDemo?.accountId || 'local-account',
    user_id: config.localDemo?.userId || 'local-user',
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
