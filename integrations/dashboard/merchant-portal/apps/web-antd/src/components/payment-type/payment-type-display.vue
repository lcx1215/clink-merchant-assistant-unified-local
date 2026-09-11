<script lang="tsx">
import { computed, defineComponent, h } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { paymentIcon } from '#/utils/payment';
import {
  displayWithCardThirdPartList,
  getPaymentType,
} from '#/utils/payment-type';

export default defineComponent({
  name: 'PaymentTypeDisplay',
  props: {
    cardScheme: {
      type: String,
      default: '',
    },
    cardLastFour: {
      type: String,
      default: '',
    },
    paymentMethodType: {
      type: String,
      required: true,
    },
    titleClass: {
      type: String,
      default: '',
    },
  },
  render() {
    const { cardScheme, cardLastFour, paymentMethodType, titleClass } =
      this.$props;

    /**
     * 需要按卡类型展示的第三方支付方式
     * 包括 APPLEPAY 和 GOOGLEPAY & 有卡后四
     */
    const needShowCard = computed(() => {
      return (
        (displayWithCardThirdPartList.includes(paymentMethodType) &&
          !!cardLastFour) ||
        paymentMethodType === 'CARD'
      );
    });

    // 非卡 判断是否为第三方支付
    const type = getPaymentType(paymentMethodType);

    // 为卡支付 显示卡
    if (needShowCard.value) {
      return (
        <div class="flex items-center gap-1.5">
          {/* 显示来源 apple/google */}
          {paymentMethodType !== 'CARD' && type && (
            <img class={cn('size-4')} src={type.img} />
          )}
          {h(paymentIcon(cardScheme), {
            class: '!h-4 !w-6',
          })}
          <div>∗∗∗∗</div>
          {cardLastFour}
        </div>
      );
    }

    if (!type) {
      return '-';
    }

    return (
      <div class={cn('flex items-center gap-1')}>
        <div class={cn('h-4 w-6', 'flex justify-center')}>
          <img class={cn('size-4')} src={type.img} />
        </div>
        <span class={titleClass}>
          {type.i18nKey ? $t(type.i18nKey) : type.name}
        </span>
      </div>
    );
  },
});
</script>
