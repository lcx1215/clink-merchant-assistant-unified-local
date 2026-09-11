<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { OnlineUser } from '#/api/monitor/online/model';

import { ref } from 'vue';

import { Popconfirm } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { forceLogout, userOnlineListAll } from '#/api/system/online';

import { onlineColumns } from './data';

const onlineCount = ref(0);
const gridOptions: VxeGridProps = {
  columns: onlineColumns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    enabled: false,
  },
  proxyConfig: {
    ajax: {
      query: async (_, formValues = {}) => {
        const resp = await userOnlineListAll({
          ...formValues,
        });
        onlineCount.value = resp.total;
        return resp;
      },
    },
  },
  scrollY: {
    enabled: true,
    gt: 0,
  },
  align: 'left',
  rowConfig: {
    keyField: 'tokenId',
  },
  id: 'settings-online-index',
};

const [BasicTable, tableApi] = useVbenVxeGrid({ gridOptions });

async function handleForceOffline(row: OnlineUser) {
  await forceLogout(row.tokenId);
  await tableApi.query();
}
</script>

<template>
  <div>
    <BasicTable>
      <template #toolbar-actions>
        <div class="mr-1 pl-1 text-[1rem]">
          <div>
            {{ $t('platform.online.onlineNum', [onlineCount]) }}
          </div>
        </div>
      </template>
      <template #action="{ row }">
        <Popconfirm
          :title="$t('profile.confirmForceLogout', [row.userName])"
          placement="left"
          @confirm="handleForceOffline(row)"
        >
          <a-button
            v-access:code="['monitor:online:forceLogout']"
            danger
            size="small"
            type="link"
          >
            {{ $t('profile.forceLogout') }}
          </a-button>
        </Popconfirm>
      </template>
    </BasicTable>
  </div>
</template>

<style lang="scss" scoped>
:deep(.vxe-grid) {
  padding: 0;
}
</style>
