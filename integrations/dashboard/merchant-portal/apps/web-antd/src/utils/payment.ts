import { h } from 'vue';

import AmexIcon from '#/assets/card/amex.svg';
import CabalIcon from '#/assets/card/cabal.webp';
import DeafaultCardIcon from '#/assets/card/card.svg';
import CarnetIcon from '#/assets/card/carnet.png';
import CBIcon from '#/assets/card/cb.png';
import DinersIcon from '#/assets/card/diners.svg';
import DiscoverIcon from '#/assets/card/discover.svg';
import EFTPOSIcon from '#/assets/card/eftpos.svg';
import EloIcon from '#/assets/card/elo.svg';
import GirocardIcon from '#/assets/card/girocard.webp';
import HiperIcon from '#/assets/card/hiper.svg';
import HipercardIcon from '#/assets/card/hipercard.svg';
import InteracIcon from '#/assets/card/interac.svg';
import JCBIcon from '#/assets/card/jcb.svg';
import MadaIcon from '#/assets/card/mada.svg';
import MaestroIcon from '#/assets/card/maestro.svg';
import MastercardIcon from '#/assets/card/master.svg';
import MirIcon from '#/assets/card/mir.svg';
import NaranjaIcon from '#/assets/card/naranja.svg';
import RuPayIcon from '#/assets/card/rupay.svg';
import TroyIcon from '#/assets/card/troy.webp';
import VisaIcon from '#/assets/card/visa.svg';
import UnionPayIcon from '#/assets/payment/union-pay.png';

// 默认的class
const defaultClass =
  'w-6 h-4 pointer-events-none box-border border rounded-[2px]';

/**
 * key全部用大写来表示 跟字典value对应(转大写)
 */
const paymentIcons = {
  VISA: h('img', { src: VisaIcon, class: defaultClass }),
  MASTERCARD: h('img', { src: MastercardIcon, class: defaultClass }),
  'UNION PAY': h('img', { src: UnionPayIcon, class: defaultClass }),
  UNIONPAY: h('img', { src: UnionPayIcon, class: defaultClass }),
  JCB: h('img', { src: JCBIcon, class: defaultClass }),
  'DINERS CLUB': h('img', { src: DinersIcon, class: defaultClass }),
  // 后续添加的
  DINERS: h('img', { src: DinersIcon, class: defaultClass }),
  DISCOVER: h('img', { src: DiscoverIcon, class: defaultClass }),
  AMEX: h('img', { src: AmexIcon, class: defaultClass }),
  /**
   * 后续新加的
   * @see https://clinkpay.feishu.cn/wiki/SiytwBDlOiVSzFkozlbcy0eIncg
   */
  RUPAY: h('img', { src: RuPayIcon, class: defaultClass }),
  HIPERCARD: h('img', { src: HipercardIcon, class: defaultClass }),
  MAESTRO: h('img', { src: MaestroIcon, class: defaultClass }),
  ELO: h('img', { src: EloIcon, class: defaultClass }),
  CB: h('img', { src: CBIcon, class: defaultClass }),
  VPAY: h('img', { src: VisaIcon, class: defaultClass }),
  INTERAC: h('img', { src: InteracIcon, class: defaultClass }),
  EFTPOS: h('img', { src: EFTPOSIcon, class: defaultClass }),
  MIR: h('img', { src: MirIcon, class: defaultClass }),
  CABAL: h('img', { src: CabalIcon, class: defaultClass }),
  CARNET: h('img', { src: CarnetIcon, class: defaultClass }),
  GIROCARD: h('img', { src: GirocardIcon, class: defaultClass }),
  HIPER: h('img', { src: HiperIcon, class: defaultClass }),
  MADA: h('img', { src: MadaIcon, class: defaultClass }),
  NARANJA: h('img', { src: NaranjaIcon, class: defaultClass }),
  TROY: h('img', { src: TroyIcon, class: defaultClass }),
  // 默认
  default: h('img', { src: DeafaultCardIcon, class: defaultClass }),
};

/**
 * 找到对应的支付图标 否则返回默认图标
 * @param dictValue 字典值
 * @returns 图标 需要用component is渲染
 */
export function paymentIcon(dictValue: number | string) {
  // 全部转换为大写比较 兼容性更强
  const found = Object.keys(paymentIcons).find((item) => {
    return (
      String(item ?? '').toUpperCase() === String(dictValue ?? '').toUpperCase()
    );
  });
  if (!found) {
    return paymentIcons.default;
  }
  // 转换为大写作为key
  const iconKey = String(found ?? '').toUpperCase();
  return (
    paymentIcons[iconKey as keyof typeof paymentIcons] ?? paymentIcons.default
  );
}
