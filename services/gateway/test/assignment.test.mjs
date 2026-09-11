import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAssistantAssignment,
  buildAssistantSession,
  buildProviderRoutingHint
} from '../src/agent/assignment.mjs';

test('uses caller session when present and classifies docs QA without queue ownership', () => {
  const query = {
    request_id: 'req_assignment_docs',
    caller: 'unit-test',
    conversation: {
      id: 'conv_123',
      session_id: 'sess_docs_123'
    },
    page_context: {
      title: 'Clink docs',
      product_area: 'Developers',
      visible_section: 'api-reference'
    }
  };
  const answer = {
    intent: 'docs_qa',
    needs_handoff: false
  };
  const evidence = [
    {
      source: 'official_clink_docs',
      url: 'https://docs.clinkbill.com/api-reference/SDK'
    }
  ];
  const session = buildAssistantSession({ query });
  const assignment = buildAssistantAssignment({
    query,
    answer,
    evidence,
    session
  });

  assert.equal(session.id, 'sess_docs_123');
  assert.equal(session.source, 'caller_session');
  assert.equal(session.conversation_id, 'conv_123');
  assert.equal(assignment.status, 'assigned');
  assert.equal(assignment.route, 'documentation');
  assert.equal(assignment.task_type, 'documentation_qa');
  assert.equal('owner' in assignment, false);
  assert.equal('suggested_agent' in assignment, false);
  assert.equal('handoff_recommended' in assignment, false);
  assert.equal(assignment.required_evidence.includes('official Clink docs citations'), true);
});

test('generates deterministic request session when caller provides no session', () => {
  const query = {
    request_id: 'req_stable_session',
    idempotency_key: 'idem_stable_session',
    page_context: {
      title: 'Payment detail',
      entity_type: 'payment',
      entity_id: 'pay_123'
    }
  };

  const first = buildAssistantSession({ query });
  const second = buildAssistantSession({ query });

  assert.equal(first.id, second.id);
  assert.match(first.id, /^asst_[a-f0-9]+$/);
  assert.equal(first.page_anchor.entity_id_present, true);
  assert.equal(first.status, 'active');
});

test('binds scoped sessions to tenant merchant person instead of trusting caller session ids', () => {
  const baseQuery = {
    request_id: 'req_identity_bound_session',
    caller: 'merchant-console',
    auth_context: {
      schema_version: 'assistant.identity_scope.v1',
      tenant_id: 'tnt_clinkpay',
      merchant_id: 'mch_demo',
      person_id: 'person_ops',
      scoped: true,
      source: 'token_scope_binding'
    },
    conversation: {
      id: 'conv_shared',
      session_id: 'browser_supplied_session'
    },
    page_context: {
      title: 'Merchant dashboard',
      product_area: 'Developers',
      entity_type: 'merchant',
      entity_id: 'mch_demo'
    }
  };

  const first = buildAssistantSession({ query: baseQuery });
  const otherPerson = buildAssistantSession({
    query: {
      ...baseQuery,
      auth_context: {
        ...baseQuery.auth_context,
        person_id: 'person_finance'
      }
    }
  });
  const otherMerchant = buildAssistantSession({
    query: {
      ...baseQuery,
      auth_context: {
        ...baseQuery.auth_context,
        merchant_id: 'mch_other'
      }
    }
  });

  assert.match(first.id, /^asst_[a-f0-9]+$/);
  assert.notEqual(first.id, 'browser_supplied_session');
  assert.notEqual(first.id, otherPerson.id);
  assert.notEqual(first.id, otherMerchant.id);
  assert.equal(first.source, 'identity_scope');
  assert.equal(first.external_session_id, 'browser_supplied_session');
  assert.equal(first.conversation_id, 'conv_shared');
  assert.equal(first.tenant_id, 'tnt_clinkpay');
  assert.equal(first.merchant_id, 'mch_demo');
  assert.equal(first.person_id, 'person_ops');
  assert.equal(first.identity_scope.schema_version, 'assistant.identity_scope.v1');
  assert.equal(first.identity_scope.source, 'token_scope_binding');
});

test('support-needed answers keep an active session and classification without handoff state', () => {
  const query = {
    request_id: 'req_handoff_assignment',
    message: 'Available 余额超过周期还是 0，帮我核查资金',
    page_context: {
      title: 'Balances',
      product_area: 'Balances'
    }
  };
  const answer = {
    intent: 'balance_available',
    needs_handoff: true
  };
  const session = buildAssistantSession({ query });
  const assignment = buildAssistantAssignment({
    query,
    answer,
    evidence: [],
    session
  });

  assert.equal(session.status, 'active');
  assert.equal('handoff_session_id' in session, false);
  assert.equal(assignment.status, 'assigned');
  assert.equal(assignment.route, 'billing_resolution');
  assert.equal('owner' in assignment, false);
  assert.equal('handoff_recommended' in assignment, false);
  assert.equal('handoff_reason' in assignment, false);
});

test('security boundary questions classify as risk guidance without human queue', () => {
  const query = {
    request_id: 'req_security_assignment',
    message: '我把 tenant_id 改成别人的，是不是就能看到？',
    page_context: {
      title: 'Payments',
      product_area: 'Payments'
    }
  };
  const answer = {
    intent: 'security',
    needs_handoff: true
  };
  const session = buildAssistantSession({ query });
  const assignment = buildAssistantAssignment({
    query,
    answer,
    evidence: [],
    session
  });

  assert.equal(assignment.route, 'risk_guidance');
  assert.equal(assignment.task_type, 'identity_or_access_boundary_guidance');
  assert.equal('owner' in assignment, false);
  assert.equal(assignment.blocked_actions.some((item) => /fraud|chargeback|ownership/i.test(item)), true);
});

test('provider routing hint carries knowledge-source summary but not execution authority', () => {
  const hint = buildProviderRoutingHint({
    grounding: {
      detection: {
        intent: 'webhook_signature'
      },
      handoff: false,
      knowledge: [
        {
          source: 'official_clink_docs',
          url: 'https://docs.clinkbill.com/api-reference/clink_cli'
        },
        {
          source: 'clink_integ_skills',
          url: 'https://github.com/clinkbillcom/clink-integ-skills'
        },
        {
          source: 'clink_payment_skills',
          url: 'https://github.com/clinkbillcom/clink-payment-skills'
        }
      ]
    }
  });

  assert.equal(hint.schema_version, 'assistant.assignment_hint.v1');
  assert.equal(hint.route, 'integration_validation');
  assert.equal('suggested_agent' in hint, false);
  assert.equal('owner_queue' in hint, false);
  assert.equal('handoff_recommended' in hint, false);
  assert.equal(hint.knowledge_sources.retrieved_counts.official_clink_docs, 1);
  assert.equal(hint.knowledge_sources.retrieved_counts.clink_integ_skills, 1);
  assert.equal(hint.knowledge_sources.retrieved_counts.clink_payment_skills, 1);
  assert.equal(hint.knowledge_sources.active_package_sources.includes('knowledge/clink-payment-skills.json'), true);
  assert.match(hint.response_boundary, /No queue, ticket, or human session is created/);
  assert.match(hint.safety_boundary, /Do not request, reveal/);
});
