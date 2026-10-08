import {
  advanceRunContext,
  recordRunIo,
  recordRunIoDetail
} from './runContext.mjs';

export function createWorkflowIoTracker({
  runContext,
  ioLogger,
  onStep,
  now = Date.now
} = {}) {
  let context = runContext;

  function current() {
    return context;
  }

  function replace(nextContext) {
    context = nextContext;
    return context;
  }

  function emitStep(status = 'ok') {
    onStep?.(context, status);
    return context;
  }

  function advance(nextState, status = 'ok') {
    context = advanceRunContext(context, nextState, { now });
    return emitStep(status);
  }

  function count(key, amount = 1) {
    context = recordRunIo(context, key, amount);
    return context;
  }

  function record(operation, detail = {}) {
    const nextContext = recordRunIoDetail(context, operation, detail);
    context = nextContext;
    const recorded = context?.io_detail?.operations?.[operation];
    if (recorded && typeof ioLogger === 'function') {
      ioLogger(JSON.stringify({
        event: 'assistant_run_io',
        request_id: String(context.request_id || ''),
        operation,
        ...recorded
      }));
    }
    return context;
  }

  async function run(operation, task, {
    attempts = 1,
    statusForResult,
    reasonForResult
  } = {}) {
    const started = now();
    try {
      const value = await task();
      const status = statusForResult?.(value) || 'ok';
      record(operation, {
        status,
        attempts,
        latencyMs: elapsed(started, now),
        reason: reasonForResult?.(value) || ''
      });
      return value;
    } catch (error) {
      record(operation, {
        status: isAbortError(error) ? 'cancelled' : 'error',
        attempts,
        latencyMs: elapsed(started, now),
        reason: safeErrorReason(error)
      });
      error.runContext = context;
      throw error;
    }
  }

  return {
    advance,
    count,
    current,
    emitStep,
    record,
    replace,
    run
  };
}

function elapsed(started, now) {
  return Math.max(0, Number(now()) - Number(started || 0));
}

function isAbortError(error) {
  return error?.name === 'AbortError'
    || ['request_cancelled', 'client_disconnected'].includes(String(error?.code || ''));
}

function safeErrorReason(error) {
  return String(error?.code || error?.name || 'operation_failed');
}
