export function redactSecrets(value) {
  return String(value || '')
    .replace(
      /(["']?\b(?:authorization|proxy-authorization)["']?\s*[:=]\s*)(["']?)(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*(["']?)/giu,
      '$1$2[redacted]$3'
    )
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/giu, '$1 [redacted]')
    .replace(/(api[_-]?key|secret|token|password|authorization|cookie)(\s*[:=]\s*)["'`]?[^"'`\s,;]+/giu, '$1$2[redacted]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, 'sk-[redacted]')
    .replace(/(?:AKIA|ASIA)[A-Z0-9]{16}/g, '[redacted-aws-key]');
}
