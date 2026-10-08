import { isIP } from 'node:net';

const SENSITIVE_URL_QUERY_KEY_RE = /^(?:key|access[\s_.-]?(?:key|token|secret)|private[\s_.-]?key|session(?:[\s_.-]?(?:id|token))?|sid|token|refresh[\s_.-]?token|id[\s_.-]?token|client[\s_.-]?secret|oauth2?[\s_.-]?(?:(?:access[\s_.-]?)?token(?:[\s_.-]?secret)?|secret|verifier)|x[\s_.-]?api[\s_.-]?key|x[\s_.-]?auth[\s_.-]?(?:token|key)|api[\s_.-]?(?:key|token)|secret|password|passwd|authorization|cookie|sig|signature|auth|code|jwt|assertion|x-amz-(?:credential|signature|security-token)|x-goog-(?:credential|signature))$/iu;

export function isSensitiveCredentialParameterName(value) {
  return SENSITIVE_URL_QUERY_KEY_RE.test(String(value ?? '').trim());
}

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
      || hasCredentialParameters(url.searchParams)
      || hasCredentialFragment(url.hash)
      || isIP(canonicalHostname)
      || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/iu.test(canonicalHostname)
      || !canonicalHostname.includes('.')
    ) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function hasCredentialParameters(params) {
  return [...params.keys()].some(isSensitiveCredentialParameterName);
}

function hasCredentialFragment(hash) {
  if (!hash) return false;
  let fragment;
  try {
    fragment = decodeURIComponent(hash.slice(1));
  } catch {
    return true;
  }
  return fragment.split(/[?&]/u).some((entry) => {
    const separator = entry.indexOf('=');
    if (separator < 0) return false;
    return isSensitiveCredentialParameterName(entry.slice(0, separator));
  });
}

export function isPublicDocumentationUrl(value) {
  return Boolean(normalizePublicDocumentationUrl(value));
}
