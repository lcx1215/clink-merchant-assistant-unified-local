export function createRequestAbortContext({
  enabled = false,
  req,
  res,
  onAbort
} = {}) {
  if (!enabled) {
    return {
      signal: undefined,
      close() {}
    };
  }

  const controller = new AbortController();
  const abort = () => {
    if (controller.signal.aborted) return;
    const reason = clientDisconnectedError();
    controller.abort(reason);
    onAbort?.(reason);
  };
  const handleRequestClose = () => {
    if (req?.aborted) abort();
  };
  const handleResponseClose = () => {
    if (!res?.writableEnded) abort();
  };

  req?.once?.('aborted', abort);
  req?.once?.('close', handleRequestClose);
  res?.once?.('close', handleResponseClose);

  return {
    signal: controller.signal,
    close() {
      req?.off?.('aborted', abort);
      req?.off?.('close', handleRequestClose);
      res?.off?.('close', handleResponseClose);
    }
  };
}

function clientDisconnectedError() {
  const error = new Error('client_disconnected');
  error.name = 'AbortError';
  error.code = 'client_disconnected';
  return error;
}
