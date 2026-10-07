import test from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets } from '../../../scripts/redact-secrets.mjs';

test('frontend context redaction removes complete Authorization and Basic credentials', () => {
  const input = [
    'Authorization: Bearer abc.def.ghi.synthetic-token',
    '"Authorization": "Bearer json.synthetic-token-value"',
    'proxy-authorization: Basic bm9uLXJlYWwtY3JlZGVudGlhbA==',
    'Basic short-value'
  ].join('\n');
  const redacted = redactSecrets(input);

  assert.doesNotMatch(redacted, /abc\.def\.ghi\.synthetic-token|json\.synthetic-token-value|bm9uLXJlYWwtY3JlZGVudGlhbA==|short-value/u);
  assert.match(redacted, /Authorization: \[redacted\]/u);
  assert.match(redacted, /"Authorization": "\[redacted\]"/u);
  assert.match(redacted, /proxy-authorization: \[redacted\]/u);
  assert.match(redacted, /Basic \[redacted\]/u);
});

test('frontend context redaction removes quoted whitespace passwords and embedded PEM keys', () => {
  const input = [
    'password = "synthetic horse battery phrase only"',
    'const key = `-----BEGIN PRIVATE KEY-----\nsynthetic-private-material\n-----END PRIVATE KEY-----`'
  ].join('\n');
  const redacted = redactSecrets(input);

  assert.doesNotMatch(redacted, /synthetic horse battery phrase only|synthetic-private-material/u);
  assert.match(redacted, /password = "\[redacted\]"/u);
  assert.match(redacted, /\[redacted private key\]/u);
});
