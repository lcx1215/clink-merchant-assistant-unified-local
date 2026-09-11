<!-- eslint-disable vue/require-v-for-key -->
<script setup lang="ts">
import type { SettlementPaymentDetail } from '#/api/settlement/refund';

import { computed, onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import {
  ArrowRightOutlined,
  CaretRightOutlined,
  CopyOutlined,
  DownOutlined,
  UpOutlined,
} from '@ant-design/icons-vue';
import { Card, Skeleton } from 'ant-design-vue';

import { settlementPaymentDetail } from '#/api/settlement';
import { SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';

import { ROTATION_DELAY, ROTATION_MAX_TIME } from './common';

const props = defineProps<{
  orderId: string;
}>();

const loading = ref(true);
const hidden = ref(false);
const orderDetails = ref<null | SettlementPaymentDetail>(null);
// 第一次的退款数据
const initRefundList = ref<SettlementPaymentDetail['refundDetailList']>();
onMounted(async () => {
  loading.value = true;

  const resp = await settlementPaymentDetail(props.orderId);
  // 为null 不展示信息
  if (!resp) {
    hidden.value = true;
    return;
  }

  orderDetails.value = resp;
  // 设置第一次的值
  initRefundList.value = resp.refundDetailList;

  loading.value = false;
});

/**
 * 轮询
 *
 */
async function rotation() {
  if (hidden.value) {
    return;
  }
  let currentList: SettlementPaymentDetail['refundDetailList'];
  // 当前轮询次数
  let count = 0;
  loading.value = true;
  do {
    // 等待sleep
    await new Promise((resolve) => setTimeout(resolve, ROTATION_DELAY));
    const resp = await settlementPaymentDetail(props.orderId);
    orderDetails.value = resp;
    if (!resp) {
      return;
    }
    currentList = resp.refundDetailList;
    count += 1;

    // 不等于时 说明已经获取到最新数据
  } while (
    initRefundList.value?.length === currentList?.length &&
    count < ROTATION_MAX_TIME
  );
  // 设置为当前
  initRefundList.value = currentList;
  // 折叠
  showRefundDeatails.value = false;
  loading.value = false;
}

defineExpose({ rotation, hidden });

// 退款详情的折叠
const showRefundDeatails = ref(false);

// 原始币种和结算币种是否相同
const isSameCurrency = computed(() => {
  if (!orderDetails.value) {
    return true;
  }
  const { paymentAmount, settlementCurrencyAmount } = orderDetails.value;
  return paymentAmount.currency === settlementCurrencyAmount.currency;
});

const showTaxLine = computed(() => {
  if (!orderDetails.value) {
    return false;
  }
  const { taxAmount, settlementTaxAmount } = orderDetails.value;
  // 可能为空
  if (!taxAmount || !settlementTaxAmount) {
    return false;
  }
  return taxAmount.amount !== 0 || settlementTaxAmount.amount !== 0;
});

// 从feeDetailList中获取处理费
const processingFee = computed(() => {
  if (!orderDetails.value?.feeDetailList) {
    return null;
  }
  return orderDetails.value.feeDetailList.find(
    (item) => item.feeType === 'PROCESSING_FEE',
  );
});

// 是否只包含处理费（无其他费用类型）
const hasOnlyProcessingFee = computed(() => {
  const list = orderDetails.value?.feeDetailList;
  if (!list || list.length === 0) {
    return false;
  }
  return list.every((item) => item.feeType === 'PROCESSING_FEE');
});

// 费用总计直接取feeAmount
const feeTotalAmount = computed(() => {
  return orderDetails.value?.feeAmount ?? null;
});

// 费用详情的折叠
const showFeeDetails = ref(false);

const FEE_TYPE_I18N_MAP: Record<string, string> = {
  PROCESSING_FEE: 'transaction.settlement.serviceFee',
  DISPUTE_FEE: 'transaction.settlement.disputeFee',
  DISPUTE_CHALLENGE_FEE: 'transaction.settlement.disputeChallengeFee',
};

function feeTypeName(feeType: string) {
  const key = FEE_TYPE_I18N_MAP[feeType];
  if (key) {
    return $t(key);
  }
  return feeType;
}

const { copyText } = useCopy();

const channelOptions = getDictOptions(DictEnum.processing_detail_channel);
function chanelName(channelCode: string) {
  return (
    channelOptions.find((item) => item.value === channelCode)?.label ??
    channelCode
  );
}
</script>

<template>
  <div v-if="!hidden" class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.settlement.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <Skeleton :loading="loading" active>
        <div>
          <div v-if="!isSameCurrency" class="leading-[32px] text-[#596175]">
            <!-- 收款货币为 {{ orderDetails?.paymentAmount.currency }}，但资金将以
        {{ orderDetails?.settlementCurrencyAmount.currency }}
        转至您的账户。 -->
            {{
              $t('transaction.settlement.tip', {
                paymentCurrency: orderDetails?.paymentAmount.currency,
                settlementCurrency:
                  orderDetails?.settlementCurrencyAmount.currency,
              })
            }}
          </div>
        </div>

        <div class="flex flex-col" v-if="orderDetails" :column="1">
          <div class="flex items-center justify-between border-b py-2">
            <div class="flex items-center gap-2">
              {{ $t('transaction.settlement.paymentAmount') }}

              <div v-if="!isSameCurrency" class="text-[12px] text-[#596171]">
                (1 {{ orderDetails?.paymentAmount.currency }} =
                {{ orderDetails.exchangeRate }}
                {{ orderDetails?.settlementCurrencyAmount.currency }})
              </div>
            </div>
            <div class="flex items-center gap-2">
              <template v-if="orderDetails.channelIncomeAmount">
                {{
                  $t('transaction.settlement.channelIncomeAmount', {
                    channel: chanelName(orderDetails.channelIncomeAmount.field),
                  })
                }}
              </template>

              <div
                v-if="!isSameCurrency"
                class="flex items-center gap-2 text-[#596171]"
              >
                {{
                  formatCurrencyAmount(
                    orderDetails.paymentAmount.amount,
                    orderDetails.paymentAmount.currency,
                  )
                }}
                {{ orderDetails.paymentAmount.currency }}
                <ArrowRightOutlined class="text-[10px]" />
              </div>

              <div>
                {{
                  formatCurrencyAmount(
                    orderDetails.settlementCurrencyAmount.amount,
                    orderDetails.settlementCurrencyAmount.currency,
                  )
                }}
                {{ orderDetails.settlementCurrencyAmount.currency }}
              </div>
            </div>
          </div>

          <!-- 初始争议金额 -->
          <div
            v-if="
              orderDetails.disputeAmount &&
              orderDetails.disputeSettleCurrencyAmount
            "
            class="flex items-center justify-between border-b py-2"
          >
            <div>{{ $t('transaction.settlement.initialDisputeAmount') }}</div>
            <div class="flex items-center gap-2">
              <div
                v-if="!isSameCurrency"
                class="flex items-center gap-2 text-[#596171]"
              >
                -
                {{
                  formatCurrencyAmount(
                    orderDetails.disputeAmount.amount,
                    orderDetails.disputeAmount.currency,
                  )
                }}
                {{ orderDetails.disputeAmount.currency }}
                <ArrowRightOutlined class="text-[10px]" />
              </div>
              <div>
                -
                {{
                  formatCurrencyAmount(
                    orderDetails.disputeSettleCurrencyAmount.amount,
                    orderDetails.disputeSettleCurrencyAmount.currency,
                  )
                }}
                {{ orderDetails.disputeSettleCurrencyAmount.currency }}
              </div>
            </div>
          </div>

          <!-- 费用：仅处理费时简单展示 -->
          <div
            v-if="hasOnlyProcessingFee && processingFee"
            class="flex items-center justify-between border-b py-2"
          >
            <div>{{ $t('transaction.settlement.serviceFee') }}</div>
            <div>
              -
              {{
                formatCurrencyAmount(
                  processingFee.amount.amount,
                  processingFee.amount.currency,
                )
              }}
              {{ processingFee.amount.currency }}
            </div>
          </div>

          <!-- 费用：多类型时折叠展示 -->
          <div
            v-if="!hasOnlyProcessingFee && feeTotalAmount"
            class="flex items-center justify-between border-b py-2 hover:cursor-pointer hover:bg-[#F5F6F8]"
            @click="showFeeDetails = !showFeeDetails"
          >
            <div>
              <DownOutlined v-if="!showFeeDetails" />
              <UpOutlined v-if="showFeeDetails" />
              <span class="ml-2">
                {{ $t('transaction.settlement.feeTotal') }}
              </span>
            </div>
            <div>
              -
              {{
                formatCurrencyAmount(
                  feeTotalAmount.amount,
                  feeTotalAmount.currency,
                )
              }}
              {{ feeTotalAmount.currency }}
            </div>
          </div>

          <!-- 费用详细数据 -->
          <template v-if="!hasOnlyProcessingFee && orderDetails.feeDetailList">
            <div
              v-for="(item, index) in orderDetails.feeDetailList"
              :key="index"
              :class="
                cn('flex items-center justify-between border-b py-2', {
                  hidden: !showFeeDetails,
                })
              "
            >
              <div class="ml-[24px]">
                {{ feeTypeName(item.feeType) }}
              </div>
              <div>
                -
                {{
                  formatCurrencyAmount(item.amount.amount, item.amount.currency)
                }}
                {{ item.amount.currency }}
              </div>
            </div>
          </template>

          <!-- 税相关 -->
          <div
            v-if="showTaxLine"
            class="flex items-center justify-between border-b py-2"
          >
            <div class="flex items-center gap-2">
              {{ $t('transaction.settlement.tax') }}
            </div>
            <div class="flex items-center gap-2">
              <div
                v-if="!isSameCurrency"
                class="flex items-center gap-2 text-[#596171]"
              >
                -
                {{
                  formatCurrencyAmount(
                    orderDetails.taxAmount.amount,
                    orderDetails.taxAmount.currency,
                  )
                }}
                {{ orderDetails.taxAmount.currency }}
                <ArrowRightOutlined class="text-[10px]" />
              </div>

              <div>
                -
                {{
                  formatCurrencyAmount(
                    orderDetails.settlementTaxAmount.amount,
                    orderDetails.settlementTaxAmount.currency,
                  )
                }}
                {{ orderDetails.settlementTaxAmount.currency }}
              </div>
            </div>
          </div>

          <!-- 退款 有退款才显示 -->
          <div
            v-if="orderDetails.refundDetailList"
            class="flex items-center justify-between border-b py-2 hover:cursor-pointer hover:bg-[#F5F6F8]"
            @click="showRefundDeatails = !showRefundDeatails"
          >
            <div>
              <DownOutlined v-if="!showRefundDeatails" />
              <UpOutlined v-if="showRefundDeatails" />
              <span class="ml-2">
                {{ $t('transaction.settlement.refundAmount') }}
              </span>
            </div>

            <div class="flex items-center gap-2">
              <div
                v-if="!isSameCurrency"
                class="flex items-center gap-2 text-[#596171]"
              >
                -
                {{
                  formatCurrencyAmount(
                    orderDetails.refundAmountTotal.amount,
                    orderDetails.refundAmountTotal.currency,
                  )
                }}
                {{ orderDetails.refundAmountTotal.currency }}
                <ArrowRightOutlined class="text-[10px]" />
              </div>

              <div>
                -
                {{
                  formatCurrencyAmount(
                    orderDetails.refundSettleCurrencyAmountTotal.amount,
                    orderDetails.refundSettleCurrencyAmountTotal.currency,
                  )
                }}
                {{ orderDetails.refundSettleCurrencyAmountTotal.currency }}
              </div>
            </div>
          </div>

          <!-- 退款详细数据 -->
          <!-- eslint-disable-next-line vue/require-v-for-key -->
          <div
            v-for="item in orderDetails.refundDetailList"
            :class="
              cn('flex items-center justify-between border-b py-2', {
                hidden: !showRefundDeatails,
              })
            "
          >
            <div class="ml-[24px] flex items-center gap-2">
              <span>{{ $t('transaction.settlement.refund') }}</span>
              <CaretRightOutlined />
              <div v-if="item.reference" class="flex items-center gap-2">
                {{ $t('transaction.settlement.ARN') }}
                <div
                  :class="
                    cn(
                      'cursor-pointer rounded-[4px] border px-2 py-[2px]',
                      'hover:border-primary',
                    )
                  "
                  @click="copyText('123445')"
                >
                  <CopyOutlined /> {{ item.reference }}
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <div
                v-if="!isSameCurrency"
                class="flex items-center gap-2 text-[#596171]"
              >
                -
                {{
                  formatCurrencyAmount(
                    item.refundAmount.amount,
                    item.refundAmount.currency,
                  )
                }}
                {{ item.refundAmount.currency }}
                <ArrowRightOutlined class="text-[10px]" />
              </div>

              <div>
                -
                {{
                  formatCurrencyAmount(
                    item.refundSettlementCurrencyAmount.amount,
                    item.refundSettlementCurrencyAmount.currency,
                  )
                }}
                {{ item.refundSettlementCurrencyAmount.currency }}
              </div>
            </div>
          </div>

          <div
            v-if="orderDetails.netSettlementAmount"
            class="flex items-center justify-between border-b py-2"
          >
            <span class="font-semibold">
              {{ $t('transaction.settlement.netAmount') }}
            </span>
            <span class="font-semibold">
              {{
                formatCurrencyAmount(
                  orderDetails.netSettlementAmount.amount,
                  orderDetails.netSettlementAmount.currency,
                )
              }}
              {{ orderDetails.netSettlementAmount.currency }}
            </span>
          </div>
        </div>
      </Skeleton>
    </Card>
  </div>
</template>
