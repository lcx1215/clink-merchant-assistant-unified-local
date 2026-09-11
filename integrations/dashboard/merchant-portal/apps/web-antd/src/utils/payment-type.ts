import alipaySvg from '#/assets/payment-type/alipay.svg';
import amazoneSvg from '#/assets/payment-type/amazon.svg';
import applePaySvg from '#/assets/payment-type/applepay.svg';
import cashAppSvg from '#/assets/payment-type/cashapp.svg';
import cryptoCurrencySvg from '#/assets/payment-type/crypto-currency.svg';
import gcashSvg from '#/assets/payment-type/gcash.svg';
import googlePaySvg from '#/assets/payment-type/google-pay.svg';
import kakaoPng from '#/assets/payment-type/kakao.png';
import stripeLinkPay from '#/assets/payment-type/live.png';
import paypalSvg from '#/assets/payment-type/paypal.svg';
import pixSvg from '#/assets/payment-type/pix.svg';
import promptPay from '#/assets/payment-type/prompt-pay.png';
import qrisSvg from '#/assets/payment-type/qris.svg';
import touchNGo from '#/assets/payment-type/touch-n-go.svg';
import upiSvg from '#/assets/payment-type/upi-with-text.svg';
import wechatSvg from '#/assets/payment-type/wechat.svg';

/**
 * 定义一个 支付方式 -> 对应图标 的映射option
 */
const paymentImageOptions = [
  { img: kakaoPng, name: 'Kakao Pay', value: 'KAKAO' },
  { img: cashAppSvg, name: 'Cash App Pay', value: 'CASHAPP' },
  {
    img: wechatSvg,
    name: 'Wechat Pay',
    value: 'WECHAT',
    i18nKey: 'payment-method.wechat',
  },
  {
    img: alipaySvg,
    name: 'Alipay',
    value: 'ALIPAY',
    i18nKey: 'payment-method.alipay',
  },
  { img: applePaySvg, name: 'Apple Pay', value: 'APPLEPAY' },
  { img: amazoneSvg, name: 'Amazon Pay', value: 'AMAZONPAY' },
  { img: stripeLinkPay, name: 'LINK', value: 'LINK' },
  {
    img: cryptoCurrencySvg,
    name: 'Crypto Currency',
    value: 'CRYPTO',
    i18nKey: 'payment-method.cryptoCurrency',
  },
  { img: upiSvg, name: 'UPI', value: 'UPI' },
  { img: pixSvg, name: 'Pix', value: 'PIX' },
  { img: paypalSvg, name: 'PayPal', value: 'PAYPAL' },
  { img: googlePaySvg, name: 'Google Pay', value: 'GOOGLEPAY' },
  { img: qrisSvg, name: 'QRIS', value: 'QRIS' },
  { img: gcashSvg, name: 'GCash', value: 'GCASH' },
  { img: promptPay, name: 'Prompt Pay', value: 'PROMPTPAY' },
  { img: touchNGo, name: 'Touch N Go', value: 'TNG' },
];

/**
 * 获取对应支付方式的name和图标
 * @param paymentType 支付方式
 * @returns option
 */
export function getPaymentType(paymentType: string) {
  return paymentImageOptions.find((item) => item.value === paymentType);
}

// 第三方支付方式 但是需要展示为卡
export const displayWithCardThirdPartList = ['APPLEPAY', 'GOOGLEPAY'];
