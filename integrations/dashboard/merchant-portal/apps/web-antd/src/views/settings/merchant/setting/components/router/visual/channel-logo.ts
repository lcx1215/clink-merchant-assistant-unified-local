import adyenLogo from '#/assets/channel-code/adyen.png';
import airwallexLogo from '#/assets/channel-code/airwallex.png';
import antomLogo from '#/assets/channel-code/antom.png';
import bharatLogo from '#/assets/channel-code/bharat.png';
import checkoutLogo from '#/assets/channel-code/checkout.png';
import cilLogo from '#/assets/channel-code/cil.png';
import ebanxLogo from '#/assets/channel-code/ebanx.png';
import paycoolsLogo from '#/assets/channel-code/paycools.png';
import paypalLogo from '#/assets/channel-code/paypal.jpg';
import stripeLogo from '#/assets/channel-code/stripe.png';

export type ChannelLogoKey =
  | 'adyen'
  | 'airwallex'
  | 'antom'
  | 'bharat'
  | 'checkout'
  | 'cil'
  | 'ebanx'
  | 'paycools'
  | 'paypal'
  | 'stripe';

export interface ChannelLogo {
  key: ChannelLogoKey;
  src: string;
  type: 'image';
}

const channelLogos: Record<ChannelLogoKey, string> = {
  adyen: adyenLogo,
  airwallex: airwallexLogo,
  antom: antomLogo,
  bharat: bharatLogo,
  checkout: checkoutLogo,
  cil: cilLogo,
  ebanx: ebanxLogo,
  paycools: paycoolsLogo,
  paypal: paypalLogo,
  stripe: stripeLogo,
};

const channelLogoMatchers: Array<{
  key: ChannelLogoKey;
  patterns: string[];
}> = [
  { key: 'airwallex', patterns: ['airwallex'] },
  { key: 'antom', patterns: ['antom'] },
  { key: 'bharat', patterns: ['bharat'] },
  { key: 'checkout', patterns: ['checkout'] },
  { key: 'cil', patterns: ['cil'] },
  { key: 'ebanx', patterns: ['ebanx'] },
  { key: 'paycools', patterns: ['paycools', 'paycool'] },
  { key: 'paypal', patterns: ['paypal', 'pay pal'] },
  { key: 'stripe', patterns: ['stripe'] },
  { key: 'adyen', patterns: ['adyen'] },
];

function normalizeChannelLogoSource(
  channelAlias?: string,
  channelCode?: string,
) {
  return `${channelAlias || ''} ${channelCode || ''}`.trim().toLowerCase();
}

export function resolveChannelLogo(
  channelAlias?: string,
  channelCode?: string,
): ChannelLogo | undefined {
  const source = normalizeChannelLogoSource(channelAlias, channelCode);
  if (!source) {
    return;
  }

  const matched = channelLogoMatchers.find((item) =>
    item.patterns.some((pattern) => source.includes(pattern)),
  );

  if (!matched) {
    return;
  }

  return {
    key: matched.key,
    src: channelLogos[matched.key],
    type: 'image',
  };
}

export function channelLogoFallbackText(
  channelAlias?: string,
  channelCode?: string,
) {
  return (channelAlias || channelCode || 'CH').slice(0, 3).toUpperCase();
}
