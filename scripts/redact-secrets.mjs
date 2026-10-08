export function redactSecrets(value) {
  return redactYamlBlockScalars(String(value || ''))
    .replace(
      /-----BEGIN\s+(?:[A-Z0-9-]+\s+)?PRIVATE KEY-----[\s\S]*?-----END\s+(?:[A-Z0-9-]+\s+)?PRIVATE KEY-----/giu,
      '[redacted private key]'
    )
    .replace(
      /(^[ \t]*|[,{][ \t]*)(["']?(?:authorization|proxy-authorization)["']?)([ \t]*[:=][ \t]*)("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[^\r\n]*)/gimu,
      (_match, boundary, key, separator, value = '') => {
        const quote = value[0];
        const quoted = ['"', "'", '`'].includes(quote) && value.endsWith(quote);
        return `${boundary}${key}${separator}${quoted ? `${quote}[redacted]${quote}` : '[redacted]'}`;
      }
    )
    .replace(
      /(["']?\b(?:authorization|proxy-authorization)["']?\s*[:=]\s*)(["']?)(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*(["']?)/giu,
      '$1$2[redacted]$3'
    )
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/giu, '$1 [redacted]')
    .replace(
      /(["']?\b[A-Za-z0-9_-]*(?:api[_-]?key|secret|token|password|authorization|cookie|credential|otp|private[_-]?key|signing[_-]?key)[A-Za-z0-9_-]*["']?\s*[:=]\s*)(?:(["'`])(?:\\.|(?!\2)[\s\S])*?\2|([^\s,;]+))/giu,
      (_match, prefix, quote) => `${prefix}${quote || ''}[redacted]${quote || ''}`
    )
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}\b/giu, '[redacted GitHub token]')
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,255}\b/giu, '[redacted GitHub token]')
    .replace(/\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9_-]{12,}\b/giu, '[redacted provider key]')
    .replace(/\bhttps?:\/\/[^\s/:@]+:[^\s/@]{4,}@[^ \s/]+/giu, '[redacted credential URL]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, 'sk-[redacted]')
    .replace(/(?:AKIA|ASIA)[A-Z0-9]{16}/g, '[redacted-aws-key]');
}

function redactYamlBlockScalars(value) {
  const lines = value.match(/[^\n]*\n|[^\n]+$/gu) || [];
  const output = [];
  let blockIndent = null;

  for (const line of lines) {
    if (blockIndent !== null) {
      const content = line.replace(/\r?\n$/u, '');
      if (!content.trim()) continue;
      const indent = content.match(/^[ \t]*/u)?.[0].length || 0;
      if (indent > blockIndent) continue;
      blockIndent = null;
    }

    const header = line.match(/^([ \t]*)(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^:#\r\n]+?))\s*:\s*[|>](?:[+-]?\d?|\d?[+-]?)?\s*(?:#.*)?(\r?\n)?$/u);
    if (!header) {
      output.push(line);
      continue;
    }

    const key = String(header[2] || header[3] || header[4] || '').trim();
    if (!/(?:secret|token|password|passwd|authorization|cookie|api[_-]?key|credential|otp|private[_-]?key|signing[_-]?key)/iu.test(key)) {
      output.push(line);
      continue;
    }

    const keyPrefix = header[2] !== undefined
      ? `"${header[2]}"`
      : header[3] !== undefined
        ? `'${header[3]}'`
        : String(header[4] || '').trimEnd();
    output.push(`${header[1]}${keyPrefix}: [redacted]${header[5] || ''}`);
    blockIndent = header[1].length;
  }

  return output.join('');
}
