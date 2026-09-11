const PUBLIC_DOCS_HOST = 'docs.clinkbill.com';

export function normalizePublicClinkDocsUrl(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 300) return '';

  try {
    const url = new URL(raw);
    if (
      url.protocol !== 'https:'
      || url.hostname.toLowerCase() !== PUBLIC_DOCS_HOST
      || url.username
      || url.password
    ) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function isPublicClinkDocsUrl(value) {
  return Boolean(normalizePublicClinkDocsUrl(value));
}
