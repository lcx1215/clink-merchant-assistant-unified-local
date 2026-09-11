import { getPaymentType } from '#/utils/payment-type';

export type PaymentMethodLogo =
  | {
      src: string;
      type: 'image';
    }
  | {
      type: 'card';
    };

export function resolvePaymentMethodLogo(
  paymentMethodType?: string,
): PaymentMethodLogo | undefined {
  const normalizedType = paymentMethodType?.trim().toUpperCase();
  if (!normalizedType) {
    return;
  }

  if (normalizedType === 'CARD') {
    return { type: 'card' };
  }

  const paymentType = getPaymentType(normalizedType);
  if (!paymentType) {
    return;
  }

  return {
    src: paymentType.img,
    type: 'image',
  };
}
