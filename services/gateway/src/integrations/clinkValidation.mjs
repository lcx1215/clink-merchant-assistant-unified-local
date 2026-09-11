const webhookRequiredChecks = [
  {
    id: 'endpoint_registration',
    label: 'Webhook endpoint registration',
    terms: ['clink webhook endpoint ensure', 'https webhook endpoint', 'register webhook endpoint']
  },
  {
    id: 'event_subscription',
    label: 'Event subscription',
    terms: ['--events core', 'subscribe to required events', 'event types']
  },
  {
    id: 'signing_key_sync',
    label: 'Signing key sync',
    terms: ['clink_webhook_signing_key', 'webhook signing key', 'signing secret']
  },
  {
    id: 'service_restart',
    label: 'Restart or redeploy after signing key sync',
    terms: ['restart', 'redeploy']
  },
  {
    id: 'timestamp_header',
    label: 'X-Clink-Timestamp verification',
    terms: ['x-clink-timestamp']
  },
  {
    id: 'signature_header',
    label: 'X-Clink-Signature verification',
    terms: ['x-clink-signature']
  },
  {
    id: 'raw_body_hmac',
    label: 'Raw body HMAC SHA-256 verification',
    terms: ['raw body', 'raw event body', 'hmac', 'sha-256', 'sha256', 'x-clink-timestamp + "." + raw event body']
  },
  {
    id: 'replay_protection',
    label: 'Stale delivery and replay protection',
    terms: ['stale', 'replay', 'replayed', 'reject stale']
  },
  {
    id: 'idempotency',
    label: 'Idempotency',
    terms: ['idempotency', 'idempotent']
  },
  {
    id: 'retry_handling',
    label: 'Retry handling',
    terms: ['retry', 'retries', 'exponential backoff']
  },
  {
    id: 'out_of_order',
    label: 'Out-of-order event tolerance',
    terms: ['out-of-order', 'out of order', 'not guaranteed']
  },
  {
    id: 'order_reconciliation',
    label: 'Merchant order reconciliation',
    terms: ['merchantreferenceid', 'sessionid', 'quarantine', 'local order']
  },
  {
    id: 'fulfillment_confirmation',
    label: 'Local entitlement or fulfillment confirmation',
    terms: ['fulfillment', 'entitlement', 'local order paid', 'completed']
  }
];

const contractRequiredFields = [
  'server',
  'confirm_tool',
  'confirm_args',
  'confirm_args.order_id',
  'payment_handoff',
  'payment_handoff.order_id'
];

export function validateClinkSupportInput({ intent, message = '', metadata = {}, pageContext = {} }) {
  const webhookDesign = metadata.webhook_design || metadata.webhookDesign || extractDesignBlock(message);
  const handoffContract = metadata.payment_handoff_contract || metadata.paymentHandoffContract || null;

  const results = [];
  if (intent === 'webhook_signature' || intent === 'docs_qa' || webhookDesign) {
    results.push(validateWebhookDesign(webhookDesign || `${message}\n${pageContext.visible_text || ''}`));
  }
  if (handoffContract) {
    results.push(validatePaymentHandoffContract(handoffContract));
  }

  return results;
}

export function validateWebhookDesign(input) {
  const text = normalizeText(typeof input === 'string' ? input : JSON.stringify(input || {}));
  const missing = [];
  const present = [];

  for (const check of webhookRequiredChecks) {
    const ok = check.terms.some((term) => text.includes(normalizeText(term)));
    (ok ? present : missing).push({
      id: check.id,
      label: check.label
    });
  }

  const warnings = [];
  if (!text.includes('https')) {
    warnings.push('Webhook endpoint should be public HTTPS; use tunnels only for local development.');
  }
  if (!hasTerm(text, 'clink webhook endpoint ensure')) {
    warnings.push('Prefer clink webhook endpoint ensure --events core --save-secret --json when CLI access is available.');
  }
  if (!text.includes('merchantreferenceid') || !text.includes('sessionid')) {
    warnings.push('When both fields are available, reconcile with merchantReferenceId and sessionId together.');
  }
  if (!hasTerm(text, 'fulfillment') && !hasTerm(text, 'entitlement') && !hasTerm(text, 'local order paid')) {
    warnings.push('Webhook HTTP 200 is only transport success; verify local order paid/completed and entitlement or fulfillment completion separately.');
  }

  return {
    tool: 'clink.webhookDesignValidator',
    status: missing.length === 0 ? 'ok' : 'warning',
    valid: missing.length === 0,
    missing_controls: missing,
    present_controls: present,
    warnings,
    source: 'clink-integ-skills:validation-workflow+webhook-handler-checklist'
  };
}

export function validatePaymentHandoffContract(input) {
  let parsed = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch (error) {
      return {
        tool: 'clink.paymentHandoffContractValidator',
        status: 'error',
        valid: false,
        errors: [`Invalid JSON: ${error.message}`],
        warnings: [],
        checks: contractRequiredFields,
        source: 'clink-integ-skills:agent-handoff-contract'
      };
    }
  }

  const errors = [];
  for (const field of contractRequiredFields) {
    if (!hasValue(parsed, field)) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  const warnings = [];
  if (!hasValue(parsed, 'payment_handoff.session_id')) {
    warnings.push('payment_handoff.session_id is optional but recommended for recovery and support diagnostics.');
  }
  if (!hasValue(parsed, 'payment_handoff.status')) {
    warnings.push('payment_handoff.status is recommended for merchant confirmation decisions.');
  }

  return {
    tool: 'clink.paymentHandoffContractValidator',
    status: errors.length === 0 ? 'ok' : 'error',
    valid: errors.length === 0,
    errors,
    warnings,
    checks: contractRequiredFields,
    source: 'clink-integ-skills:agent-handoff-contract'
  };
}

function hasValue(object, path) {
  const value = path.split('.').reduce((current, key) => current?.[key], object);
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number' || typeof value === 'boolean') return true;
  return Boolean(value && typeof value === 'object');
}

function extractDesignBlock(message) {
  const match = String(message || '').match(/```(?:json|text|md|markdown)?\s*([\s\S]*?)```/i);
  return match?.[1] || '';
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9{}[\]":,./-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasTerm(text, term) {
  return text.includes(normalizeText(term));
}
