import type { AmountLimit, MerchantBalanceWithPayout } from '../model';

import { ref } from 'vue';

import BigDecimal from 'decimal.js';
import { debounce } from 'lodash-es';

import { getPayoutFee } from '#/api/payout';

export interface UsePayoutFeeOptions {
  amountLimitGetter: () => AmountLimit;
  merchantSettlementIdGetter: () => string | undefined;
  totalAmountGetter: () => MerchantBalanceWithPayout[];
  // 加disable/loading
  beforeCalculateFee?: () => void;
  afterCalculateFee?: () => void;
}

export function usePayoutFee(options: UsePayoutFeeOptions) {
  const {
    amountLimitGetter,
    merchantSettlementIdGetter,
    totalAmountGetter,
    beforeCalculateFee,
    afterCalculateFee,
  } = options;

  const fee = ref<number>(0);
  const feeLoading = ref(false);

  const handleCalculateFee = debounce(async () => {
    const merchantSettlementId = merchantSettlementIdGetter();
    // 没有选择支付方式
    if (!merchantSettlementId) {
      return;
    }
    // console.log(merchantSettlementId);

    try {
      feeLoading.value = true;
      beforeCalculateFee?.();

      // 计算总价 是否通过校验
      const temp = totalAmountGetter();
      let amountDecimal = new BigDecimal(0);
      temp.forEach((i) => {
        amountDecimal = amountDecimal.add(new BigDecimal(i.amount));
      });
      const amount = amountDecimal.toNumber();
      // 获取金额限制
      const amountLimit = amountLimitGetter();

      // Check if amount is valid number and within limits
      if (
        merchantSettlementId &&
        !Number.isNaN(amount) &&
        amount >= amountLimit.min &&
        amount <= amountLimit.max
      ) {
        const requestData = temp
          // 过滤为0的金额
          .filter((i) => i.amount > 0)
          .map((i) => ({
            merchantId: i.id,
            payoutAmount: i.amount,
          }));
        const res = await getPayoutFee({
          merchantSettlementId,
          merchantPayoutItems: requestData,
        });
        fee.value = res.payoutFee;
      } else {
        fee.value = 0;
      }
    } catch (error) {
      console.error(error);
    } finally {
      feeLoading.value = false;
      afterCalculateFee?.();
    }
  }, 500);

  return {
    fee,
    feeLoading,
    handleCalculateFee,
  };
}
