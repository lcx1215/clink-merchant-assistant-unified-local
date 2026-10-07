import { isIP } from 'node:net';

export function isSecureEndpoint(value) {
  const raw = String(value || '').trim();
  if (!raw) return false;

  try {
    const url = new URL(raw);
    if (url.username || url.password || url.search || url.hash) return false;
    if (url.protocol === 'https:') return Boolean(url.hostname);
    return url.protocol === 'http:' && isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}

export function isLoopbackHostname(value) {
  const hostname = String(value || '').replace(/^\[|\]$/gu, '').toLowerCase();
  if (hostname === 'localhost' || hostname === '::1') return true;
  if (isIP(hostname) === 4) return hostname.startsWith('127.');
  return false;
}
