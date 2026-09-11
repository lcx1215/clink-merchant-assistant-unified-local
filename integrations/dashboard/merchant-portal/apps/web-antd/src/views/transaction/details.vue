<script setup lang="ts">
import type { OrderInfo } from '#/api/order/model';

import { computed, onMounted, ref, useTemplateRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';

import { Card, Spin, Timeline } from 'ant-design-vue';

import {
  getCurrentRefundableAmount,
  orderInfo,
  refundOrderInfo,
} from '#/api/order';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import transactionSvg from '#/assets/transaction.svg';
import { MetadataDisplay } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';
import { renderDict } from '#/utils/render';

import ClawRefundButton from './claw-refund/claw-refund-button.vue';
import {
  Checkout,
  Customer,
  Disputed,
  EventsAndLogs,
  MultipleProduct,
  PaymentDetails,
  PaymentMethod,
  Processing,
  TimeLine,
} from './info-components';
import { ROTATION_DELAY, ROTATION_MAX_TIME } from './info-components/common';
import OrderInfoSkeleton from './info-components/order-info-skeleton.vue';
import PaymentDetails2 from './info-components/payment-details2.vue';
import { SubscriptionMiniSection } from './info-components/subscription';
import refundModal from './refund-modal.vue';
import {
  isRefundAllowedByPaymentMethod,
  isUpiSubscriptionOrder,
} from './refund-visibility';

const route = useRoute();
const orderId = route.params.id as string;
const { setTabTitle } = useTabs();
setTabTitle(`${$t('transaction.details.title')}: ${orderId}`);

const showRefoundBtn = ref(false);

const info = ref<OrderInfo>();

async function loadInfo() {
  const [resp, dict] = await Promise.all([
    orderInfo(orderId),
    // 判断退款按钮是否显示
    dictDataInfo(DictEnum.show_refund_button),
  ]);
  info.value = resp;
  const values = dict.map((item) => Number(item.dictValue));
  console.log('ves', values);
  showRefoundBtn.value = values.includes(resp.status);
  // 如果包含可退状态
  if (values.includes(resp.status)) {
    const maxRefoundAmount = await getCurrentRefundableAmount(orderId);
    // 不为0 可退
    // 其他状态不可退
    showRefoundBtn.value = maxRefoundAmount !== 0;
  }
}
onMounted(loadInfo);

const router = useRouter();
function toCustomerPage() {
  router.push(`/customers/details/${info.value?.customerId}`);
}

const [RefundModal, refundModalApi] = useVbenModal({
  connectedComponent: refundModal,
});
function handleRefund() {
  const data = {
    fullRefundOnly: isUpiSubscriptionOrder(info.value),
    orderId: info.value?.orderId,
    refundCurrency: info.value?.paymentCurrency,
  };
  refundModalApi.setData(data).open();
}

const { hasAccessByCodes } = useAccess();
const hasRefundPermission = computed(() => {
  /**
   * 包含退款字典中定义的 退款status
   * 有退款的权限
   * 不为0元
   * PAYPAL且status为9(争议)时也允许退款
   */
  const isPaypalRefundable =
    info.value?.paymentMethodType === 'PAYPAL' && info.value.status === 9;
  return (
    (showRefoundBtn.value || isPaypalRefundable) &&
    hasAccessByCodes(['order:refund:add']) &&
    info.value?.paymentAmount !== 0
  );
});

const showRefundButton = computed(() => {
  return (
    hasRefundPermission.value && isRefundAllowedByPaymentMethod(info.value)
  );
});

// 状态tag laoding
const statusLoading = ref(false);
async function statusUpdate(refundOrderId?: string) {
  // 初始状态 写死12
  const initStatus = 12;
  // 当前状态
  let currentStatus = 0;
  let count = 0;
  if (refundOrderId) {
    // 开启状态的loading
    statusLoading.value = true;
    do {
      await new Promise((resolve) => setTimeout(resolve, ROTATION_DELAY));
      const resp = await refundOrderInfo(refundOrderId);
      console.log(resp);
      // 设置为当前状态
      currentStatus = resp.status;

      count++;
    } while (initStatus === currentStatus && count < ROTATION_MAX_TIME);
    // 更新状态
    const orderResp = await orderInfo(orderId);
    if (info.value) {
      info.value.status = orderResp.status;
    }
    // 取消状态的loading
    statusLoading.value = false;
  }
}

const timelineRef = ref<InstanceType<typeof Timeline>>();
const eventAndLogRef =
  useTemplateRef<InstanceType<typeof EventsAndLogs>>('eventAndLogRef');
const settmentRef =
  useTemplateRef<InstanceType<typeof PaymentDetails2>>('settmentRef');
/**
 * 退款完 刷新订单/时间线/日志  不需要await 没有相互依赖
 */
async function afterRefund(refundOrderId?: string) {
  // 刷新订单信息
  loadInfo();

  // 时间线 轮询
  (timelineRef.value as any)?.rotation?.();
  // 时间线和日志 轮询
  (eventAndLogRef.value as any)?.rotation?.();
  // 结算信息 轮询
  (settmentRef.value as any)?.rotation?.();

  // 如果不包含退款ID 则不进行以下的轮询
  if (!refundOrderId) {
    return;
  }
  // 刷新订单状态信息
  statusUpdate(refundOrderId);
}

const metadata = computed(() => {
  if (!info.value) {
    return null;
  }
  const { extra } = info.value;
  try {
    const json = JSON.parse(extra);
    return json?.metadata ?? null;
  } catch (error) {
    console.error(error);
    return null;
  }
});
</script>

<template>
  <div>
    <div v-if="info" class="container box-border flex flex-col">
      <Card :bordered="false" size="small" class="my-8">
        <div class="flex items-center justify-between">
          <div class="flex items-end gap-4">
            <img :src="transactionSvg" class="pointer-events-none" />

            <div class="flex flex-col">
              <div class="flex flex-col gap-1 pr-10">
                <component
                  :is="renderDict(info.status, DictEnum.clink_order_status)"
                  :class="{ hidden: statusLoading }"
                />
                <Spin size="small" :spinning="statusLoading" />
              </div>

              <span class="text-[28px] font-semibold leading-[36px]">
                {{
                  formatCurrencyAmount(info.cashAmount, info.paymentCurrency)
                }}
                {{ info.paymentCurrency }}
              </span>
            </div>

            <div
              class="mb-[4px] text-[16px] leading-[24px] text-[#596171]"
              @click="toCustomerPage"
            >
              {{
                $t('transaction.charged', [info.remoteMerchantVo.merchantName])
              }}
              <span
                class="cursor-pointer font-semibold text-[#30343D] underline"
              >
                {{ info.customerInfoVo.name || info.customerInfoVo.email }}
              </span>
            </div>
          </div>
          <div class="flex flex-col gap-1">
            <a-button v-if="showRefundButton" @click="handleRefund">
              <div class="flex items-center gap-1">
                <span class="icon-[icon-park-outline--return]"></span>
                {{ $t('transaction.refund') }}
              </div>
            </a-button>

            <ClawRefundButton
              v-if="hasAccessByCodes(['order:refund:review'])"
              :order-id="info.orderId"
              @reload="afterRefund"
            />
          </div>
        </div>
      </Card>
      <!-- 中间 -->
      <div class="flex gap-8">
        <div id="main-left" class="flex flex-1 flex-col gap-8 overflow-hidden">
          <TimeLine
            ref="timelineRef"
            v-access:code="['logFusion:log:list']"
            :order-id="info.orderId"
          />

          <Checkout :data="info" />

          <PaymentDetails2 ref="settmentRef" :order-id="info.orderId" />

          <PaymentMethod :data="info" />

          <Processing :data="info" />

          <MultipleProduct
            v-if="info.priceDataList"
            :list="info.priceDataList"
          />
          <EventsAndLogs
            ref="eventAndLogRef"
            v-access:code="['logFusion:log:list']"
            :order-id="info.orderId"
          />
          <div class="h-10">
            <!-- 占位使用 -->
          </div>
        </div>
        <div
          id="main-right"
          class="flex w-[300px] shrink-0 flex-col gap-[24px]"
        >
          <!-- 拒付 -->
          <Disputed v-if="info && info.disputed" :data="info" />

          <PaymentDetails :data="info" />
          <Customer :customer="info.customerInfoVo" />

          <!-- 订阅和账单信息 -->
          <SubscriptionMiniSection :order-info="info" />

          <MetadataDisplay :metadata="metadata" />
        </div>
      </div>
      <RefundModal @reload="afterRefund" />
    </div>
    <OrderInfoSkeleton class="container" v-else active />
  </div>
</template>
