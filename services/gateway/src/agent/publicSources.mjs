import { isIP } from 'node:net';

export function normalizePublicDocumentationUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 300) return '';

  try {
    const url = new URL(raw);
    const hostname = url.hostname.replace(/^\[|\]$/gu, '').toLowerCase();
    const canonicalHostname = hostname.replace(/\.+$/u, '');
    if (
      url.protocol !== 'https:'
      || !canonicalHostname
      || hostname !== canonicalHostname
      || url.port
      || url.username
      || url.password
      || isIP(canonicalHostname)
      || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/iu.test(canonicalHostname)
      || !canonicalHostname.includes('.')
    ) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function isPublicDocumentationUrl(value) {
  return Boolean(normalizePublicDocumentationUrl(value));
}
