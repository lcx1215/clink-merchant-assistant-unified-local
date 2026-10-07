export function redactSecrets(value) {
  return String(value || '')
    .replace(
      /-----BEGIN\s+(?:[A-Z0-9-]+\s+)?PRIVATE KEY-----[\s\S]*?-----END\s+(?:[A-Z0-9-]+\s+)?PRIVATE KEY-----/giu,
      '[redacted private key]'
    )
    .replace(
      /(["']?\b(?:authorization|proxy-authorization)["']?\s*[:=]\s*)(["']?)(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*(["']?)/giu,
      '$1$2[redacted]$3'
    )
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/giu, '$1 [redacted]')
    .replace(
      /(["']?\b(?:api[_-]?key|secret|token|password|authorization|cookie)["']?\s*[:=]\s*)(?:(["'`])(?:\\.|(?!\2)[^\r\n])*\2|([^\s,;]+))/giu,
      (_match, prefix, quote) => `${prefix}${quote || ''}[redacted]${quote || ''}`
    )
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, 'sk-[redacted]')
    .replace(/(?:AKIA|ASIA)[A-Z0-9]{16}/g, '[redacted-aws-key]');
}
