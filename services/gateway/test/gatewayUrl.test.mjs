import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGatewayBaseUrl } from '../../../scripts/gateway-url.mjs';

test('gateway URL validation allows HTTPS remotes and loopback HTTP only', () => {
  assert.equal(normalizeGatewayBaseUrl('https://gateway.example.test/api').origin, 'https://gateway.example.test');
  assert.equal(normalizeGatewayBaseUrl('http://127.0.0.1:19950').origin, 'http://127.0.0.1:19950');
  assert.equal(normalizeGatewayBaseUrl('http://localhost:19950').origin, 'http://localhost:19950');

  for (const value of [
    'http://gateway.example.test',
    'http://user:secret@gateway.example.test',
    'https://user:secret@gateway.example.test',
    'https://gateway.example.test/?token=secret',
    'ftp://gateway.example.test'
  ]) {
    assert.throws(() => normalizeGatewayBaseUrl(value), /Gateway base URL/u);
  }
});
