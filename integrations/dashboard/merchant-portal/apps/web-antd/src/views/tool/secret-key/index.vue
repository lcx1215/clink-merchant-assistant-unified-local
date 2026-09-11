<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { ref, useTemplateRef } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { kmsList } from '#/api/kms';

import { columns, querySchema } from './data';
import DecryptionModal from './decryption-modal.vue';
import secretKeyDrawer from './secret-key-drawer.vue';
import SecretKeyGenerateModal from './secret-key-generate-modal.vue';
import secretKeyInfoDrawer from './secret-key-info-drawer.vue';
import SecretSaltModal from './secret-salt-modal.vue';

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
  },
  columns,
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        return await kmsList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...formValues,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  id: 'tools-apikey-index',
  rowClassName: 'hover:cursor-pointer',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      handleInfo(row);
    },
  },
});
const [SecretKeyDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: secretKeyDrawer,
});

function handleAdd() {
  drawerApi.setData({});
  drawerApi.open();
}

async function handleEdit(record: any) {
  drawerApi.setData({ id: record.id });
  drawerApi.open();
}

/**
 * 详情
 */
const [SecretKeyInfoDrawer, secretKeyInfoDrawerApi] = useVbenDrawer({
  connectedComponent: secretKeyInfoDrawer,
});
function handleInfo(record: any) {
  secretKeyInfoDrawerApi.setData({ id: record.id });
  secretKeyInfoDrawerApi.open();
}

/**
 * 生成密钥
 */
const showGenerateModal = ref(false);
function handleGenrateKey() {
  showGenerateModal.value = true;
}

const decryptModalRef = useTemplateRef('decryptModalRef');
function handleDecrypt(row: any) {
  decryptModalRef.value?.openModal(row.id);
}

const saltModalRef = useTemplateRef('saltModalRef');
function openSaltModal() {
  console.log('openSaltModal');
  console.log(saltModalRef.value);
  saltModalRef.value?.openModal();
}
</script>

<template>
  <div class="h-[calc(100vh-150px)] overflow-hidden">
    <BasicTable table-title="密钥列表">
      <template #toolbar-tools>
        <Space>
          <a-button v-access:code="['kms:key:salt']" @click="openSaltModal">
            盐值加密
          </a-button>
          <a-button v-access:code="['kms:key:crate']" @click="handleGenrateKey">
            生成密钥
          </a-button>
          <a-button
            v-access:code="['kms:key:add']"
            type="primary"
            @click="handleAdd"
          >
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
      <template #action="{ row }">
        <Space>
          <ghost-button
            v-access:code="['kms:key:edit']"
            @click.stop="handleEdit(row)"
          >
            {{ $t('pages.common.edit') }}
          </ghost-button>
          <ghost-button
            v-access:code="['kms:key:encrypt', 'kms:key:decrypt']"
            @click.stop="handleDecrypt(row)"
          >
            加解密
          </ghost-button>
        </Space>
      </template>
    </BasicTable>
    <SecretKeyDrawer @reload="tableApi.query()" />
    <SecretKeyInfoDrawer />
    <DecryptionModal ref="decryptModalRef" />
    <SecretKeyGenerateModal v-model:open="showGenerateModal" />
    <SecretSaltModal ref="saltModalRef" />
  </div>
</template>
