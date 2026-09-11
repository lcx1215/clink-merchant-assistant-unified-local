import { canReadSensitiveScopedRecord } from '../security/identityScope.mjs';

const fixtureCustomers = {
  'customer@example.com': {
    customer: {
      id: 'cus_fixture_001',
      email: 'customer@example.com',
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      verified: true
    },
    subscriptions: [
      {
        id: 'sub_fixture_001',
        plan: 'Pro Monthly',
        status: 'active',
        renews_at: '2026-07-29'
      }
    ],
    transactions: [
      {
        id: 'txn_fixture_001',
        amount: 29,
        currency: 'USD',
        status: 'paid',
        created_at: '2026-06-29',
        description: 'Pro Monthly renewal'
      }
    ],
    invoices: [
      {
        id: 'inv_fixture_001',
        status: 'issued',
        url: '/local-fixtures/invoices/inv_fixture_001'
      }
    ],
    payment_method_update_url: '/local-fixtures/billing/update-payment-method',
    refund_eligibility: {
      eligible: 'unknown',
      reason: 'Fixture mode cannot approve refunds.'
    }
  },
  'tenant-b@example.com': {
    customer: {
      id: 'cus_fixture_002',
      email: 'tenant-b@example.com',
      tenant_id: 'tnt_other',
      merchant_id: 'mch_other',
      person_id: 'person_other',
      verified: true
    },
    subscriptions: [
      {
        id: 'sub_fixture_002',
        plan: 'Team Annual',
        status: 'active',
        renews_at: '2027-01-15'
      }
    ],
    transactions: [
      {
        id: 'txn_fixture_002',
        amount: 990,
        currency: 'USD',
        status: 'paid',
        created_at: '2026-06-20',
        description: 'Team Annual renewal'
      }
    ],
    invoices: [
      {
        id: 'inv_fixture_002',
        status: 'issued',
        url: '/local-fixtures/invoices/inv_fixture_002'
      }
    ],
    payment_method_update_url: '/local-fixtures/billing/update-payment-method',
    refund_eligibility: {
      eligible: 'unknown',
      reason: 'Fixture mode cannot approve refunds.'
    }
  },
  'legacy-unscoped@example.com': {
    customer: {
      id: 'cus_fixture_legacy_unscoped',
      email: 'legacy-unscoped@example.com',
      tenant_id: '',
      merchant_id: '',
      person_id: '',
      verified: true
    },
    subscriptions: [],
    transactions: [
      {
        id: 'txn_fixture_legacy_unscoped',
        amount: 49,
        currency: 'USD',
        status: 'paid',
        created_at: '2026-06-18',
        description: 'Legacy unscoped billing fixture'
      }
    ],
    invoices: [
      {
        id: 'inv_fixture_legacy_unscoped',
        status: 'issued',
        url: '/local-fixtures/invoices/inv_fixture_legacy_unscoped'
      }
    ],
    payment_method_update_url: '/local-fixtures/billing/update-payment-method',
    refund_eligibility: {
      eligible: 'unknown',
      reason: 'Fixture mode cannot approve refunds.'
    }
  }
};

export async function loadBillingContext({ user, intent, message, authContext }, config) {
  const email = user?.email || '';
  const fixture = fixtureCustomers[email] || {
    customer: {
      id: null,
      email,
      tenant_id: user?.tenant_id || '',
      verified: false
    },
    subscriptions: [],
    transactions: [],
    invoices: [],
    refund_eligibility: {
      eligible: 'unknown',
      reason: 'No fixture customer found.'
    }
  };
  const isolation = authorizeBillingTenant({
    fixture,
    authContext
  });
  if (!isolation.ok) {
    throw tenantScopeError(isolation.reason);
  }

  return {
    source: config.billing.source,
    ...fixture
  };
}

function tenantScopeError(reason) {
  const error = new Error(reason);
  error.code = reason;
  error.statusCode = 403;
  return error;
}

function authorizeBillingTenant({ fixture, authContext = {} }) {
  const customerId = fixture?.customer?.id || '';
  if (!customerId) return { ok: true };

  if (!authContext.scoped || !authContext.tenant_id) {
    return {
      ok: false,
      reason: 'tenant_scope_required'
    };
  }

  const recordScope = {
    tenant_id: fixture.customer.tenant_id || '',
    merchant_id: fixture.customer.merchant_id || '',
    person_id: fixture.customer.person_id || '',
    scoped: Boolean(fixture.customer.tenant_id),
    source: 'billing_customer_fixture'
  };

  if (!canReadSensitiveScopedRecord(recordScope, authContext)) {
    return {
      ok: false,
      reason: 'tenant_scope_mismatch'
    };
  }

  return { ok: true };
}
