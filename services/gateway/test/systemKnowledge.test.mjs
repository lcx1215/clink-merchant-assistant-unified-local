import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  emptySystemKnowledge,
  loadSystemKnowledge,
  SYSTEM_KNOWLEDGE_SCHEMA
} from '../src/agent/systemKnowledge.mjs';
import { buildProviderInstructions } from '../src/runtime/modelProviders/common.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const officialCorpusPath = path.join(
  packageRoot,
  'knowledge/clink-official-docs.llms-full.txt'
);
const officialCorpusMetaPath = path.join(
  packageRoot,
  'knowledge/clink-official-docs.llms-full.meta.json'
);
const API_REFERENCE_NAVIGATION = Object.freeze({
  overview: [
    'Introduction',
    'TypeScript SDK',
    'JavaScript SDK',
    'Clink CLI'
  ],
  checkout_session: [
    'Create Checkout Session',
    'Get Checkout Session'
  ],
  payment: [
    'Create Payment',
    'Refresh Wallet QR Code'
  ],
  payment_instrument: [
    'Create Payment Instrument'
  ],
  order: [
    'List Orders',
    'Get Order'
  ],
  agent_payment_session: [
    'Create Agent Payment Session',
    'Get Agent Payment Session'
  ],
  refund: [
    'Create Refund',
    'Get Refund'
  ],
  product: [
    'Upload Product Image',
    'Create Product',
    'Get Product',
    'Get Product List'
  ],
  price: [
    'Create Price',
    'Get Price',
    'Get Price List',
    'Update Price'
  ],
  coupon: [
    'Create Coupon',
    'List Coupons',
    'Get Coupon',
    'Rename Coupon'
  ],
  promotion_code: [
    'Create Promotion Code',
    'Get Promotion Code',
    'List Promotion Codes by Coupon',
    'Activate Promotion Code',
    'Deactivate Promotion Code'
  ],
  subscription: [
    'Create Subscription',
    'Get Subscription',
    'Preview Subscription Update',
    'Confirm Subscription Update',
    'Cancel Subscription Update',
    'Cancel Subscription',
    'Get Invoice'
  ],
  test_clock: [
    'List Test Clocks',
    'Create Test Clock',
    'Get Test Clock',
    'Advance Test Clock',
    'Complete Test Clock'
  ],
  customer_portal: [
    'Customer Portal Session'
  ],
  webhook_endpoint_management: [
    'List Webhook Events',
    'List Webhook Endpoints',
    'Create Webhook Endpoint',
    'Ensure Webhook Endpoint',
    'Get Webhook Endpoint',
    'Update Webhook Endpoint',
    'Enable Webhook Endpoint',
    'Disable Webhook Endpoint',
    'Rotate Webhook Signing Secret',
    'Delete Webhook Endpoint'
  ],
  webhooks: [
    'order',
    'refund',
    'subscription',
    'invoice',
    'session',
    'customer.verify',
    'dispute'
  ]
});
const GUIDE_NAVIGATION = Object.freeze([
  'Balance',
  'Payout',
  'Merchant',
  'User',
  'Skill Marketplace',
  'Customer Portal',
  'Checkout Session',
  'Currencies',
  'Link External Account',
  'Coupon',
  'Customer',
  'Order',
  'Product & Price',
  'Refund',
  'Subscription',
  'Quickstart',
  'Integrate with an AI Agent',
  'Hosted Checkout',
  'Choose an Integration',
  'Elements',
  'Go Live',
  'How Payments Work',
  'API Keys & Webhooks',
  'Discounts and Promotion Codes',
  'Subscriptions'
]);

test('system knowledge loads normalized official docs with stable metadata', async () => {
  await withTempDirectory(async (directory) => {
    const filePath = path.join(directory, 'llms-full.txt');
    const text = '# Checkout\r\nSource: https://docs.clinkbill.com/checkout\r\n\r\nOfficial docs.\r\n';
    const normalized = '# Checkout\nSource: https://docs.clinkbill.com/checkout\n\nOfficial docs.\n';
    await fs.writeFile(filePath, text);

    const result = await loadSystemKnowledge({
      filePath,
      maxBytes: 1_000
    });

    assert.equal(result.schema_version, SYSTEM_KNOWLEDGE_SCHEMA);
    assert.equal(result.status, 'loaded');
    assert.equal(result.authority, 'reference_data_only');
    assert.equal(result.source_file, 'llms-full.txt');
    assert.equal(result.bytes, Buffer.byteLength(normalized));
    assert.equal(result.chars, normalized.length);
    assert.equal(
      result.sha256,
      crypto.createHash('sha256').update(normalized).digest('hex')
    );
    assert.equal(result.text, normalized);
  });
});

test('system knowledge fails closed for missing, empty, and malformed sources', async () => {
  await withTempDirectory(async (directory) => {
    await assert.rejects(
      () => loadSystemKnowledge({
        filePath: path.join(directory, 'missing.txt')
      }),
      error => error.code === 'system_knowledge_source_unavailable'
    );

    const emptyPath = path.join(directory, 'empty.txt');
    await fs.writeFile(emptyPath, '');
    await assert.rejects(
      () => loadSystemKnowledge({ filePath: emptyPath }),
      error => error.code === 'system_knowledge_source_empty'
    );

    const malformedPath = path.join(directory, 'malformed.txt');
    await fs.writeFile(malformedPath, '# Checkout\nNo official source marker.\n');
    await assert.rejects(
      () => loadSystemKnowledge({ filePath: malformedPath }),
      error => error.code === 'system_knowledge_source_invalid'
    );
  });
});

test('system knowledge supports unlimited loading, explicit limits, and disabled mode', async () => {
  await withTempDirectory(async (directory) => {
    const filePath = path.join(directory, 'oversized.txt');
    await fs.writeFile(
      filePath,
      '# Checkout\nSource: https://docs.clinkbill.com/checkout\n\n0123456789\n'
    );

    await assert.rejects(
      () => loadSystemKnowledge({
        filePath,
        maxBytes: 20
      }),
      error => error.code === 'system_knowledge_source_too_large'
    );

    const unlimited = await loadSystemKnowledge({
      filePath,
      maxBytes: 0
    });
    assert.equal(unlimited.status, 'loaded');
  });

  assert.deepEqual(
    await loadSystemKnowledge({ enabled: false }),
    emptySystemKnowledge('disabled')
  );
});

test('checked-in llms-full artifact preserves the complete official navigation and page details', async () => {
  const meta = JSON.parse(await fs.readFile(officialCorpusMetaPath, 'utf8'));
  const raw = await fs.readFile(officialCorpusPath, 'utf8');
  const normalized = `${raw.replace(/\r\n?/gu, '\n').trim()}\n`;
  const result = await loadSystemKnowledge({
    filePath: officialCorpusPath,
    maxBytes: 0,
    sourceUrl: 'https://docs.clinkbill.com/llms-full.txt'
  });

  assert.equal(meta.schema_version, 'assistant.system_knowledge_artifact.v1');
  assert.equal(meta.source_url, 'https://docs.clinkbill.com/llms-full.txt');
  assert.equal(meta.file, 'knowledge/clink-official-docs.llms-full.txt');
  assert.equal(result.text, normalized);
  assert.equal(result.bytes, meta.bytes);
  assert.equal(result.sha256, meta.sha256);
  assert.equal(result.bytes > 250_000, true);

  const apiReferenceTitles = Object.values(API_REFERENCE_NAVIGATION).flat();
  const expectedTitles = new Set([
    ...apiReferenceTitles,
    ...GUIDE_NAVIGATION
  ]);
  const actualTitles = new Set(
    [...result.text.matchAll(/^# ([^#\n].*)$/gmu)].map((match) => match[1])
  );

  assert.equal(apiReferenceTitles.length, 62);
  assert.equal(new Set(GUIDE_NAVIGATION).size, GUIDE_NAVIGATION.length);
  assert.equal(expectedTitles.size, apiReferenceTitles.length + GUIDE_NAVIGATION.length);
  for (const [group, titles] of Object.entries(API_REFERENCE_NAVIGATION)) {
    for (const title of titles) {
      assert.equal(actualTitles.has(title), true, `${group}: ${title}`);
    }
  }
  for (const title of GUIDE_NAVIGATION) {
    assert.equal(actualTitles.has(title), true, `guide: ${title}`);
  }

  for (const [detail, pattern] of Object.entries({
    sdk_client: /new ClinkPayClient/u,
    cli_wallet: /clink-cli wallet init/u,
    api_authentication: /X-API-Key[\s\S]*X-Timestamp/u,
    checkout_scheduled_phases: /scheduledPhases[\s\S]*priceSnapshotId[\s\S]*effectiveCycle/u,
    checkout_customer_import: /historicalPaymentInstrumentImport[\s\S]*channelCustomerReference/u,
    checkout_promotion_and_local_price: /allowPromotionCodes[\s\S]*localPriceOnly/u,
    payment_wallet_support: /CASHAPP[\s\S]*GCASH[\s\S]*TNG[\s\S]*WECHAT/u,
    product_price_snapshots: /Price API responses include `priceSnapshotId`/u,
    coupon_promotion_structure: /The Coupon \(The Rule\)[\s\S]*The Promotion Code \(The Key\)/u,
    refund_and_chargeback: /insufficient funds[\s\S]*chargeback/iu,
    subscription_states: /Incomplete[\s\S]*Trialing[\s\S]*Past Due[\s\S]*Canceled/u,
    webhook_ensure: /PUT \/webhook\/endpoints\/ensure[\s\S]*idempotent setup flows/u,
    webhook_signature: /HMAC SHA-256[\s\S]*raw request body/u,
    webhook_delivery: /Clink retries failed deliveries[\s\S]*Clink does not guarantee event order/u
  })) {
    assert.match(result.text, pattern, detail);
  }
});

test('provider instructions contain the complete official corpus exactly once', async () => {
  const systemKnowledge = await loadSystemKnowledge({
    filePath: officialCorpusPath,
    maxBytes: 0,
    sourceUrl: 'https://docs.clinkbill.com/llms-full.txt'
  });
  const instructions = buildProviderInstructions({
    assistant: { product: 'ClinkBill' },
    modelGateway: { structuredOutput: false }
  }, {
    skills: []
  }, systemKnowledge);
  const corpusIndex = instructions.indexOf(systemKnowledge.text);

  assert.equal(corpusIndex > instructions.indexOf('BEGIN REFERENCE DATA.'), true);
  assert.equal(corpusIndex < instructions.indexOf('END REFERENCE DATA.'), true);
  assert.equal(instructions.split(systemKnowledge.text).length - 1, 1);
  assert.match(instructions, /Use official OpenAPI evidence or a read-only Knowledge tool/i);
});

test('provider instructions keep static policy concise and omit internal runtime routing', () => {
  const instructions = buildProviderInstructions({
    assistant: { product: 'ClinkBill' },
    modelGateway: { structuredOutput: true }
  }, {
    skills: [{
      id: 'clink-integ-skills',
      name: 'Clink Integration Skills',
      description: 'Integration guidance.',
      workflow: [{
        id: 'locate_facts',
        instruction: 'Read knowledge://clink-official-docs.'
      }],
      branches: [{ id: 'webhook-api' }]
    }]
  }, {
    status: 'unavailable'
  });

  assert.equal(instructions.length < 8_000, true);
  assert.doesNotMatch(instructions, /knowledge:\/\/|skill:\/\//i);
  assert.doesNotMatch(instructions, /assistant\.model_battery\.v1/i);
  assert.doesNotMatch(instructions, /repository guidance|deployment state|runtime registration/i);
  assert.match(instructions, /load_skill/);
  assert.match(instructions, /answer the current question directly/i);
  assert.match(instructions, /citation_ids/i);
  assert.match(instructions, /final answer primary topic/);
  assert.match(instructions, /broader, adjacent, or merely public page/);
  assert.match(instructions, /never reveal or request secrets/i);
});

async function withTempDirectory(callback) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'clink-system-knowledge-'));
  try {
    await callback(directory);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
}
