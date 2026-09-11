<script setup lang="ts">
import type { VxeColumnGetter, VxeGridProps } from '#/adapter/vxe-table';
import type { RenewRetryPlanVo } from '#/api/subscription/renew-retry-plan/model';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Button, Popconfirm, Space, Tag, Tooltip } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  renewRetryPlanEnable,
  renewRetryPlanList,
  renewRetryPlanRemove,
} from '#/api/subscription/renew-retry-plan';

import RetryDrawer from './retry-drawer.vue';

const columns: VxeColumnGetter = () => [
  {
    title: $t('subscriptions.settings.planNameCol'),
    field: 'planName',
    minWidth: 200,
  },
  {
    title: $t('subscriptions.settings.statusCol'),
    field: 'status',
    width: 140,
    slots: { default: 'status' },
  },
  {
    title: $t('subscriptions.settings.createTimeCol'),
    field: 'createTime',
    minWidth: 180,
  },
  {
    title: $t('pages.common.action'),
    field: 'action',
    width: 200,
    fixed: 'right',
    slots: { default: 'action' },
  },
];

const totalPlans = ref(0);

const { hasAccessByCodes } = useAccess();
const canAdd = computed(() =>
  hasAccessByCodes(['subscription:renewretryplan:add']),
);
const canEdit = computed(() =>
  hasAccessByCodes(['subscription:renewretryplan:edit']),
);

const gridOptions: VxeGridProps = {
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const result = await renewRetryPlanList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
        });
        totalPlans.value = result.total ?? 0;
        return result;
      },
    },
  },
  rowConfig: {
    keyField: 'planId',
  },
  align: 'left',
  showOverflow: false,
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

const [RetryDrawerCmp, drawerApi] = useVbenDrawer({
  connectedComponent: RetryDrawer,
});

function handleAdd() {
  drawerApi.setData({ planId: undefined });
  drawerApi.open();
}

function handleEdit(row: RenewRetryPlanVo) {
  drawerApi.setData({ planId: row.planId });
  drawerApi.open();
}

async function handleDelete(row: RenewRetryPlanVo) {
  await renewRetryPlanRemove(row.planId);
  await tableApi.query();
}

async function handleEnable(row: RenewRetryPlanVo) {
  await renewRetryPlanEnable(row.planId);
  await tableApi.query();
}

async function handleReload() {
  await tableApi.query();
}
</script>

<template>
  <div>
    <div class="card-box p-6">
      <div class="mb-2 flex items-center justify-between">
        <div class="text-foreground text-base font-semibold">
          {{ $t('subscriptions.settings.cardTitle') }}
        </div>
        <Tooltip
          v-if="canAdd"
          :title="
            totalPlans > 0 ? $t('subscriptions.settings.addLimitTooltip') : ''
          "
        >
          <span>
            <Button
              type="primary"
              :disabled="totalPlans > 0"
              @click="handleAdd"
            >
              + {{ $t('pages.common.add') }}
            </Button>
          </span>
        </Tooltip>
      </div>
      <div class="text-muted-foreground mb-5 text-[13px] leading-relaxed">
        {{ $t('subscriptions.settings.cardDesc') }}
      </div>
      <BasicTable class="settings-card__table mt-2 h-[calc(100vh-360px)]">
        <template #status="{ row }">
          <Tag v-if="row.status === 1" color="success">
            {{ $t('subscriptions.settings.statusEnabled') }}
          </Tag>
          <Tag v-else>
            {{ $t('subscriptions.settings.statusDisabled') }}
          </Tag>
        </template>
        <template #action="{ row }">
          <Space>
            <Popconfirm
              v-if="canEdit && row.status !== 1"
              placement="left"
              :title="$t('subscriptions.settings.confirmEnable')"
              @confirm="handleEnable(row)"
            >
              <Button size="small" type="link">
                {{ $t('subscriptions.settings.enable') }}
              </Button>
            </Popconfirm>
            <Button
              v-if="canEdit"
              size="small"
              type="link"
              @click="handleEdit(row)"
            >
              {{ $t('pages.common.edit') }}
            </Button>
            <Popconfirm
              v-if="canEdit"
              placement="left"
              :title="$t('pages.common.confirmDelete')"
              @confirm="handleDelete(row)"
            >
              <Button size="small" type="link" danger>
                {{ $t('pages.common.delete') }}
              </Button>
            </Popconfirm>
          </Space>
        </template>
      </BasicTable>
    </div>
    <RetryDrawerCmp @reload="handleReload" />
  </div>
</template>

<style scoped>
.settings-card__table :deep(.vxe-grid) {
  padding: 0;
}
</style>
