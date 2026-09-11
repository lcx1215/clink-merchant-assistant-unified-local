import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAssistantEvents } from '../src/agent/eventStore.mjs';

test('event normalization accepts event-level identity aliases and sanitizes nested values', () => {
  const result = normalizeAssistantEvents({
    requestId: 'request-1',
    source: 'browser',
    events: [
      {
        id: 'event-1',
        type: 'page.view',
        occurredAt: 'not-a-date',
        metadata: {
          authContext: {
            tenant_id: 'tenant-1',
            merchant_id: 'merchant-1',
            person_id: 'person-1',
            scoped: true
          },
          token: 'secret',
          flags: [true, false, null],
          nested: {
            level: {
              tooDeep: 'hidden'
            }
          }
        },
        actor: [
          { name: 'operator', password: 'secret' },
          null
        ],
        payload: {
          finite: 4,
          infinite: Number.POSITIVE_INFINITY,
          enabled: true
        },
        pageContext: {
          name: 'Dashboard',
          area: 'billing',
          account_id: 'account-1',
          section: 'summary',
          scrollPercent: 150,
          safeMetadata: {
            cookie: 'secret',
            visible: 'yes'
          }
        }
      }
    ]
  });

  assert.equal(result.accepted, 1);
  const event = result.events[0];
  assert.equal(event.identity_scope.tenant_id, 'tenant-1');
  assert.equal(event.identity_scope.merchant_id, 'merchant-1');
  assert.equal(event.identity_scope.person_id, 'person-1');
  assert.match(event.occurred_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(event.page_context.scroll_percent, 100);
  assert.equal(event.page_context.safe_metadata.cookie, '[redacted]');
  assert.equal(event.metadata.token, '[redacted]');
  assert.deepEqual(event.metadata.flags, [true, false, null]);
  assert.deepEqual(event.metadata.nested.level, {
    tooDeep: '[truncated]'
  });
  assert.equal(event.actor[0].password, '[redacted]');
  assert.equal(event.payload.infinite, null);
  assert.equal(event.payload.enabled, true);
});

test('event normalization limits batches and uses fallback values for invalid input', () => {
  const events = Array.from({ length: 30 }, (_, index) => (
    index === 0
      ? null
      : {
          eventType: '',
          scroll_percent: 'invalid',
          page_context: {
            scroll_percent: 'invalid'
          }
        }
  ));
  const result = normalizeAssistantEvents({
    event: 'invalid',
    events
  });

  assert.equal(result.accepted, 25);
  assert.equal(result.events[0].event_type, 'assistant.event');
  assert.equal(result.events[0].page_context.scroll_percent, 0);
  assert.equal(typeof result.events[0].id, 'string');
});
