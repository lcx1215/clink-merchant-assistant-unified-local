import type { TenantBalanceResponse } from '#/api/payout/model';

import { ref } from 'vue';

import { formatCurrencyAmount } from '#/utils/currency';

export function usePayoutLimit() {
  /** 是否允许提现(显示)  */
  const enablePayout = ref(false);

  const amountLimit = ref({
    max: 0,
    min: 0,
    enable: true,
    availableBalance: 0,
  });

  const availableCashAmount = ref('');

  /**
   * 返回是否可以进行提现
   */
  function setupAmountLimit(resp: TenantBalanceResponse) {
    amountLimit.value.max = resp.maximumAmount;
    amountLimit.value.min = resp.minimumAmount;
    amountLimit.value.enable = true;
    amountLimit.value.availableBalance = resp.totalAvailableBalance;

    // 输入框占位符 显示可提现余额
    availableCashAmount.value = `${formatCurrencyAmount(amountLimit.value.availableBalance, 'USD')} USD`;

    // 是否允许提现
    enablePayout.value = true;
  }

  return {
    setupAmountLimit,
    enablePayout,
    amountLimit,
    availableCashAmount,
  };
}
