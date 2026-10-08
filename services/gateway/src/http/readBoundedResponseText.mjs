export async function readBoundedResponseText(response, maxBytes) {
  const limit = Number(maxBytes);
  if (!Number.isSafeInteger(limit) || limit <= 0) {
    throw new TypeError('response_body_limit_must_be_positive');
  }

  const contentLength = Number(response?.headers?.get?.('content-length'));
  if (Number.isFinite(contentLength) && contentLength > limit) {
    try {
      if (typeof response?.body?.cancel === 'function') {
        await response.body.cancel();
      }
    } catch {
      // The size limit is authoritative even if the peer has already closed.
    }
    throw responseBodyTooLarge();
  }

  if (!response?.body) return '';
  if (typeof response.body.getReader !== 'function') {
    throw new TypeError('response_body_stream_unavailable');
  }

  const reader = response.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > limit) {
        await reader.cancel().catch(() => {});
        throw responseBodyTooLarge();
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks, totalBytes).toString('utf8');
}

function responseBodyTooLarge() {
  const error = new Error('response_body_too_large');
  error.code = 'response_body_too_large';
  return error;
}
