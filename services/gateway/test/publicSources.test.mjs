import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPublicDocumentationUrl,
  normalizePublicDocumentationUrl
} from '../src/agent/publicSources.mjs';

test('public citation URLs require credential-free HTTPS on public hostnames', () => {
  assert.equal(
    normalizePublicDocumentationUrl('https://docs.example.com/guide'),
    'https://docs.example.com/guide'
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
    'https://docs.example.com:8443/guide'
  ]) {
    assert.equal(isPublicDocumentationUrl(value), false, value);
  }
});
