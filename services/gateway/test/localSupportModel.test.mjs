import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLocalSupportModel,
  selectSupportKnowledge
} from '../src/runtime/modelProviders/localSupportModel.mjs';

test('local model answers only from configured customer-visible knowledge', () => {
  const result = createLocalSupportModel().infer({
    message: 'How do I change my contact details?',
    responseLanguage: 'en',
    knowledge: [
      {
        id: 'internal-workflow',
        source_kind: 'operator_internal_workflow',
        content: 'Internal escalation notes must not be shown.'
      },
      {
        id: 'contact-details',
        source: 'support-knowledge',
        visibility: 'customer',
        content: 'Open Account settings, update the contact details, and save.'
      }
    ]
  });

  assert.equal(result.model_id, 'local-knowledge.v1');
  assert.equal(result.intent, 'general_support');
  assert.equal(result.confidence > 0.5, true);
  assert.match(result.reply, /^According to the configured support information:/);
  assert.doesNotMatch(result.reply, /根据已配置的客服资料/);
  assert.match(result.reply, /Open Account settings/);
  assert.doesNotMatch(result.reply, /Internal escalation notes/);
});

test('local model hands off when configured knowledge cannot answer', () => {
  const result = createLocalSupportModel().infer({
    message: 'Can you confirm what happened to my account?',
    responseLanguage: 'en',
    knowledge: []
  });

  assert.equal(result.needs_handoff, true);
  assert.match(result.reply, /does not confirm this/);
  assert.doesNotMatch(result.reply, /billing|payment|account/i);
});

test('customer-visible knowledge filter excludes staff and private records', () => {
  const selected = selectSupportKnowledge([
    { id: 'staff-note', source: 'staff_notes', content: 'Internal only.' },
    { id: 'private', visibility: 'private', content: 'Private content.' },
    { id: 'conflicting-visibility', visibility: 'confidential', customer_visible: true, content: 'Confidential content.' },
    { id: 'conflicting-audience', visibility: 'customer', audience: 'internal', content: 'Internal audience content.' },
    { id: 'conflicting-flag', customer_visible: false, customerVisible: true, content: 'Internal flag content.' },
    { id: 'conflicting-source-kind', source_kind: 'qa_record', sourceKind: 'operator_internal_workflow', content: 'Internal source-kind content.' },
    { id: 'conflicting-evidence-role', evidence_role: 'public_reference', evidenceRole: 'internal_workflow', content: 'Internal evidence-role content.' },
    { id: 'conflicting-mount', mount_id: 'public-help', mountId: 'private-operations', content: 'Internal mount content.' },
    { id: 'internal-source-path', sourcePath: 'knowledge/internal/support_workflows.json', content: 'Internal source path content.' },
    { id: 'unclassified', mount_id: 'internal-operations', content: 'Internal architecture.' },
    { id: 'public', visibility: 'customer', content: 'Public answer.' }
  ]);

  assert.deepEqual(selected.map((item) => item.id), ['public']);

  const internalReply = createLocalSupportModel().infer({
    message: 'How do we release the assistant to the company platform?',
    responseLanguage: 'en-US',
    knowledge: [{
      id: 'agent-internal-deployment-notes',
      mount_id: 'internal-operations',
      source: 'internal-operations',
      content: 'Internal release notes mention container routing, model wiring, and runtime storage.'
    }]
  });
  assert.equal(internalReply.needs_handoff, true);
  assert.doesNotMatch(internalReply.reply, /container routing|model wiring|runtime storage/i);
});
