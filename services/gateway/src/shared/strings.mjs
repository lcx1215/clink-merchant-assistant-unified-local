import crypto from 'node:crypto';

export function firstNonEmptyString(...values) {
  return values.find(value => typeof value === 'string' && value.trim()) || '';
}

export function safeCorrelationId(value) {
  const candidate = firstNonEmptyString(value).trim();
  return /^[a-z0-9][a-z0-9._:-]{0,119}$/iu.test(candidate)
    ? candidate
    : crypto.randomUUID();
}

export function isRouteSafeConversationId(value) {
  return /^[a-z0-9][a-z0-9._:-]{0,179}$/iu.test(String(value || ''));
}

export function encodeTurnCursor(turn = {}) {
  const receivedAt = String(turn.received_at || '').trim();
  const turnId = String(turn.id || '').trim();
  if (!receivedAt || !turnId) return null;
  return Buffer.from(JSON.stringify({ v: 1, received_at: receivedAt, turn_id: turnId }))
    .toString('base64url');
}

export function decodeTurnCursor(value = '') {
  const cursor = String(value || '').trim();
  if (!cursor) return null;
  if (cursor.length > 1024 || !/^[a-z0-9_-]+$/iu.test(cursor)) {
    throw turnCursorError();
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const receivedAt = String(parsed?.received_at || '').trim();
    const turnId = String(parsed?.turn_id || '').trim();
    if (parsed?.v !== 1 || !receivedAt || receivedAt.length > 80 || !turnId || turnId.length > 180) {
      throw turnCursorError();
    }
    return { received_at: receivedAt, id: turnId };
  } catch {
    throw turnCursorError();
  }
}

export function compareTurns(left = {}, right = {}) {
  return String(left.received_at || '').localeCompare(String(right.received_at || ''))
    || String(left.id || '').localeCompare(String(right.id || ''));
}

function turnCursorError() {
  const error = new Error('invalid_conversation_cursor');
  error.code = 'invalid_conversation_cursor';
  error.statusCode = 400;
  return error;
}
