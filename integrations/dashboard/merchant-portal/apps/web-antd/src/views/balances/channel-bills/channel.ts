export interface ChannelMeta {
  code: string;
  label: string;
  /** 渠道胶囊 CSS class，见 styles.scss */
  cssClass: string;
}

export const CHANNEL_LIST: ChannelMeta[] = [
  { code: 'stripe', label: 'Stripe', cssClass: 'ch-stripe' },
  { code: 'adyen', label: 'Adyen', cssClass: 'ch-adyen' },
  { code: 'airwallex', label: 'Airwallex', cssClass: 'ch-airwallex' },
  { code: 'paypal', label: 'PayPal', cssClass: 'ch-paypal' },
  { code: 'checkout', label: 'Checkout', cssClass: 'ch-checkout' },
  { code: 'upi', label: 'UPI', cssClass: 'ch-upi' },
  { code: 'cil', label: 'CIL', cssClass: 'ch-cil' },
];

const CHANNEL_MAP = new Map(CHANNEL_LIST.map((c) => [c.code, c]));

export function getChannelMeta(code: string): ChannelMeta | undefined {
  return CHANNEL_MAP.get(code);
}

export function channelSelectOptions() {
  return CHANNEL_LIST.map((c) => ({ label: c.label, value: c.code }));
}
