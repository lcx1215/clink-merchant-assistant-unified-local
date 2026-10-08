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
            account_id: 'account-1',
            user_id: 'user-1',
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
  assert.equal(event.identity_scope.account_id, 'account-1');
  assert.equal(event.identity_scope.user_id, 'user-1');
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

test('event normalization drops prototype-control keys from untrusted objects', () => {
  const payload = JSON.parse('{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"prototype":{"polluted":true},"visible":"ok"}');
  const [event] = normalizeAssistantEvents({ events: [{ payload }] }).events;

  assert.deepEqual(event.payload, { visible: 'ok' });
  assert.equal(Object.getPrototypeOf(event.payload), Object.prototype);
  assert.equal(({}).polluted, undefined);
});

test('event persistence redacts PII in page context, safe metadata, payload, and metadata', () => {
  const markers = [
    'alice.customer@example.com',
    '4111 1111 1111 1111',
    'user_90817263'
  ];
  const [event] = normalizeAssistantEvents({
    events: [{
      page_context: {
        title: `Account ${markers[0]}`,
        entity_id: markers[2],
        visible_text: `Card ${markers[1]}`,
        safe_metadata: { contact_email: markers[0], visible: 'billing' }
      },
      payload: { visible_text: `Card ${markers[1]}` },
      metadata: { customer_email: markers[0], status: 'open' }
    }]
  }).events;

  const serialized = JSON.stringify(event);
  assert.doesNotMatch(serialized, new RegExp(markers.join('|'), 'u'));
  assert.equal(event.page_context.safe_metadata.contact_email, '[redacted]');
  assert.equal(event.page_context.safe_metadata.visible, 'billing');
  assert.equal(event.metadata.customer_email, '[redacted]');
  assert.equal(event.metadata.status, 'open');
});

test('event persistence minimizes PII identifiers and sensitive metadata keys', () => {
  const pii = [
    'person@example.com',
    '+1 415-555-1212',
    '123-45-6789',
    '1984-02-03'
  ];
  const [event] = normalizeAssistantEvents({
    request_id: pii[0],
    events: [{
      session_id: pii[1],
      conversation_id: pii[0],
      run_id: pii[2],
      assistant_request_id: pii[1],
      payload: {
        ssn: pii[2],
        date_of_birth: pii[3],
        social_security_number: pii[2],
        notes: `SSN: ${pii[2]}; DOB: ${pii[3]}; Social_Security_Number: ${pii[2]}`,
        safe_status: 'open'
      },
      metadata: {
        dob: pii[3],
        ssn: pii[2],
        status: 'active',
        note: 'date_of_birth: 1984年2月3日'
      }
    }]
  }).events;

  const serialized = JSON.stringify({ request_id: event.request_id, ...event });
  for (const value of pii) assert.equal(serialized.includes(value), false);
  assert.equal(event.payload.ssn, '[redacted]');
  assert.equal(event.payload.date_of_birth, '[redacted]');
  assert.equal(event.payload.social_security_number, '[redacted]');
  assert.equal(event.metadata.dob, '[redacted]');
  assert.doesNotMatch(event.payload.notes, /123-45-6789/u);
  assert.doesNotMatch(event.metadata.note, /1984年2月3日/u);
  assert.equal(event.metadata.status, 'active');
});
