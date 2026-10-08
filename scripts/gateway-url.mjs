import { isSecureEndpoint } from '../services/gateway/src/security/secureEndpoint.mjs';

export function normalizeGatewayBaseUrl(value) {
  let url;
  try {
    url = new URL(String(value || ''));
  } catch {
    throw new Error('Gateway base URL is invalid');
  }
  if (!isSecureEndpoint(url.toString())) {
    throw new Error('Gateway base URL must use HTTPS, except loopback HTTP, and contain no credentials, query, or fragment');
  }
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url;
}
