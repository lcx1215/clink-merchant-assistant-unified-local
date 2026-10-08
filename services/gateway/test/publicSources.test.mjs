import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPublicDocumentationUrl,
  normalizePublicDocumentationUrl
} from '../src/agent/publicSources.mjs';

test('public citation URLs require credential-free HTTPS on public hostnames', () => {
  const stripePathKey = ['sk', 'live', 'path-secret'].join('_');
  const stripeQueryKey = ['sk', 'live', 'query-secret'].join('_');
  const stripeDoubleEncodedKey = ['sk', 'live', 'double-encoded-secret'].join('_');
  const stripeFragmentKey = ['sk', 'test', 'fragment-secret'].join('_');
  assert.equal(
    normalizePublicDocumentationUrl('https://docs.example.com/guide'),
    'https://docs.example.com/guide'
  );
  assert.equal(
    normalizePublicDocumentationUrl('https://docs.example.com/guide?percent=100%25'),
    'https://docs.example.com/guide?percent=100%25'
  );
  for (const value of [
    'http://docs.example.com/guide',
    'https://user:pass@docs.example.com/guide',
    'https://127.0.0.1/guide',
    'https://[::1]/guide',
    'https://localhost./guide',
    'https://docs.local/guide',
    'https://docs.internal/guide',
    'https://docs.test/guide',
    'https://docs.invalid/guide',
    'https://docs.example.com:8443/guide',
    'https://docs.example.com/guide?access_token=synthetic-token',
    'https://docs.example.com/guide?key=synthetic-api-key',
    'https://docs.example.com/guide?access-key=synthetic-api-key',
    'https://docs.example.com/guide?private_key=synthetic-private-key',
    'https://docs.example.com/guide?client_secret=synthetic-client-secret',
    'https://docs.example.com/guide?refresh_token=synthetic-refresh-token',
    'https://docs.example.com/guide?id_token=synthetic-id-token',
    'https://docs.example.com/guide?oauth_token=synthetic-oauth-token',
    'https://docs.example.com/guide?X-API-Key=synthetic-api-key',
    'https://docs.example.com/guide?client%5Fsecret=synthetic-encoded-client-secret',
    'https://docs.example.com/guide?X-Amz-Credential=synthetic-key%2Fscope&X-Amz-Signature=synthetic-signature',
    'https://docs.example.com/' + stripePathKey,
    'https://docs.example.com/guide?download=' + stripeQueryKey,
    'https://docs.example.com/guide?download=%2573k_' + stripeDoubleEncodedKey.slice(3),
    'https://docs.example.com/guide#section/' + stripeFragmentKey,
    'https://docs.example.com/guide?%2561ccess_token=double-encoded-sensitive-key',
    'https://docs.example.com/guide#section?%2561ccess_token=double-encoded-sensitive-fragment-key',
    'https://docs.example.com/guide?download=Bearer%20synthetic.bearer.token',
    'https://docs.example.com/guide#access_token=synthetic-fragment-token',
    'https://docs.example.com/guide#/section?refresh_token=synthetic-fragment-refresh-token',
    'https://docs.example.com/guide#/section?signature=synthetic-fragment-signature'
  ]) {
    assert.equal(isPublicDocumentationUrl(value), false, value);
  }
});
