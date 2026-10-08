export function createSseWriter({
  res,
  requestId = null,
  signal,
  backpressureEnabled = false,
  onBackpressure,
  maxLength = 96,
  flushDelayMs = 250
} = {}) {
  let bufferedChars = [];
  let timer = null;
  let closed = false;
  let tail = Promise.resolve();

  function enqueue(task) {
    if (closed) return Promise.resolve(false);
    const operation = tail.then(task);
    tail = operation.catch(() => null);
    return operation;
  }

  function writeEvent(eventName, value) {
    return enqueue(() => writeRawSseEvent({
      backpressureEnabled,
      eventName,
      onBackpressure,
      res,
      signal,
      value
    }));
  }

  function enqueueDelta(value) {
    if (!value) return Promise.resolve(false);
    return writeEvent('delta', {
      schema_version: 'assistant.query_stream_delta.v1',
      request_id: requestId,
      delta: value
    });
  }

  function flushFullChunks() {
    let pending = tail;
    while (bufferedChars.length >= maxLength) {
      pending = enqueueDelta(bufferedChars.splice(0, maxLength).join(''));
    }
    return pending;
  }

  function scheduleFlush() {
    if (timer || bufferedChars.length === 0 || closed) return;
    timer = setTimeout(() => {
      timer = null;
      flush().catch(() => null);
    }, flushDelayMs);
    timer.unref?.();
  }

  function pushDelta(value) {
    if (closed || signal?.aborted || res?.destroyed || res?.writableEnded) {
      return signal?.aborted
        ? Promise.reject(abortReason(signal))
        : Promise.resolve(false);
    }
    bufferedChars.push(...Array.from(String(value || '')));
    const pending = flushFullChunks();
    scheduleFlush();
    return pending;
  }

  async function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    flushFullChunks();
    if (bufferedChars.length > 0) {
      enqueueDelta(bufferedChars.join(''));
      bufferedChars = [];
    }
    await tail;
  }

  function close() {
    closed = true;
    if (timer) clearTimeout(timer);
    timer = null;
    bufferedChars = [];
  }

  return {
    close,
    flush,
    pushDelta,
    writeEvent
  };
}

async function writeRawSseEvent({
  backpressureEnabled,
  eventName,
  onBackpressure,
  res,
  signal,
  value
}) {
  if (signal?.aborted) throw abortReason(signal);
  if (res?.destroyed || res?.writableEnded) return false;
  const accepted = res.write(`event: ${eventName}\ndata: ${JSON.stringify(value)}\n\n`);
  if (!backpressureEnabled || accepted !== false) return accepted;
  onBackpressure?.();
  await waitForDrain({ res, signal });
  return true;
}

function waitForDrain({ res, signal }) {
  if (signal?.aborted) return Promise.reject(abortReason(signal));
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      res?.off?.('drain', handleDrain);
      res?.off?.('close', handleClose);
      signal?.removeEventListener?.('abort', handleAbort);
    };
    const finish = (callback, value) => {
      cleanup();
      callback(value);
    };
    const handleDrain = () => finish(resolve);
    const handleClose = () => finish(reject, clientDisconnectedError());
    const handleAbort = () => finish(reject, abortReason(signal));

    res?.once?.('drain', handleDrain);
    res?.once?.('close', handleClose);
    signal?.addEventListener?.('abort', handleAbort, { once: true });
  });
}

function abortReason(signal) {
  return signal?.reason instanceof Error
    ? signal.reason
    : clientDisconnectedError();
}

function clientDisconnectedError() {
  const error = new Error('client_disconnected');
  error.name = 'AbortError';
  error.code = 'client_disconnected';
  return error;
}
