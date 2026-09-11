import { describe, expect, it } from 'vitest';

import {
  isRefundAllowedByPaymentMethod,
  isUpiSubscriptionOrder,
} from '../refund-visibility';

describe('refund visibility', () => {
  it('hides refund for one-time UPI orders routed through bharat', () => {
    expect(
      isRefundAllowedByPaymentMethod({
        channelCode: 'bharat',
        paymentMethodType: 'UPI',
      }),
    ).toBe(false);
  });

  it('allows refund for one-time UPI orders that are not routed through bharat', () => {
    expect(
      isRefundAllowedByPaymentMethod({
        channelCode: 'other-channel',
        paymentMethodType: 'UPI',
      }),
    ).toBe(true);
  });

  it('allows refund for UPI subscription orders even when routed through bharat', () => {
    const info = {
      channelCode: 'bharat',
      paymentMethodType: 'UPI',
      remoteSubscriptionVo: {},
    };

    expect(isUpiSubscriptionOrder(info)).toBe(true);
    expect(isRefundAllowedByPaymentMethod(info)).toBe(true);
  });

  it('does not force full refund for UPI subscription orders that are not routed through bharat', () => {
    expect(
      isUpiSubscriptionOrder({
        channelCode: 'other-channel',
        paymentMethodType: 'UPI',
        remoteSubscriptionVo: {},
      }),
    ).toBe(false);
  });
});
