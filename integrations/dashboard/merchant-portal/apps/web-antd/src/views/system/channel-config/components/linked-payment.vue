<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';
import type { RoutePropertiesEntity } from '#/views/settings/merchant/setting/components/router/api/model';

import { h, onMounted, ref, shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Modal, Table } from 'ant-design-vue';

import {
  chanelConfigDelete,
  chanelConfigListForPlatform,
} from '#/api/settings/chanel-config-platform';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';
import { PropertiesTable } from '#/views/settings/merchant/setting/components/router';
import RouterPage from '#/views/settings/merchant/setting/components/router/router.vue';

import { routePropertiesListForPlatform } from './api';
import {
  routeStrategyAddForPlatform,
  routeStrategyDeleteForPlatform,
  routeStrategyInfoForPlatform,
  routeStrategyListForPlatform,
  routeStrategyUpdateForPlatform,
  routeStrategyVisualFlowModeForPlatform,
} from './api/strategy';
import chanelConfigModal from './chanel-config-modal.vue';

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
    title: $t('settings.merchant.setting.linked.supportsConnectAccount'),
    dataIndex: 'supportsConnectAccount',
    customRender({ value }) {
      return value ? $t('pages.common.yes') : $t('pages.common.no');
    },
  },
  {
    title: $t('settings.merchant.setting.linked.channelMerchantId'),
    dataIndex: 'channelMerchantId',
    customRender({ value }) {
      return h('div', { class: 'max-w-[300px]' }, value);
    },
  },
  {
    title: $t('pages.common.status'),
    dataIndex: 'status',
  },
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

function handleAdd() {
  modalApi.setData({}).open();
}

const loading = ref(false);
interface MerchantChannelCoinfigWithChildren extends MerchantChannelCoinfig {
  list: RoutePropertiesEntity[];
}

const dataSource = shallowRef<MerchantChannelCoinfigWithChildren[]>([]);
async function loadData() {
  try {
    loading.value = true;
    const [resp, propertiesList] = await Promise.all([
      chanelConfigListForPlatform(),
      routePropertiesListForPlatform(),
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

    console.log('resp mixed', mixedList);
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
      await loadData();
    },
  });
}

function handleEdit(record: any) {
  modalApi.setData({ id: record.channelConfigId }).open();
}
</script>

<template>
  <div class="mt-[16px]">
    <div :class="cn('rounded-[6px] border p-[22px]')">
      <div class="flex items-center justify-between">
        <span class="text-lg font-semibold">
          {{ $t('settings.merchant.setting.linked.existingConnections') }}
        </span>
        <a-button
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
              </div>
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
      <ChanelConfigModal @reload="loadData" />
    </div>

    <!-- 添加渠道后才能进行流量分配 -->
    <RouterPage
      :channel-list-api="chanelConfigListForPlatform"
      :route-properties-list-api="routePropertiesListForPlatform"
      :info-api="routeStrategyInfoForPlatform"
      :add-api="routeStrategyAddForPlatform"
      :update-api="routeStrategyUpdateForPlatform"
      :list-api="routeStrategyListForPlatform"
      :mode-api="routeStrategyVisualFlowModeForPlatform"
      :delete-api="routeStrategyDeleteForPlatform"
      v-if="dataSource.length > 0"
      class="mt-6"
    />
  </div>
</template>
