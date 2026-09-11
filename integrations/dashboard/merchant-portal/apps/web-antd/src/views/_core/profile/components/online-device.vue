<script setup lang="ts">
import type { VNode } from 'vue';

import type { Recordable } from '@vben/types';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { $t } from '@vben/locales';

import { Popconfirm } from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { userForceLogout, userOnlineList } from '#/api/system/online';
import { renderBrowserIcon, renderOsIcon } from '#/utils/render';

const gridOptions: VxeGridProps = {
  columns: [
    {
      title: $t('profile.loginPlatform'),
      field: 'deviceType',
    },
    {
      title: $t('profile.loginAccount'),
      field: 'userName',
    },
    {
      title: $t('profile.ipAddress'),
      field: 'ipaddr',
    },
    {
      title: $t('profile.system'),
      field: 'browser',
      slots: {
        default: ({ row }) => {
          return renderBrowserIcon(row.browser, false) as VNode;
        },
      },
    },
    {
      title: $t('profile.browser'),
      field: 'os',
      slots: {
        default: ({ row }) => {
          // Windows 10 or Windows Server 2016 太长了 分割一下 详情依旧能看到详细的
          let value = row.os;
          if (value) {
            const split = value.split(' or ');
            if (split.length === 2) {
              value = split[0];
            }
          }
          return renderOsIcon(value, false) as VNode;
        },
      },
    },
    {
      title: $t('profile.signInDate'),
      field: 'loginTime',
      formatter: ({ cellValue }) => {
        return dayjs(cellValue).format('YYYY-MM-DD HH:mm:ss');
      },
    },
    {
      field: 'action',
      fixed: 'right',
      slots: { default: 'action' },
      title: $t('pages.common.action'),
      width: 120,
    },
  ],
  keepSource: true,
  pagerConfig: {
    enabled: false,
  },
  proxyConfig: {
    ajax: {
      query: async () => {
        return await userOnlineList();
      },
    },
  },
  rowConfig: {
    keyField: 'tokenId',
  },
  toolbarConfig: {
    enabled: false,
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({ gridOptions });

async function handleForceOffline(row: Recordable<any>) {
  await userForceLogout(row.tokenId);
  await tableApi.query();
}
</script>

<template>
  <div class="mt-[22px]">
    <BasicTable>
      <template #action="{ row }">
        <Popconfirm
          :title="$t('profile.confirmForceLogout', [row.userName])"
          placement="left"
          @confirm="handleForceOffline(row)"
        >
          <a-button danger size="small" type="link">
            {{ $t('profile.forceLogout') }}
          </a-button>
        </Popconfirm>
      </template>
    </BasicTable>
  </div>
</template>
