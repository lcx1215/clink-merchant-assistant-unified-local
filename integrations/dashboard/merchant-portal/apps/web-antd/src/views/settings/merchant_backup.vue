<script setup lang="ts">
import type { MenuInfo } from 'ant-design-vue/es/menu/src/interface';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { ref } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { MoreOutlined } from '@ant-design/icons-vue';
import {
  Dropdown,
  Image,
  Input,
  InputSearch,
  Menu,
  MenuItem,
  Modal,
  Select,
  Space,
} from 'ant-design-vue';
import { pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  merchantList,
  setMerchantDisable,
  setMerchantEnable,
} from '#/api/portal/merchant';
import defaultMerchantLogo from '#/assets/store.png';
import { PageTitle } from '#/components/page';
import { ClearFilter, SearchPopover } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { columns } from './merchant/data';
import merchantDrawer from './merchant/merchant-drawer.vue';
import merchantInfoDrawer from './merchant/merchant-info-drawer.vue';

interface FormVales {
  merchantId: string; // 商户号ID
  merchantName: string; // 商户号名称
  status: string | undefined; // 商户号状态
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  merchantId: '',
  merchantName: '',
  status: undefined,
};
const formValues = ref<FormVales>(cloneDeep(defaultValues));

const submitFormValues = ref<Record<string, any>>({});

const gridOptions: VxeGridProps = {
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  align: 'left',
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await merchantList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'sysMerchantId',
  },
  cellConfig: {
    height: 62,
  },
  showOverflow: false,
  rowClassName: 'hover:cursor-pointer',
};

const [MerchantInfoDrawer, infoDrawerApi] = useVbenDrawer({
  connectedComponent: merchantInfoDrawer,
});

const { hasAccessByCodes } = useAccess();
const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      if (!hasAccessByCodes(['portal:merchant:edit'])) {
        return;
      }
      router.push(`/settings/merchant/${row.merchantId}`);
    },
  },
});

const [MerchantDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: merchantDrawer,
});

function handleAdd() {
  drawerApi.setData({});
  drawerApi.open();
}

// async function handleEdit(record: Recordable<any>) {
//   drawerApi.setData({ id: record.merchantId });
//   drawerApi.open();
// }

// async function handleDelete(row: Recordable<any>) {
//   await merchantRemove(row.sysMerchantId);
//   await tableApi.query();
// }

async function handleFormSubmit() {
  submitFormValues.value = cloneDeep(formValues.value);
  // 过滤空参数 空参数会导致查询结果异常
  const filterParams = pickBy(submitFormValues.value, (value) => !!value);
  submitFormValues.value = filterParams as any;
  await tableApi.reload();
}

async function handleReset() {
  formValues.value = cloneDeep(defaultValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

function handleEditStatus(status: 'disable' | 'enable', record: any) {
  const content =
    status === 'disable'
      ? $t('settings.merchant.disableContent')
      : $t('settings.merchant.enableContent');

  Modal.confirm({
    title: $t('pages.common.changeStatus'),
    content,
    centered: true,
    okButtonProps: { danger: true },
    onOk: async () => {
      if (status === 'disable') {
        await setMerchantDisable(record.merchantId);
      }
      if (status === 'enable') {
        await setMerchantEnable(record.merchantId);
      }
      await tableApi.query();
    },
  });
}

const router = useRouter();
function handleDropdownClick(record: any, menuInfo: MenuInfo) {
  switch (menuInfo.key) {
    case 'disable': {
      handleEditStatus('disable', record);
      break;
    }
    case 'enable': {
      handleEditStatus('enable', record);
      break;
    }
    case 'info': {
      // handleEdit(record);
      infoDrawerApi.setData({ record });
      infoDrawerApi.open();
      break;
    }
  }
}

function handleFieldHide(field: keyof FormVales) {
  // 提交数据和当前数据不一致 设置为相同的数据
  // 适用于输入了但没有点击提交的情况 直接关闭弹窗
  if (submitFormValues.value[field] !== formValues.value[field]) {
    formValues.value[field] = submitFormValues.value[field];
  }
}

const options = getDictOptions(DictEnum.sys_merchant_status);
function optionsFormatter(v: string) {
  return options.find((item) => item.dictValue === v)?.label ?? '';
}
</script>

<template>
  <div class="container flex flex-col">
    <PageTitle
      :title="$t('settings.merchant.title')"
      :with-margin-bottom="false"
    />
    <BasicTable class="mt-[20px] h-[calc(100vh-200px)]">
      <template #toolbar-actions>
        <div class="flex items-center gap-2">
          <InputSearch
            v-model:value="formValues.merchantId"
            class="w-[200px]"
            allow-clear
            :placeholder="$t('settings.merchant.id')"
            @search="handleFormSubmit"
          />
          <SearchPopover
            :field-name="$t('settings.merchant.name')"
            v-model:value="formValues.merchantName"
            :show-condition="() => !!formValues.merchantName"
            @hide="() => handleFieldHide('merchantName')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.merchantName"
              allow-clear
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('settings.merchant.status')"
            v-model:value="formValues.status"
            :show-condition="() => !!formValues.status"
            :formatter="optionsFormatter"
            @hide="() => handleFieldHide('status')"
            @submit="handleFormSubmit"
          >
            <Select
              v-model:value="formValues.status"
              :options="getDictOptions(DictEnum.sys_merchant_status)"
              allow-clear
              :placeholder="$t('ui.formRules.selectRequired')"
            />
          </SearchPopover>
          <ClearFilter @click="handleReset" />
        </div>
      </template>
      <template #toolbar-tools>
        <Space>
          <a-button
            type="primary"
            v-access:code="['portal:merchant:add']"
            @click="handleAdd"
          >
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
      <template #logo="{ row }">
        <Image
          :src="row.logoUrl ?? defaultMerchantLogo"
          :width="40"
          @click.stop=""
        />
      </template>
      <template #action="{ row }">
        <!-- 正常0 停用1 审核中2 审核失败3 -->
        <Dropdown placement="bottomRight">
          <template #overlay>
            <Menu @click="(info) => handleDropdownClick(row, info)">
              <!-- v-if="row.status === '1'" -->
              <MenuItem key="info">
                <span v-access:code="['portal:merchant:query']">
                  {{ $t('pages.common.info') }}
                </span>
              </MenuItem>
              <!-- 停用 可以改为启用 -->
              <MenuItem v-if="row.status === '1'" key="enable">
                <span v-access:code="['portal:merchant:activate']">
                  {{ $t('pages.common.actionActive') }}
                </span>
              </MenuItem>
              <!--  启用 可以改为停用 -->
              <MenuItem v-if="row.status === '0'" key="disable">
                <span v-access:code="['portal:merchant:disable']">
                  {{ $t('pages.common.actionDisabled') }}
                </span>
              </MenuItem>
            </Menu>
          </template>
          <!-- 正常状态才能修改 -->
          <!-- v-if="row.status === '0'" -->
          <MoreOutlined
            v-if="['0', '1', '2', '3'].includes(row.status)"
            class="rotate-90"
            @click.stop=""
          />
        </Dropdown>
      </template>
    </BasicTable>
    <MerchantDrawer @reload="tableApi.query()" />
    <MerchantInfoDrawer />
  </div>
</template>

<style scoped>
:deep(.vxe-grid) {
  padding: 0;
}
</style>
