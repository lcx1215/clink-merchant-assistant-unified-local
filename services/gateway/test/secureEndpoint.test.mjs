import test from 'node:test';
import assert from 'node:assert/strict';
import { isSecureEndpoint } from '../src/security/secureEndpoint.mjs';

test('credential-bearing service endpoints require HTTPS except on loopback', () => {
  for (const value of [
    'https://model.example.com/v1',
    'http://127.0.0.1:11434/v1',
    'http://127.42.0.9:9000',
    'http://localhost:15721',
    'http://[::1]:15721'
  ]) {
    assert.equal(isSecureEndpoint(value), true, value);
  }
  for (const value of [
    'http://model.example.com/v1',
    'ftp://model.example.com/v1',
    'https://user:pass@model.example.com/v1',
    'https://model.example.com/v1?token=secret',
    'https://model.example.com/v1#fragment'
  ]) {
    assert.equal(isSecureEndpoint(value), false, value);
  }
});
