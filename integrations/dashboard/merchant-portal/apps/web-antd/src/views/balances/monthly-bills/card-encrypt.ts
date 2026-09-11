import type {
  BillingCardAddParams,
  RSAInfoResponseVo,
} from '#/api/system/balance/billing/model';

import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import forge from 'node-forge';

dayjs.extend(customParseFormat);

/**
 * 卡信息加密（对齐后端 wallet KmsController，与 customer-portal 同款）。
 *
 * RSAES-OAEP / SHA-256 / MGF1-SHA-1，等价 Java 的
 * `RSA/ECB/OAEPWithSHA-256AndMGF1Padding`。普通 jsencrypt 后端解不了，故用 node-forge。
 * @see https://github.com/digitalbazaar/forge#rsa
 */
function rsaEncrypt(publicKey: string, data: string) {
  const forgePublicKey = forge.pki.publicKeyFromPem(publicKey);
  // 必须先按 utf8 处理，否则中文在后端会解密失败
  const dataBuffer = forge.util.createBuffer(data, 'utf8');
  const encrypted = forgePublicKey.encrypt(dataBuffer.bytes(), 'RSA-OAEP', {
    md: forge.md.sha256.create(),
    mgf1: { md: forge.md.sha1.create() },
  });
  return btoa(encrypted);
}

/** 加卡表单明文字段（提交前加密） */
export interface CardPlainForm {
  cardNumber: string;
  cardholderName: string;
  /** 有效期，格式见 expiryFormat */
  expiry: string;
  cvv: string;
  billingAddressJson?: BillingCardAddParams['billingAddressJson'];
}

interface CardInfo {
  cardNumber: string;
  expiryMonth: string;
  expiryYear: string;
  cardholderName: string;
  timestamp: string;
  nonce: string;
}

/**
 * 组装添加卡请求：卡信息整体 RSA 加密为 encryptedData，CVV 单独 RSA 加密。
 * @param form 明文表单
 * @param publicKeyInfo public-key 接口返回的 keyName/keyVersion/publicKey
 * @param expiryFormat expiry 的解析格式，默认 MM/YY
 */
export function assembleAddCardParams(
  form: CardPlainForm,
  publicKeyInfo: RSAInfoResponseVo,
  expiryFormat = 'MM/YY',
): BillingCardAddParams {
  const { keyName, keyVersion, publicKey } = publicKeyInfo;

  let expiry = dayjs(form.expiry, expiryFormat);
  // 两位年份 "70" 会被解析成 1970，补 100 年
  if (expiry.year() < 2000) {
    expiry = expiry.add(100, 'year');
  }

  const cardInfo: CardInfo = {
    cardNumber: form.cardNumber.replace(/\s/g, ''),
    expiryMonth: expiry.format('MM'),
    expiryYear: expiry.format('YYYY'),
    cardholderName: form.cardholderName,
    timestamp: Date.now().toString(),
    nonce: crypto.randomUUID().replaceAll('-', '').slice(0, 16),
  };

  return {
    paymentInstrumentType: 'CARD',
    encryptedData: rsaEncrypt(publicKey, JSON.stringify(cardInfo)),
    cvv: rsaEncrypt(publicKey, form.cvv),
    billingAddressJson: form.billingAddressJson,
    cardholderName: form.cardholderName,
    keyName,
    keyVersion,
  };
}
