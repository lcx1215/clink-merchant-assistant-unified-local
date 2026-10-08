import { isIP } from 'node:net';

const SENSITIVE_URL_QUERY_KEY_RE = /^(?:key|access[\s_.-]?(?:key|token|secret)|private[\s_.-]?key|session(?:[\s_.-]?(?:id|token))?|sid|token|refresh[\s_.-]?token|id[\s_.-]?token|client[\s_.-]?secret|oauth2?[\s_.-]?(?:(?:access[\s_.-]?)?token(?:[\s_.-]?secret)?|secret|verifier)|x[\s_.-]?api[\s_.-]?key|x[\s_.-]?auth[\s_.-]?(?:token|key)|api[\s_.-]?(?:key|token)|secret|password|passwd|authorization|cookie|sig|signature|auth|code|jwt|assertion|x-amz-(?:credential|signature|security-token)|x-goog-(?:credential|signature))$/iu;
const SENSITIVE_CREDENTIAL_VALUE_RE = /(?:\b(?:sk|pk)_(?:live|test)_[a-z0-9._-]{4,}\b|\bsk-proj-[a-z0-9_-]{12,}\b|\bsk-[a-z0-9_-]{12,}\b|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|\b(?:gh[pousr]_[a-z0-9]{20,}|github_pat_[a-z0-9_]{20,}|glpat-[a-z0-9_-]{20,})\b|\bxox[baprs]-[a-z0-9-]{12,}\b|\b(?:bearer|basic)\s+[a-z0-9._~+/-]{12,}=*|server_secret_[a-z0-9._-]{4,}|-----BEGIN\s+(?:[A-Z0-9-]+\s+)?PRIVATE\s+KEY-----)/iu;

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
      || containsCredentialValue(url.hostname)
      || containsCredentialValue(url.pathname)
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
  return [...params.entries()].some(([key, value]) => {
    const decodedKey = decodeAsciiUrlEscapesRepeatedly(key);
    return isSensitiveCredentialParameterName(key)
      || isSensitiveCredentialParameterName(decodedKey)
      || containsCredentialValue(value);
  });
}

function hasCredentialFragment(hash) {
  if (!hash) return false;
  const fragment = hash.slice(1);
  const decoded = decodeAsciiUrlEscapesRepeatedly(fragment);
  if (containsCredentialValue(fragment) || containsCredentialValue(decoded)) return true;
  return decoded.split(/[?&]/u).some((entry) => {
    const separator = entry.indexOf('=');
    if (separator < 0) return false;
    return isSensitiveCredentialParameterName(entry.slice(0, separator));
  });
}

function containsCredentialValue(value) {
  return SENSITIVE_CREDENTIAL_VALUE_RE.test(String(value ?? ''))
    || SENSITIVE_CREDENTIAL_VALUE_RE.test(decodeAsciiUrlEscapesRepeatedly(value));
}

function decodeAsciiUrlEscapesRepeatedly(value) {
  let candidate = String(value ?? '');
  for (let pass = 0; pass <= candidate.length; pass += 1) {
    const decoded = decodeAsciiUrlEscapes(candidate);
    if (decoded === candidate) return candidate;
    candidate = decoded;
  }
  return candidate;
}

function decodeAsciiUrlEscapes(value) {
  return String(value).replace(/%([0-9a-f]{2})/giu, (match, hex) => {
    const code = Number.parseInt(hex, 16);
    return code <= 0x7f ? String.fromCharCode(code) : match;
  });
}

export function isPublicDocumentationUrl(value) {
  return Boolean(normalizePublicDocumentationUrl(value));
}
