import test from 'node:test';
import assert from 'node:assert/strict';
import { backfillExpiryForItem } from '../../../scripts/backfill-dynamodb-retention.mjs';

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

test('retention backfill expires legacy conversation turn-count markers', () => {
  const now = Date.parse('2026-02-01T00:00:00.000Z');
  assert.equal(backfillExpiryForItem({
    entity_type: attr('conversation_turn_count_marker')
  }, 2, now), now / 1000 + 2 * 86_400);
});

test('retention backfill leaves non-customer and already-expiring items unchanged', () => {
  assert.equal(backfillExpiryForItem({ entity_type: attr('runtime_healthcheck') }, 7), null);
  assert.equal(backfillExpiryForItem({
    entity_type: attr('event'),
    expires_at: { N: '123' }
  }, 7), null);
});

test('retention backfill safely bounds records with no recoverable creation timestamp', () => {
  const now = Date.parse('2026-02-01T00:00:00.000Z');
  assert.equal(backfillExpiryForItem({ entity_type: attr('assistant_interaction') }, 2, now),
    now / 1000 + 2 * 86_400);
});
