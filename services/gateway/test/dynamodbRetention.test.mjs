import test from 'node:test';
import assert from 'node:assert/strict';
import {
  backfillExpiryForItem,
  backfillRetentionTable
} from '../../../scripts/backfill-dynamodb-retention.mjs';

const attr = value => ({ S: value });

test('retention backfill derives expiry from original customer-data timestamps', () => {
  const item = {
    entity_type: attr('conversation_turn'),
    received_at: attr('2026-01-01T00:00:00.000Z')
  };
  assert.equal(backfillExpiryForItem(item, 30), Date.parse('2026-01-31T00:00:00.000Z') / 1000);
});

test('retention backfill uses stored conversation summary activity time', () => {
  const item = {
    entity_type: attr('conversation_list_index'),
    summary_json: attr(JSON.stringify({ updated_at: '2026-01-02T00:00:00.000Z' }))
  };
  assert.equal(backfillExpiryForItem(item, 7), Date.parse('2026-01-09T00:00:00.000Z') / 1000);
});

test('retention backfill refuses to invent a new retention start time', () => {
  assert.throws(() => backfillExpiryForItem({
    entity_type: attr('conversation_turn_count_marker')
  }, 2), /retention_original_timestamp_unavailable/u);
});

test('retention backfill skips invalid timestamps and uses a valid original fallback', () => {
  const item = {
    entity_type: attr('conversation_turn'),
    received_at: attr('not-a-date'),
    created_at: attr('2026-01-01T00:00:00.000Z')
  };
  assert.equal(backfillExpiryForItem(item, 30), Date.parse('2026-01-31T00:00:00.000Z') / 1000);
});

test('retention backfill leaves non-customer and already-expiring items unchanged', () => {
  assert.equal(backfillExpiryForItem({ entity_type: attr('runtime_healthcheck') }, 7), null);
  assert.equal(backfillExpiryForItem({
    entity_type: attr('event'),
    expires_at: { N: '123' }
  }, 7), null);
});

test('retention backfill fails closed when a record has no recoverable original timestamp', () => {
  assert.throws(() => backfillExpiryForItem({ entity_type: attr('assistant_interaction') }, 2),
    /retention_original_timestamp_unavailable/u);
});

test('retention backfill continues past malformed rows, updates later pages, and reports the gap', async () => {
  const validItem = {
    entity_type: attr('conversation_turn'),
    pk: attr('SCOPE#tenant-a'),
    sk: attr('TURN#one'),
    received_at: attr('2026-01-01T00:00:00.000Z')
  };
  const pages = [
    {
      Items: [{ entity_type: attr('assistant_interaction') }],
      LastEvaluatedKey: { pk: attr('PAGE#2') }
    },
    { Items: [validItem] }
  ];
  const updates = [];
  let scans = 0;
  const client = {
    async send(command) {
      if (command.constructor.name === 'ScanCommand') {
        scans += 1;
        return pages.shift();
      }
      if (command.constructor.name === 'UpdateItemCommand') {
        updates.push(command.input);
        return {};
      }
      assert.fail('unexpected retention command');
    }
  };

  const totals = await backfillRetentionTable({
    client,
    tableName: 'runtime-test',
    retentionDays: 30,
    apply: true
  });

  assert.equal(scans, 2);
  assert.equal(totals.scanned, 2);
  assert.equal(totals.invalid_timestamp, 1);
  assert.equal(totals.eligible, 1);
  assert.equal(totals.updated, 1);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].Key.sk.S, 'TURN#one');
});
