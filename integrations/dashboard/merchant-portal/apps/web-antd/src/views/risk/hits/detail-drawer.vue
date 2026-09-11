<script setup lang="ts">
import type { RiskHit, RiskHitDetail } from '#/api/risk/model';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Button,
  Descriptions,
  DescriptionsItem,
  message,
  Tag,
} from 'ant-design-vue';

import { hitDetail, hitMarkFalsePositive } from '#/api/risk';
import { LocalTimeTooltip } from '#/components/common';

import { formatRiskTime } from '../utils';

const emit = defineEmits<{ reload: [] }>();

const detail = ref<RiskHitDetail>();
const router = useRouter();

const [BasicDrawer, drawerApi] = useVbenDrawer({
  class: 'w-[560px]',
  title: $t('page.riskControl.hitsPage.detail.title'),
  footer: true,
  onOpenChange: async (isOpen) => {
    if (!isOpen) return;
    const data = drawerApi.getData() as null | { row: RiskHit };
    if (!data?.row) return;
    drawerApi.drawerLoading(true);
    try {
      detail.value = await hitDetail(
        data.row.paymentExecutionDetailId,
        data.row.evaluatedAt,
      );
    } finally {
      drawerApi.drawerLoading(false);
    }
  },
  onClosed() {
    detail.value = undefined;
  },
});

const orderOutcomeLabel = computed(() => {
  const v = detail.value?.orderOutcome;
  if (!v) return '-';
  return $t(`page.riskControl.hitsPage.orderOutcome.${v}` as any);
});

const ruleEvalJson = computed(() => {
  if (!detail.value) return '';
  return JSON.stringify(
    {
      rule_id: detail.value.matchedRuleId,
      order_id: detail.value.orderId || detail.value.paymentExecutionDetailId,
      matched_at: detail.value.evaluatedAt,
      action: detail.value.action,
      order_outcome: detail.value.orderOutcome,
    },
    null,
    2,
  );
});

function handleViewRule() {
  const ruleId = detail.value?.matchedRuleId;
  if (!ruleId) return;
  // 用 path 跳转 - 路径绑定到后端菜单的顶级 path='risk' + 子 path='rules'
  // 改菜单 path 时这里也要同步
  router.push({ path: '/risk/rules', query: { ruleId } });
  drawerApi.close();
}

async function handleMarkFalsePositive() {
  if (!detail.value) return;
  try {
    await hitMarkFalsePositive(
      detail.value.paymentExecutionDetailId,
      detail.value.evaluatedAt,
    );
    message.success($t('page.riskControl.hitsPage.detail.fpMarkSuccess'));
    if (detail.value) {
      detail.value.falsePositiveMarked = true;
    }
    emit('reload');
  } catch {
    // 错误已被 request 拦截器 toast
  }
}

const actionTagColor = computed(() => {
  switch (detail.value?.action) {
    case 'ALLOW': {
      return 'green';
    }
    case 'REJECT': {
      return 'red';
    }
    case 'REQUEST_3DS': {
      return 'orange';
    }
    default: {
      return 'default';
    }
  }
});

const actionLabel = computed(() => {
  switch (detail.value?.action) {
    case 'ALLOW': {
      return $t('page.riskControl.action.allow');
    }
    case 'REJECT': {
      return $t('page.riskControl.action.reject');
    }
    case 'REQUEST_3DS': {
      return $t('page.riskControl.action.request3ds');
    }
    default: {
      return '-';
    }
  }
});
</script>

<template>
  <BasicDrawer>
    <template v-if="detail">
      <!-- 1. 订单信息 -->
      <h3 class="mb-2 mt-0 text-base font-semibold">
        {{ $t('page.riskControl.hitsPage.detail.orderInfo') }}
      </h3>
      <Descriptions :column="1" size="small" bordered>
        <DescriptionsItem
          :label="
            $t('page.riskControl.hitsPage.columns.paymentExecutionDetailId')
          "
        >
          <code class="font-mono">
            {{ detail.orderId || detail.paymentExecutionDetailId }}
          </code>
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('page.riskControl.hitsPage.columns.amount')"
        >
          {{ detail.orderAmount }} {{ detail.currency }}
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('page.riskControl.hitsPage.columns.country')"
        >
          {{ detail.billingCountry || '-' }}
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('page.riskControl.hitsPage.columns.orderStatus')"
        >
          {{ detail.orderStatus || '-' }}
        </DescriptionsItem>
        <DescriptionsItem
          :label="$t('page.riskControl.hitsPage.columns.evaluatedAt')"
        >
          <LocalTimeTooltip :value="formatRiskTime(detail.evaluatedAt)" />
        </DescriptionsItem>
      </Descriptions>

      <!-- 2. 支付信息 -->
      <h3 class="mb-2 mt-4 text-base font-semibold">
        {{ $t('page.riskControl.hitsPage.detail.paymentInfo') }}
      </h3>
      <Descriptions :column="1" size="small" bordered>
        <DescriptionsItem label="Card brand">
          {{ detail.cardBrand || '-' }}
        </DescriptionsItem>
        <DescriptionsItem label="Last 4">
          <code class="font-mono">{{ detail.last4 || '-' }}</code>
        </DescriptionsItem>
        <DescriptionsItem label="Issuing country">
          {{ detail.issuingCountry || '-' }}
        </DescriptionsItem>
        <DescriptionsItem label="Email">
          {{ detail.email || '-' }}
        </DescriptionsItem>
        <DescriptionsItem label="IP">
          <code class="font-mono">{{ detail.ip || '-' }}</code>
        </DescriptionsItem>
      </Descriptions>

      <!-- 3. 规则评估 -->
      <h3 class="mb-2 mt-4 text-base font-semibold">
        {{ $t('page.riskControl.hitsPage.detail.ruleEval') }}
      </h3>
      <div class="mb-2">
        <Tag :color="actionTagColor">{{ actionLabel }}</Tag>
        <span class="ml-2 text-gray-500">
          {{ orderOutcomeLabel }}
        </span>
        <Tag v-if="detail.falsePositiveMarked" color="purple" class="ml-2">
          False positive
        </Tag>
      </div>
      <pre class="overflow-auto rounded bg-gray-50 p-2 font-mono text-xs">{{
        ruleEvalJson
      }}</pre>
    </template>

    <template #footer>
      <div class="flex justify-end gap-2">
        <Button :disabled="!detail?.matchedRuleId" @click="handleViewRule">
          {{ $t('page.riskControl.hitsPage.detail.viewRule') }}
        </Button>
        <Button
          type="primary"
          danger
          :disabled="!detail || detail.falsePositiveMarked"
          @click="handleMarkFalsePositive"
        >
          {{ $t('page.riskControl.hitsPage.detail.markFalsePositive') }}
        </Button>
      </div>
    </template>
  </BasicDrawer>
</template>
