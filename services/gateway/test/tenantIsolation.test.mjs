import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createOrchestrator } from '../src/agent/orchestrator.mjs';
import { loadConfig } from '../src/config.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const config = loadConfig({
  WORKSPACE_ROOT: workspaceRoot,
  AGENT_PACKAGE_ROOT: packageRoot,
  AGENT_ENGINE: 'local'
});
const tenantAOpsScope = {
  tenant_id: 'tnt_clinkpay',
  merchant_id: 'mch_demo',
  person_id: 'person_ops',
  scoped: true,
  source: 'trusted_identity_fixture'
};
const tenantAFinanceScope = {
  tenant_id: 'tnt_clinkpay',
  merchant_id: 'mch_demo',
  person_id: 'person_finance',
  scoped: true,
  source: 'trusted_identity_fixture'
};
const unscopedScope = {
  scoped: false,
  source: 'test-unscoped'
};

test('trusted identity fixture can read matching tenant billing context', async () => {
  const orchestrator = createOrchestrator(config);
  const answer = await orchestrator.askAssistant({
    auth_context: tenantAOpsScope,
    user: { email: 'customer@example.com' },
    message: 'Can I get an invoice for my latest payment?',
    page_context: {
      title: 'Customer billing detail',
      product_area: 'billing',
      visible_text: 'Latest invoice issued'
    }
  });

  assert.equal(answer.intent, 'general_support');
  assert.equal(answer.has_reliable_answer, true);
  assert.equal(answer.tool_results.find(result => result.tool === 'billing.supportContext').status, 'ok');
});

test('trusted identity fixture cannot read another tenant billing context', async () => {
  const orchestrator = createOrchestrator(config);

  await assert.rejects(
    () => orchestrator.askAssistant({
      auth_context: tenantAOpsScope,
      user: { email: 'tenant-b@example.com' },
      message: 'Can I get an invoice for my latest payment?',
      page_context: {
        title: 'Customer billing detail',
        product_area: 'billing',
        visible_text: 'Latest invoice issued'
      }
    }),
    error => error.code === 'tenant_scope_mismatch' && error.statusCode === 403
  );
});

test('same-tenant trusted identity fixture cannot read another person billing context', async () => {
  const orchestrator = createOrchestrator(config);

  await assert.rejects(
    () => orchestrator.askAssistant({
      auth_context: tenantAFinanceScope,
      user: { email: 'customer@example.com' },
      message: 'Can I get an invoice for my latest payment?',
      page_context: {
        title: 'Customer billing detail',
        product_area: 'billing',
        visible_text: 'Latest invoice issued'
      }
    }),
    error => error.code === 'tenant_scope_mismatch' && error.statusCode === 403
  );
});

test('unscoped identity cannot read tenant-scoped billing context', async () => {
  const orchestrator = createOrchestrator(config);

  await assert.rejects(
    () => orchestrator.askAssistant({
      auth_context: unscopedScope,
      user: { email: 'customer@example.com' },
      message: 'Can I get an invoice for my latest payment?',
      page_context: {
        title: 'Customer billing detail',
        product_area: 'billing',
        visible_text: 'Latest invoice issued'
      }
    }),
    error => error.code === 'tenant_scope_required' && error.statusCode === 403
  );
});

test('trusted identity fixture cannot read legacy unscoped billing records', async () => {
  const orchestrator = createOrchestrator(config);

  await assert.rejects(
    () => orchestrator.askAssistant({
      auth_context: tenantAOpsScope,
      user: { email: 'legacy-unscoped@example.com' },
      message: 'Can I get an invoice for my latest payment?',
      page_context: {
        title: 'Customer billing detail',
        product_area: 'billing',
        visible_text: 'Latest invoice issued'
      }
    }),
    error => error.code === 'tenant_scope_mismatch' && error.statusCode === 403
  );
});
