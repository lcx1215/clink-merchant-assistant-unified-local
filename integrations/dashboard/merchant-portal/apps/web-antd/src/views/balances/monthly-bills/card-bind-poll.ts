export const EXEC_STATUS = {
  CREATED: 0,
  SUCCESS: 1,
  PENDING: 2,
  FAIL: 3,
  CLOSE: 4,
  NEXT_ACTION: 5,
  CANCELED: 6,
} as const;

export type BindResult = 'canceled' | 'failed' | 'pending' | 'success';

interface PollBindResultOptions {
  intervalMs?: number;
  /** 不传表示持续轮询，直到终态或 signal 取消。 */
  maxAttempts?: number;
  refresh: () => Promise<null | number>;
  signal?: AbortSignal;
}

const PENDING_STATUS = new Set<null | number>([
  EXEC_STATUS.CREATED,
  EXEC_STATUS.NEXT_ACTION,
  EXEC_STATUS.PENDING,
  null,
]);

const FAILED_STATUS = new Set<number>([
  EXEC_STATUS.CANCELED,
  EXEC_STATUS.CLOSE,
  EXEC_STATUS.FAIL,
]);

const MAX_CONSECUTIVE_REFRESH_ERRORS = 3;

export function requirePaymentExecutionId(
  paymentExecutionId: null | string | undefined,
) {
  if (!paymentExecutionId?.trim()) {
    throw new Error(
      'Missing paymentExecutionId from add billing card response',
    );
  }
  return paymentExecutionId;
}

function waitForNextAttempt(delayMs: number, signal?: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }

    const handleAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', handleAbort);
      resolve(true);
    }, delayMs);

    signal?.addEventListener('abort', handleAbort, { once: true });
  });
}

/**
 * 轮询绑卡执行单。普通绑卡传 maxAttempts；3DS 不传上限，由终态或用户取消结束。
 */
export async function pollBindResult({
  intervalMs = 2000,
  maxAttempts,
  refresh,
  signal,
}: PollBindResultOptions): Promise<BindResult> {
  let consecutiveRefreshErrors = 0;

  for (let attempts = 0; ; attempts += 1) {
    if (maxAttempts !== undefined && attempts >= maxAttempts) {
      return 'pending';
    }
    if (signal?.aborted) {
      return 'canceled';
    }

    let status: null | number;
    try {
      status = await refresh();
      consecutiveRefreshErrors = 0;
    } catch {
      if (signal?.aborted) {
        return 'canceled';
      }

      consecutiveRefreshErrors += 1;
      if (consecutiveRefreshErrors >= MAX_CONSECUTIVE_REFRESH_ERRORS) {
        return 'pending';
      }
      if (maxAttempts !== undefined && attempts + 1 >= maxAttempts) {
        return 'pending';
      }

      const shouldContinue = await waitForNextAttempt(intervalMs, signal);
      if (!shouldContinue) {
        return 'canceled';
      }
      continue;
    }

    if (signal?.aborted) {
      return 'canceled';
    }
    if (status === EXEC_STATUS.SUCCESS) {
      return 'success';
    }
    if (status !== null && FAILED_STATUS.has(status)) {
      return 'failed';
    }
    if (!PENDING_STATUS.has(status)) {
      return 'failed';
    }
    if (maxAttempts !== undefined && attempts + 1 >= maxAttempts) {
      return 'pending';
    }

    const shouldContinue = await waitForNextAttempt(intervalMs, signal);
    if (!shouldContinue) {
      return 'canceled';
    }
  }
}
