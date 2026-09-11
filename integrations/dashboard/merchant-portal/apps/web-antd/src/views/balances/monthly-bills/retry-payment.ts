import type { BillingInvoiceStatus } from '#/api/system/balance/billing/model';

export interface RetryPaymentFeedback {
  messageKey:
    | 'balance.monthlyBills.toast.retryFailed'
    | 'balance.monthlyBills.toast.retryPending'
    | 'balance.monthlyBills.toast.retrySuccess';
  type: 'error' | 'info' | 'success';
}

const retryPaymentFeedbackMap = {
  0: {
    messageKey: 'balance.monthlyBills.toast.retryPending',
    type: 'info',
  },
  2: {
    messageKey: 'balance.monthlyBills.toast.retrySuccess',
    type: 'success',
  },
  3: {
    messageKey: 'balance.monthlyBills.toast.retryFailed',
    type: 'error',
  },
} as const satisfies Record<BillingInvoiceStatus, RetryPaymentFeedback>;

export function getRetryPaymentFeedback(status: BillingInvoiceStatus) {
  return retryPaymentFeedbackMap[status];
}
