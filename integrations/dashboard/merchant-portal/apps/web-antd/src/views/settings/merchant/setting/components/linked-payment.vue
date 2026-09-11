<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { RoutePropertiesEntity } from './router/api/model';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, h, nextTick, onMounted, ref, shallowRef } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Card, Modal, Table } from 'ant-design-vue';

import {
  chanelConfigRoutingList,
  chanelConfigDelete,
  chanelConfigList,
} from '#/api/settings/chanel-config';
import LocalTimeTooltip from '#/components/common/src/local-time-tooltip.vue';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

import chanelConfigModal from './chanel-config-modal.vue';
import { paymentMethodEmitter } from './payment-type/emitter';
import PaymentTypeSection from './payment-type/index.vue';
import SmartPaymentRetry from './payment-type/smart-payment-retry.vue';
import { PropertiesTable } from './router';
import {
  routePropertiesList,
  routePropertiesVisualAvailableList,
} from './router/api';
import {
  routeStrategyAdd,
  routeStrategyDelete,
  routeStrategyInfo,
  routeStrategyList,
  routeStrategyUpdate,
  routeStrategyVisualFlowMode,
} from './router/api/strategy';
import RouterPage from './router/router.vue';

const route = useRoute();
const props = defineProps<{
  merchantId?: string;
}>();
// 平台管理员从 B 端代商户配置时，父页面传入的商户 ID 才是目标配置对象。
const merchantId = computed(
  () => props.merchantId || (route.params.id as string),
);
console.log(merchantId.value);

const columns: ColumnsType<MerchantChannelCoinfig> = [
  {
    title: $t('settings.merchant.setting.linked.name'),
    dataIndex: 'channelCode',
  },
  {
    title: $t('settings.merchant.setting.linked.channelAlias'),
    dataIndex: 'channelAlias',
  },
  {
    title: $t('settings.merchant.setting.linked.channelMerchantId'),
    dataIndex: 'channelMerchantId',
    customRender({ value }) {
      return h(
        'div',
        { class: 'max-w-[300px]' },
        h(LocalTimeTooltip, { value }),
      );
    },
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
  },
  // {
  //   title: $t('settings.merchant.setting.linked.retryWithClink'),
  //   dataIndex: 'retry',
  // },
  {
    title: $t('settings.merchant.setting.linked.dateCreated'),
    dataIndex: 'createTime',
  },
  {
    title: $t('pages.common.action'),
    dataIndex: 'action',
  },
];

const [ChanelConfigModal, modalApi] = useVbenModal({
  connectedComponent: chanelConfigModal,
});
const routerPageRef = ref<InstanceType<typeof RouterPage> | null>(null);

function handleAdd() {
  modalApi.setData({}).open();
}

const loading = ref(false);

interface MerchantChannelCoinfigWithChildren extends MerchantChannelCoinfig {
  list: RoutePropertiesEntity[];
}

const dataSource = shallowRef<MerchantChannelCoinfigWithChildren[]>([]);
const clinkChannelAvailable = ref(true);
const clinkUnavailableReason = ref('');
const merchantChannelEditable = ref(false);
const ACTIVE_CHANNEL_STATUS = 'Active';
// Smart retry can add platform fallback channels, but visual routing remains configurable only when a merchant-owned channel is active.
const routingConfigEditable = computed(() =>
  dataSource.value.some((item) => item.status === ACTIVE_CHANNEL_STATUS),
);
async function loadData() {
  try {
    loading.value = true;

    const [resp, propertiesList] = await Promise.all([
      chanelConfigList({ merchantId: merchantId.value }),
      routePropertiesList(),
    ]);

    const mixedList = resp.map((item) => {
      const filteredChildren =
        propertiesList.filter(
          (p) =>
            p.channelCode === item.channelCode &&
            p.channelConfigId === item.channelConfigId,
        ) ?? [];

      const obj: MerchantChannelCoinfigWithChildren = {
        ...item,
        list: filteredChildren,
      };

      return obj;
    });

    console.log('resp', mixedList);
    dataSource.value = mixedList;
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
}

onMounted(loadData);

const codeStatus = getDictOptions('channel_code_type');
const retryOptions = getDictOptions('retry_with_clink', true);

function handleDelete(record: any) {
  Modal.confirm({
    title: $t('pages.common.tip'),
    content: $t('settings.merchant.setting.linked.confirmDelete'),
    centered: true,
    onOk: async () => {
      await chanelConfigDelete([record.channelConfigId]);
      await reloadChannelPaymentMethodAndRouting();
    },
  });
}

function handleEdit(record: any) {
  modalApi.setData({ id: record.channelConfigId }).open();
}

// function handleConnectAbilityAdd(data: {
//   channelCode: string;
//   channelConfigId: string;
// }) {
//   const { channelCode, channelConfigId } = data;
//   connectAbilityModalApi.setData({ channelCode, channelConfigId }).open();
// }

async function reloadChannelPaymentMethodAndRouting() {
  // 渠道能力变更会同时影响支付方式配置和 visual routing 可选渠道，需要联动刷新三块视图。
  await loadData();
  paymentMethodEmitter.emit('reload');
  await nextTick();
  await routerPageRef.value?.reload();
}

function routingChannelListApi() {
  return chanelConfigRoutingList({ merchantId: merchantId.value });
}

function routePropertiesVisualAvailableListApi() {
  return routePropertiesVisualAvailableList({ merchantId: merchantId.value });
}

function handleClinkCapabilityChange(payload: {
  available: boolean;
  merchantChannelEditable?: boolean;
  reason?: string;
}) {
  clinkChannelAvailable.value = payload.available;
  merchantChannelEditable.value = payload.merchantChannelEditable ?? false;
  clinkUnavailableReason.value = payload.reason || '';
}
</script>

<template>
  <div class="mt-[16px]">
    <PaymentTypeSection
      :class="cn('mb-10')"
      :merchant-id="merchantId"
      @clink-capability-change="handleClinkCapabilityChange"
    />
    <div class="mb-4 ml-2 text-xl font-bold">
      {{ $t('menu.settings.chanelConfig') }}
    </div>

    <Card size="small" :bordered="false">
      <div :class="cn('p-2')">
        <div class="flex items-center justify-between">
          <span class="text-lg font-semibold">
            {{ $t('settings.merchant.setting.linked.existingConnections') }}
          </span>
          <a-button
            v-if="merchantChannelEditable"
            v-access:code="['portal:channel_config:insert']"
            type="primary"
            @click="handleAdd"
          >
            {{ $t('settings.merchant.setting.linked.newConnection') }}
          </a-button>
        </div>
        <Table
          class="mt-[20px]"
          :columns="columns"
          :data-source="dataSource"
          :loading="loading"
          :pagination="false"
          row-key="channelConfigId"
        >
          <template #expandedRowRender="{ record }">
            <div class="my-2 flex flex-col gap-4">
              <div class="flex items-center justify-between">
                <div class="flex flex-col">
                  <span class="text-[16px] font-medium">
                    {{ $t('merchant.route.propertiesTitle') }}
                  </span>
                  <span class="text-[14px] font-medium text-[#1a1a1a99]">
                    {{ $t('merchant.route.propertiesDescription') }}
                  </span>
                  <!-- <span class="mb-2 text-sm text-gray-500">
                  {{ $t('merchant.route.propertiesTip') }}
                </span> -->
                </div>

                <!-- <a-button @click="handleConnectAbilityEdit(record)">
                {{ $t('pages.common.edit') }}
              </a-button> -->
                <!-- <a-button
                :disabled="record?.list?.length >= 1"
                @click="handleConnectAbilityAdd(record)"
              >
                {{ $t('pages.common.add') }}
              </a-button> -->
              </div>

              <!-- 子表格 -->
              <PropertiesTable :list="record.list" />
            </div>
          </template>

          <template #bodyCell="{ column, record }">
            <template v-if="column.dataIndex === 'channelCode'">
              <DictTag :dicts="codeStatus" :value="record.channelCode" />
            </template>
            <template v-if="column.dataIndex === 'retry'">
              <DictTag :dicts="retryOptions" :value="record.retryWithClink" />
            </template>
            <template v-if="column.dataIndex === 'action'">
              <a-button
                v-access:code="['portal:channel_config:update']"
                type="link"
                size="small"
                @click="handleEdit(record)"
              >
                {{ $t('pages.common.edit') }}
              </a-button>
              <a-button
                v-access:code="['portal:channel_config:delete']"
                danger
                type="link"
                size="small"
                @click="handleDelete(record)"
              >
                {{ $t('pages.common.delete') }}
              </a-button>
            </template>
          </template>
        </Table>
        <ChanelConfigModal @reload="reloadChannelPaymentMethodAndRouting" />
      </div>
    </Card>
    <!-- 重试 -->
    <SmartPaymentRetry class="mt-10" :merchant-id="merchantId" />
    <!-- 添加渠道后才能进行流量分配 -->
    <RouterPage
      ref="routerPageRef"
      :channel-list-api="routingChannelListApi"
      :route-properties-list-api="routePropertiesVisualAvailableListApi"
      :info-api="routeStrategyInfo"
      :add-api="routeStrategyAdd"
      :update-api="routeStrategyUpdate"
      :list-api="routeStrategyList"
      :mode-api="() => routeStrategyVisualFlowMode(merchantId)"
      :delete-api="routeStrategyDelete"
      :clink-channel-available="clinkChannelAvailable"
      :clink-unavailable-reason="clinkUnavailableReason"
      :primary-merchant-channels-only="true"
      :routing-config-editable="routingConfigEditable"
      v-if="dataSource.length > 0"
      class="mt-10"
    />
  </div>
</template>
