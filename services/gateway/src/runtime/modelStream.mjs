export function createStructuredReplyDeltaExtractor(onDelta) {
  let rawText = '';
  let emittedReply = '';

  return {
    async push(value) {
      rawText += String(value || '');
      const reply = extractPartialJsonStringProperty(rawText, 'reply');
      if (!reply.startsWith(emittedReply)) return;

      const delta = reply.slice(emittedReply.length);
      if (!delta) return;

      emittedReply = reply;
      if (typeof onDelta === 'function') {
        await onDelta(delta);
      }
    },
    reply() {
      return emittedReply;
    }
  };
}

function extractPartialJsonStringProperty(value, propertyName) {
  const text = String(value || '');
  const propertyPattern = new RegExp(`"${escapeRegExp(propertyName)}"\\s*:\\s*"`, 'g');
  const match = propertyPattern.exec(text);
  if (!match) return '';
  return decodePartialJsonString(text, match.index + match[0].length);
}

function decodePartialJsonString(text, start) {
  let decoded = '';

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') break;
    if (char !== '\\') {
      decoded += char;
      continue;
    }

    if (index + 1 >= text.length) break;
    const escape = text[index + 1];
    const simpleEscape = {
      '"': '"',
      '\\': '\\',
      '/': '/',
      b: '\b',
      f: '\f',
      n: '\n',
      r: '\r',
      t: '\t'
    }[escape];
    if (simpleEscape !== undefined) {
      decoded += simpleEscape;
      index += 1;
      continue;
    }

    if (escape !== 'u') {
      break;
    }

    const firstHex = text.slice(index + 2, index + 6);
    if (!/^[0-9a-f]{4}$/i.test(firstHex)) break;
    const firstCode = Number.parseInt(firstHex, 16);

    if (firstCode >= 0xd800 && firstCode <= 0xdbff) {
      const secondEscape = text.slice(index + 6, index + 8);
      const secondHex = text.slice(index + 8, index + 12);
      if (secondEscape !== '\\u' || !/^[0-9a-f]{4}$/i.test(secondHex)) break;
      const secondCode = Number.parseInt(secondHex, 16);
      if (secondCode < 0xdc00 || secondCode > 0xdfff) break;
      decoded += String.fromCodePoint(
        ((firstCode - 0xd800) * 0x400) + (secondCode - 0xdc00) + 0x10000
      );
      index += 11;
      continue;
    }

    decoded += String.fromCharCode(firstCode);
    index += 5;
  }

  return decoded;
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
