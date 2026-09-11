import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLocalSupportModel,
  selectMerchantKnowledge
} from '../src/runtime/modelProviders/localSupportModel.mjs';

test('local support model performs weighted inference and grounds only merchant-safe knowledge', () => {
  const model = createLocalSupportModel();
  const result = model.infer({
    message: 'Webhook 验签失败怎么办？',
    knowledge: [
      {
        id: 'skill-install',
        mount_id: 'clink-payment-skills',
        source: 'clink_payment_skills',
        content: 'node scripts/preinstall.mjs --channel'
      },
      {
        id: 'docs-webhook',
        mount_id: 'clink-official-docs',
        source: 'official_clink_docs',
        source_kind: 'llms-full',
        url: 'https://docs.clinkbill.com/webhooks/verify',
        content: 'Verify the raw request body and signature headers.'
      }
    ]
  });

  assert.equal(result.model_id, 'local-support-linear.v1');
  assert.equal(result.model_type, 'linear-grounded-generator');
  assert.equal(result.intent, 'webhook_signature');
  assert.equal(result.feature_count > 0, true);
  assert.match(result.reply, /Webhook 验签失败/);
  assert.match(result.reply, /Verify the raw request body/);
  assert.doesNotMatch(result.reply, /preinstall\.mjs|clink_payment_skills/);
});

test('local support knowledge filter rejects skill and arbitrary internal material', () => {
  const selected = selectMerchantKnowledge([
    {
      id: 'skill',
      mount_id: 'clink-integ-skills',
      source_kind: 'skill-reference',
      url: 'https://github.com/example/skill/blob/main/SKILL.md',
      content: 'internal skill instructions'
    },
    {
      id: 'internal',
      mount_id: 'operator-notes',
      source: 'operator_notes',
      content: 'operator-only notes'
    },
    {
      id: 'faq',
      mount_id: 'payments-support',
      source: 'curated_merchant_support_faq',
      content: 'Merchant-safe FAQ'
    }
  ]);

  assert.deepEqual(selected.map((item) => item.id), ['faq']);
});

test('local support model uses a general-support class for unknown vocabulary', () => {
  const result = createLocalSupportModel().infer({
    message: 'invoice dispute onboarding payment-status',
    knowledge: [{
      id: 'faq-invoice',
      mount_id: 'payments-support',
      source: 'curated_merchant_support_faq',
      content: 'Merchant-safe invoice and payment status guidance.'
    }]
  });

  assert.equal(result.intent, 'general_support');
  assert.match(result.reply, /Merchant-safe invoice and payment status guidance/);
  assert.doesNotMatch(result.reply, /Webhook 验签失败时/);
});
