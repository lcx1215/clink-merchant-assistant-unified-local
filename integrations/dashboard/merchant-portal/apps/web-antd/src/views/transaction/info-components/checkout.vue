<script setup lang="ts">
import type { OrderInfo, PriceDataList } from '#/api/order/model';

import { computed } from 'vue';

import { cn } from '@vben/utils';

import BigDecimal from 'decimal.js';

import { Card } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';

interface Props {
  data: OrderInfo;
}

const props = defineProps<Props>();

const couponInfo = computed(() => {
  const { couponAmount, couponId, paymentCurrency, couponTerms } = props.data;
  if (!couponId) {
    return null;
  }
  return {
    amount: `${formatCurrencyAmount(
      couponAmount,
      paymentCurrency,
    )} ${paymentCurrency}`,
    id: couponId,
    terms: `${couponId} (${couponTerms})`,
  };
});

// 原价信息
const originalAmountStr = computed(() => {
  const { originalAmount, originalCurrency } = props.data;
  return `${formatCurrencyAmount(originalAmount, originalCurrency)} ${originalCurrency}`;
});

const cashAmountStr = computed(() => {
  const { cashAmount, paymentCurrency } = props.data;
  return `${formatCurrencyAmount(cashAmount, paymentCurrency)} ${paymentCurrency}`;
});

// 不需要显示的情况
const notDisplay = computed(() => {
  const { status } = props.data;
  // if (cashAmount === 0) {
  //  return true;
  // }
  // 订单为创建状态
  if (status === 0) {
    return true;
  }
  return false;
});

const withExchangeRateSubtotal = computed(() => {
  const originalCurrency = props.data.originalCurrency;
  const paymentCurrency = props.data.paymentCurrency;

  // 原始币种和支付币种相同
  if (originalCurrency === paymentCurrency) {
    return {
      same: true,
      original: originalAmountStr.value,
      payment: originalAmountStr.value,
    };
  }

  // 不同 取折扣金额和支付金额相加 得到换汇的总额
  const { couponAmount, paymentAmount, taxAmount } = props.data;
  const subCashTotal = new BigDecimal(paymentAmount ?? 0)
    // 优惠券减免  这里需要加上
    .add(new BigDecimal(couponAmount ?? 0))
    // Tax加税 这里需要减去
    .sub(new BigDecimal(taxAmount ?? 0));
  const subCashTotalStr = `${formatCurrencyAmount(
    subCashTotal.toNumber(),
    paymentCurrency,
  )} ${paymentCurrency}`;

  return {
    same: false,
    original: originalAmountStr.value,
    payment: subCashTotalStr,
  };
});

interface PriceDataListWithSubtotal extends PriceDataList {
  // 总价 格式化后
  totalAmountStr: string;
  // 单价 格式化后
  unitAmountStr: string;
}
// 多产品的逻辑
const multipleProductList = computed(() => {
  const { priceDataList } = props.data;
  if (priceDataList && priceDataList.length > 0) {
    return priceDataList.map((item) => {
      const total = BigDecimal(item.unitAmount ?? 0);
      const count = BigDecimal(item.quantity ?? 0);
      const totalDecimal = total.mul(count);
      // 总价 格式化后
      const totalAmountStr = `${formatCurrencyAmount(
        totalDecimal.toNumber(),
        item.currency,
      )} ${item.currency}`;
      // 单价 格式化后
      const unitAmountStr = `${formatCurrencyAmount(
        item.unitAmount,
        item.currency,
      )} ${item.currency}`;
      return {
        ...item,
        totalAmountStr,
        unitAmountStr,
      } as PriceDataListWithSubtotal;
    });
  }
  return null;
});

const taxInfo = computed(() => {
  const { taxAmount, taxName, taxRate, paymentCurrency } = props.data;
  if (!taxAmount) {
    return null;
  }
  return {
    amount: `${formatCurrencyAmount(taxAmount, paymentCurrency)} ${paymentCurrency}`,
    type: taxName,
    rate: taxRate,
  };
});
</script>

<template>
  <div v-if="!notDisplay" class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.checkout.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <table :class="cn('w-full')">
        <thead class="border-b">
          <tr align="right">
            <th align="left">
              {{ $t('transaction.checkout.item') }}
            </th>
            <th>
              {{ $t('transaction.checkout.count') }}
            </th>
            <th>
              {{ $t('transaction.checkout.price') }}
            </th>
            <th>
              {{ $t('transaction.checkout.amount') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <!-- 多产品逻辑 -->
          <template v-if="multipleProductList">
            <tr
              v-for="(item, index) in multipleProductList"
              :key="index"
              align="right"
              class="border-b"
            >
              <td align="left" class="font-semibold">
                {{ item.name ?? '-' }}
              </td>
              <td>
                {{ item.quantity }}
              </td>
              <td class="text-[#414552]">{{ item.unitAmountStr }}</td>
              <td class="text-[#414552]">{{ item.totalAmountStr }}</td>
            </tr>
          </template>
          <!-- 单产品逻辑 -->
          <tr v-else align="right" class="border-b">
            <td align="left" class="font-semibold">
              {{ data.remoteProductVo?.name ?? '-' }}
            </td>
            <td>1</td>
            <td class="text-[#414552]">{{ originalAmountStr }}</td>
            <td class="text-[#414552]">{{ originalAmountStr }}</td>
          </tr>

          <tr id="divider">
            <td class="h-[8px]"></td>
          </tr>

          <tr class="settlement" align="right">
            <td></td>
            <td></td>
            <td>{{ $t('transaction.checkout.subtotal') }}</td>
            <td>
              <!-- 原始币种和支付币种不同 需要显示换汇的金额 -->
              <div>
                <span
                  class="font-mono text-[#687385]"
                  v-if="!withExchangeRateSubtotal.same"
                >
                  {{ withExchangeRateSubtotal.original }} ->
                </span>
                <span class="font-mono">
                  {{ withExchangeRateSubtotal.payment }}
                </span>
              </div>
            </td>
          </tr>

          <tr v-if="couponInfo" class="settlement" align="right">
            <td></td>
            <td></td>
            <td class="!text-[#687385]">{{ couponInfo.terms }}</td>
            <td class="font-mono">-{{ couponInfo.amount }}</td>
          </tr>

          <!-- 税相关信息 -->
          <tr v-if="taxInfo" class="settlement" align="right">
            <td></td>
            <td></td>
            <td class="!text-[#687385]">
              {{ `${taxInfo.type} (${taxInfo.rate}%)` }}
            </td>
            <td class="font-mono">{{ taxInfo.amount }}</td>
          </tr>

          <tr class="settlement" align="right">
            <td></td>
            <td></td>
            <td>{{ $t('transaction.checkout.total') }}</td>
            <td class="font-mono">{{ cashAmountStr }}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  </div>
</template>

<style scoped lang="scss">
table > thead th {
  padding: 8px 0;
}

table > tbody tr td {
  padding: 8px 0;
}

.settlement > td {
  padding: 4px 0;
  font-weight: 500;
  color: #1a1a25;
}

#divider > td {
  padding: 0;
}
</style>
