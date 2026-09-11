interface RefundPaymentMethodInfo {
  channelCode?: null | string;
  paymentMethodType?: null | string;
  remoteInvoiceVo?: unknown;
  remoteSubscriptionVo?: unknown;
}

function isSubscriptionOrder(info: RefundPaymentMethodInfo) {
  return Boolean(info.remoteInvoiceVo || info.remoteSubscriptionVo);
}

function isBharatOrder(info: RefundPaymentMethodInfo) {
  return info.channelCode?.toLowerCase() === 'bharat';
}

export function isUpiSubscriptionOrder(info?: null | RefundPaymentMethodInfo) {
  return Boolean(
    info &&
      info.paymentMethodType === 'UPI' &&
      isSubscriptionOrder(info) &&
      isBharatOrder(info),
  );
}

export function isRefundAllowedByPaymentMethod(
  info?: null | RefundPaymentMethodInfo,
) {
  if (!info) {
    return false;
  }

  if (info.paymentMethodType !== 'UPI' || isSubscriptionOrder(info)) {
    return true;
  }

  return !isBharatOrder(info);
}
