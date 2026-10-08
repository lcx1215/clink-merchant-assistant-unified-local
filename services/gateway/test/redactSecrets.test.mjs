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

test('frontend context redaction removes complete non-Basic Authorization schemes', () => {
  const input = [
    'Authorization: AWS4-HMAC-SHA256 Credential=synthetic-access-key, SignedHeaders=host, Signature=synthetic-signature',
    'Proxy-Authorization: Digest username="synthetic-user", realm="synthetic-realm", nonce="synthetic-nonce", uri="/", response="synthetic-response"',
    'public_note: keep this next line'
  ].join('\n');
  const redacted = redactSecrets(input);

  assert.doesNotMatch(
    redacted,
    /synthetic-access-key|synthetic-signature|synthetic-user|synthetic-realm|synthetic-nonce|synthetic-response/u
  );
  assert.match(redacted, /Authorization: \[redacted\]/u);
  assert.match(redacted, /Proxy-Authorization: \[redacted\]/u);
  assert.match(redacted, /public_note: keep this next line/u);
});

test('frontend context redaction removes quoted whitespace passwords and embedded PEM keys', () => {
  const input = [
    'password = "synthetic horse battery phrase only"',
    'const key = `-----BEGIN PRIVATE ' + 'KEY-----\nsynthetic-private-material\n-----END PRIVATE ' + 'KEY-----`'
  ].join('\n');
  const redacted = redactSecrets(input);

  assert.doesNotMatch(redacted, /synthetic horse battery phrase only|synthetic-private-material/u);
  assert.match(redacted, /password = "\[redacted\]"/u);
  assert.match(redacted, /\[redacted private key\]/u);
});

test('frontend context redaction covers compound keys and multiline template values', () => {
  const input = [
    'client_secret: "synthetic-client-secret-value"',
    'refresh_token = synthetic-refresh-token-value',
    'accessToken: `synthetic-access-token-value`',
    `${['AWS', 'SECRET_ACCESS_KEY'].join('_')} = "synthetic-aws-secret-value"`,
    'const credential = `template header\nsynthetic-multiline-secret-value\nend`'
  ].join('\n');
  const redacted = redactSecrets(input);

  assert.doesNotMatch(redacted, /synthetic-client-secret-value|synthetic-refresh-token-value|synthetic-access-token-value|synthetic-aws-secret-value|synthetic-multiline-secret-value/u);
  assert.match(redacted, /client_secret: "\[redacted\]"/u);
  assert.match(redacted, /refresh_token = \[redacted\]/u);
  assert.match(redacted, /accessToken: `\[redacted\]`/u);
  assert.match(redacted, /AWS_SECRET_ACCESS_KEY = "\[redacted\]"/u);
  assert.match(redacted, /credential = `\[redacted\]`/u);
});

test('frontend context redaction removes YAML literal and folded secret blocks', () => {
  const input = [
    'database:',
    '  password: |-2',
    '    block-secret-value',
    '    second-secret-line',
    '  authorization: >-',
    '    Basic dXNlcjpwYXNz',
    '  public_note: |',
    '    keep this public explanation',
    '  status: enabled',
    ''
  ].join('\n');

  const redacted = redactSecrets(input);
  assert.match(redacted, /password: \[redacted\]/u);
  assert.match(redacted, /authorization: \[redacted\]/u);
  assert.match(redacted, /public_note: \|\n    keep this public explanation/u);
  assert.match(redacted, /status: enabled/u);
  assert.doesNotMatch(redacted, /block-secret-value|second-secret-line|dXNlcjpwYXNz/u);
});

test('frontend context redaction removes literal classic and fine-grained GitHub tokens', () => {
  const classicToken = ['ghp', 'a'.repeat(36)].join('_');
  const fineGrainedToken = ['github', 'pat', '11AA'.repeat(10)].join('_');
  const input = [
    `const example = "${classicToken}";`,
    `const otherExample = '${fineGrainedToken}';`
  ].join('\n');

  const redacted = redactSecrets(input);

  assert.doesNotMatch(redacted, new RegExp(`${classicToken}|${fineGrainedToken}`, 'u'));
  assert.equal((redacted.match(/\[redacted GitHub token\]/gu) || []).length, 2);
});

test('frontend context redaction removes Stripe restricted keys and URL userinfo', () => {
  const secretKeys = [
    ['sk', 'live', 'syntheticSecret123456789'].join('_'),
    ['rk', 'test', 'syntheticRestrictedSecret123456'].join('_')
  ];
  const password = 'syntheticUrlPassword123';
  const input = [
    'const secret = ' + secretKeys[0],
    'const restricted = ' + secretKeys[1],
    'const endpoint = ' + 'https://' + 'svc:' + password + '@models.example.test/v1'
  ].join('\n');
  const redacted = redactSecrets(input);

  assert.doesNotMatch(redacted, new RegExp([...secretKeys, password].join('|'), 'u'));
  assert.match(redacted, /redacted provider key/u);
  assert.match(redacted, /redacted credential URL/u);
});
