export function createLinkedAbortScope({
  signal,
  timeoutMs,
  timeoutCode = 'operation_timeout'
} = {}) {
  const controller = new AbortController();
  let timer = null;
  const forwardAbort = () => {
    if (!controller.signal.aborted) {
      controller.abort(abortReason(signal));
    }
  };

  if (signal?.aborted) {
    forwardAbort();
  } else {
    signal?.addEventListener?.('abort', forwardAbort, { once: true });
  }
  if (Number(timeoutMs) > 0) {
    timer = setTimeout(() => {
      if (controller.signal.aborted) return;
      const error = new Error(timeoutCode);
      error.name = 'AbortError';
      error.code = timeoutCode;
      controller.abort(error);
    }, Number(timeoutMs));
  }

  return {
    signal: controller.signal,
    close() {
      if (timer) clearTimeout(timer);
      timer = null;
      signal?.removeEventListener?.('abort', forwardAbort);
    }
  };
}

export function abortReason(signal, fallbackCode = 'request_cancelled') {
  if (signal?.reason instanceof Error) return signal.reason;
  const error = new Error(fallbackCode);
  error.name = 'AbortError';
  error.code = fallbackCode;
  return error;
}

export function isRequestAbort(error, signal) {
  if (signal?.aborted) return true;
  return ['request_cancelled', 'client_disconnected'].includes(String(error?.code || ''));
}

export function withOptionalAbortSignal(value, signal) {
  if (!signal) return value;
  return {
    ...value,
    signal
  };
}
