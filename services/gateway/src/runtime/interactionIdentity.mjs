export function interactionEndpointDomain(endpoint = '') {
  const normalized = String(endpoint || '').trim().replace(/\/+$/u, '');
  return normalized.replace(/\/assistant\/query-stream$/iu, '/assistant/query');
}
