<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { useAccess } from '@vben/access';
import { Page, useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Space } from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  tenantList,
  tenantStatusChange,
  // tenantSyncPackage,
} from '#/api/system/tenant';
import { TableSwitch } from '#/components/table';

import { columns, querySchema } from './data';
import MerchantTable from './merchant-table.vue';
import tenantDrawer from './tenant-drawer.vue';
import tenantInfoDrawer from './tenant-info-drawer.vue';

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      allowClear: true,
    },
  },
  schema: querySchema(),
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
};

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
    // 点击行选中
    // trigger: 'row',
    checkMethod: ({ row }) => row?.id !== 1,
  },
  columns,
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    pageSize: 10,
  },
  // 不开虚拟滚动 修改数据刷新表格会有问题 空白/错位
  scrollY: {
    enabled: true,
    gt: 0,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        // 区间选择器处理
        if (formValues?.createTime) {
          formValues.params = {
            beginTime: dayjs(formValues.createTime[0]).format(
              'YYYY-MM-DD 00:00:00',
            ),
            endTime: dayjs(formValues.createTime[1]).format(
              'YYYY-MM-DD 23:59:59',
            ),
          };
          Reflect.deleteProperty(formValues, 'createTime');
        } else {
          Reflect.deleteProperty(formValues, 'params');
        }

        return await tenantList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...formValues,
        });
      },
    },
  },
  rowConfig: {
    isHover: true,
    keyField: 'tenantId',
  },
  expandConfig: {
    reserve: true,
  },
  cellClassName: 'hover:cursor-pointer',
  id: 'system-tenant-index',
};

// const checked = ref(false);
const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
  gridEvents: {
    cellClick({ row }) {
      tenantInfoDrawerApi.setData({ record: row }).open();
    },
  },
});

const [TenantDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: tenantDrawer,
});

function handleAdd() {
  drawerApi.setData({});
  drawerApi.open();
}

async function handleEdit(record: Recordable<any>) {
  drawerApi.setData({ id: record.tenantId });
  drawerApi.open();
}

// async function handleSync(record: Recordable<any>) {
//   const { tenantId, packageId } = record;
//   await tenantSyncPackage(tenantId, packageId);
//   await tableApi.query();
// }

// const tenantStore = useTenantStore();
// async function handleDelete(row: Recordable<any>) {
//   console.log(row);
//   await tenantRemove(row.tenantId);
//   await tableApi.query();
//   // 重新加载租户信息
//   tenantStore.initTenant();
// }

// function handleMultiDelete() {
//   const rows = tableApi.grid.getCheckboxRecords();
//   const ids = rows.map((row: any) => row.tenantId);
//   Modal.confirm({
//     title: '提示',
//     okType: 'danger',
//     content: `确认删除选中的${ids.length}条记录吗？`,
//     onOk: async () => {
//       await tenantRemove(ids);
//       await tableApi.query();
//       checked.value = false;
//       // 重新加载租户信息
//       tenantStore.initTenant();
//     },
//   });
// }

// function handleDownloadExcel() {
//   commonDownloadExcel(tenantExport, '租户数据', tableApi.formApi.form.values);
// }

/**
 * 与后台逻辑相同
 * 只有超级管理员能访问租户相关
 */
const { hasAccessByCodes } = useAccess();

// const isSuperAdmin = computed(() => {
//   return hasAccessByRoles(['system_admin', 'system_developer']);
// });
const [TenantInfoDrawer, tenantInfoDrawerApi] = useVbenDrawer({
  connectedComponent: tenantInfoDrawer,
});
</script>

<template>
  <Page :auto-content-height="true">
    <BasicTable table-title="租户列表">
      <template #toolbar-tools>
        <Space>
          <!-- <a-button
            v-access:code="['system:tenant:export']"
            @click="handleDownloadExcel"
          >
            {{ $t('pages.common.export') }}
          </a-button> -->
          <!-- <a-button
            :disabled="!vxeCheckboxChecked(tableApi)"
            danger
            type="primary"
            v-access:code="['system:tenant:remove']"
            @click="handleMultiDelete"
          >
            {{ $t('pages.common.delete') }}
          </a-button>-->
          <a-button
            type="primary"
            v-access:code="['system:tenant:add']"
            @click="handleAdd"
          >
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
      <template #status="{ row }">
        <TableSwitch
          v-model:value="row.status"
          :api="() => tenantStatusChange(row)"
          :disabled="
            row.tenantId === 'tnt_clinkpay' ||
            !hasAccessByCodes(['system:tenant:edit'])
          "
          @reload="() => tableApi.query()"
        />
      </template>
      <template #action="{ row }">
        <Space v-if="row.tenantId !== 'tnt_clinkpay'">
          <ghost-button
            v-access:code="['system:tenant:edit']"
            @click.stop="handleEdit(row)"
          >
            {{ $t('pages.common.edit') }}
          </ghost-button>
          <!-- <Popconfirm
            :get-popup-container="getVxePopupContainer"
            :title="`确认同步[${row.name}]的套餐吗?`"
            placement="left"
            @confirm="handleSync(row)"
          >
            <ghost-button
              class="btn-success"
              v-access:code="['system:tenant:edit']"
            >
              {{ $t('pages.common.sync') }}
            </ghost-button>
          </Popconfirm> -->
          <!-- <Popconfirm
            :get-popup-container="getVxePopupContainer"
            placement="left"
            :title="$t('pages.common.confirmDelete')"
            @confirm="handleDelete(row)"
            @cancel.stop=""
          >
            <ghost-button
              danger
              v-access:code="['system:tenant:remove']"
              @click.stop=""
            >
              {{ $t('pages.common.delete') }}
            </ghost-button>
          </Popconfirm> -->
        </Space>
      </template>
      <template #expand_content="{ row }">
        <MerchantTable
          :merchant-list="row.merchantInfo ?? []"
          @update-status="() => tableApi.query()"
        />
      </template>
    </BasicTable>
    <TenantDrawer @reload="tableApi.query()" />
    <TenantInfoDrawer />
  </Page>
</template>
