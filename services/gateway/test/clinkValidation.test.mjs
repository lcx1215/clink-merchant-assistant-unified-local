import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateClinkSupportInput,
  validatePaymentHandoffContract,
  validateWebhookDesign
} from '../src/integrations/clinkValidation.mjs';

test('validates webhook design against Clink skill controls', () => {
  const result = validateWebhookDesign(`
    Public HTTPS webhook endpoint.
    clink webhook endpoint ensure --url https://merchant.example/webhook --events core --save-secret --json
    Sync CLINK_WEBHOOK_SIGNING_KEY and restart the service.
    Verify X-Clink-Timestamp and X-Clink-Signature.
    Preserve raw body and compute HMAC SHA-256 over X-Clink-Timestamp + "." + raw event body.
    Reject stale or replayed deliveries.
    Make processing idempotent, handle retry, and tolerate out-of-order events.
    Match local order with merchantReferenceId and sessionId, quarantine mismatches.
    Verify local order paid/completed and entitlement fulfillment after webhook HTTP 200.
  `);

  assert.equal(result.tool, 'clink.webhookDesignValidator');
  assert.equal(result.valid, true);
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.missing_controls, []);
  assert.equal(result.present_controls.some((item) => item.id === 'raw_body_hmac'), true);
  assert.equal(result.present_controls.some((item) => item.id === 'fulfillment_confirmation'), true);
});

test('reports missing webhook controls and keeps HTTP 200 separate from fulfillment', () => {
  const result = validateClinkSupportInput({
    intent: 'webhook_signature',
    message: 'Webhook 401 SIGNATURE_INVALID',
    metadata: {
      webhook_design: 'We parse JSON and return 200 after receiving a webhook.'
    }
  });

  const webhook = result.find((item) => item.tool === 'clink.webhookDesignValidator');
  assert.equal(webhook.status, 'warning');
  assert.equal(webhook.valid, false);
  assert.equal(webhook.missing_controls.some((item) => item.id === 'timestamp_header'), true);
  assert.equal(webhook.missing_controls.some((item) => item.id === 'raw_body_hmac'), true);
  assert.equal(webhook.missing_controls.some((item) => item.id === 'fulfillment_confirmation'), true);
  assert.equal(
    webhook.warnings.some((warning) => warning.includes('HTTP 200 is only transport success')),
    true
  );
});

test('validates payment handoff contract skeleton', () => {
  const valid = validatePaymentHandoffContract({
    server: 'merchant-server',
    confirm_tool: 'confirm_order_after_payment',
    confirm_args: {
      order_id: 'order_123',
      session_id: 'sess_123'
    },
    payment_handoff: {
      order_id: 'order_123',
      session_id: 'sess_123',
      status: 'succeeded'
    }
  });

  assert.equal(valid.status, 'ok');
  assert.equal(valid.valid, true);

  const invalid = validatePaymentHandoffContract({
    confirm_args: {}
  });

  assert.equal(invalid.status, 'error');
  assert.equal(invalid.valid, false);
  assert.equal(invalid.errors.some((error) => error.includes('server')), true);
  assert.equal(invalid.errors.some((error) => error.includes('payment_handoff.order_id')), true);
});

test('rejects malformed payment handoff JSON without throwing parser details', () => {
  const result = validatePaymentHandoffContract('{"server":');

  assert.equal(result.status, 'error');
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /^Invalid JSON:/);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.checks.includes('payment_handoff.order_id'), true);
});
