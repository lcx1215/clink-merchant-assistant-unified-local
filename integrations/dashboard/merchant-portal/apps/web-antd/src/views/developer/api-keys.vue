<script setup lang="tsx">
import type { MenuInfo } from 'ant-design-vue/es/menu/src/interface';
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { StandardKey } from '#/api/portal/apikey/model';

import { computed, onMounted, ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { MoreOutlined } from '@ant-design/icons-vue';
import { useClipboard } from '@vueuse/core';
import {
  Dropdown,
  Menu,
  MenuItem,
  message,
  Modal,
  Table,
  Tooltip,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import duration from 'dayjs/plugin/duration';
import relativeTime from 'dayjs/plugin/relativeTime';

import {
  standardApikeyAdd,
  standardApikeyDelete,
  standardApikeyList,
} from '#/api/portal/apikey';
import { LocalTimeTooltip } from '#/components/common';
import { useCopy } from '#/utils/hooks';

import { downloadAndAlertKey } from './helper';
import manageIpModal from './manage-ip-modal.vue';
import rollApiKeysModal from './roll-api-keys-modal.vue';

dayjs.extend(duration);
dayjs.extend(relativeTime);

const { copy } = useClipboard({ legacy: true });

const columns: ColumnsType = [
  {
    title: $t('developer.keyTitle'),
    dataIndex: 'apikeyName',
    width: 260,
    customRender({ record }) {
      return (
        <div
          class="flex flex-col items-baseline text-[13px]"
          style={{ fontFamily: 'monospace' }}
        >
          <div>{record.apikeyName}</div>
          {record.expiryTime && (
            <div class="text-red-600">
              expires at UTC <LocalTimeTooltip value={record.expiryTime} />
            </div>
          )}
        </div>
      );
    },
  },
  {
    title: $t('developer.token'),
    dataIndex: 'keyValue',
    maxWidth: 600,
    customRender({ record }) {
      // 密文（含 * 掩码，生产环境默认态）不可复制，仅展示文本；明文才保留复制令牌交互
      // 空值按掩码处理，避免渲染可点复制的空 token
      const masked = !record.keyValue || record.keyValue.includes('*');
      if (masked) {
        return (
          <div
            class="text-[13px]"
            style={{
              wordBreak: 'break-word',
              fontFamily: 'monospace',
            }}
          >
            {record.keyValue}
          </div>
        );
      }
      async function handleCopy() {
        await copy(record.keyValue);
        message.success($t('developer.copySuccess'));
      }
      // 使用等宽字体monospace
      return (
        <Tooltip placement="top" title={$t('developer.copyToken')}>
          <div
            class="cursor-pointer text-[13px]"
            onClick={handleCopy}
            style={{
              wordBreak: 'break-word',
              fontFamily: 'monospace',
            }}
          >
            {record.keyValue}
          </div>
        </Tooltip>
      );
    },
  },
  {
    title: $t('developer.lastUsed'),
    dataIndex: 'updateTime',
    width: 200,
    customRender: ({ value }) => {
      if (value) {
        return <LocalTimeTooltip value={value} />;
      }
      return '-';
    },
  },
  {
    title: $t('developer.createTime'),
    dataIndex: 'createTime',
    width: 200,
    customRender: ({ value }) => {
      return <LocalTimeTooltip value={value} />;
    },
  },
  {
    title: $t('pages.common.action'),
    dataIndex: 'action',
    minWidth: 60,
    align: 'left',
  },
];

const [ManageIpModal, manageIpModalApi] = useVbenModal({
  connectedComponent: manageIpModal,
});

function handleManageIp(record: any) {
  manageIpModalApi.setData({ id: record.apikeyId });
  manageIpModalApi.open();
}

function handleDelete(_record: any) {
  Modal.confirm({
    title: $t('pages.common.tip'),
    centered: true,
    okButtonProps: { danger: true },
    content: $t('developer.confirmDelete'),
    onOk: async () => {
      await standardApikeyDelete([_record.apikeyId]);
      await reloadData();
    },
  });
}

const [RollApiKeysModal, rollApiKeysModalApi] = useVbenModal({
  connectedComponent: rollApiKeysModal,
});
function handleRollApiKeys(record: any) {
  rollApiKeysModalApi.setData({ id: record.apikeyId });
  rollApiKeysModalApi.open();
}

const dataSource = ref<StandardKey[]>([]);
const loading = ref(false);
async function reloadData() {
  loading.value = true;
  try {
    const resp = await standardApikeyList();
    dataSource.value = resp.rows;
  } finally {
    loading.value = false;
  }
}

onMounted(reloadData);

const { copyText } = useCopy();
async function handleInit() {
  Modal.confirm({
    title: $t('pages.common.tip'),
    centered: true,
    content: $t('developer.confirmInitStandardKey'),
    onOk: async () => {
      const resp = await standardApikeyAdd();
      await reloadData();
      const skContent =
        resp.find((item) => item.keyType === 'SK')?.keyValue ?? '';
      downloadAndAlertKey({
        keyContent: skContent,
        onCopy: () => {
          copyText(skContent);
        },
      });
    },
  });
}

const { hasAccessByCodes } = useAccess();
/**
 * length为0 可以新增标准密钥
 */
const canInit = computed(
  () =>
    dataSource.value.length === 0 && hasAccessByCodes(['portal:apikey:add']),
);

const handleDropdownClick = (record: any, info: MenuInfo) => {
  switch (info.key) {
    case 'ip': {
      handleManageIp(record);
      break;
    }
    case 'pk-delete':
    case 'sk-delete': {
      handleDelete(record);
      break;
    }
    case 'roll': {
      handleRollApiKeys(record);
      break;
    }
  }
};
</script>

<template>
  <div class="flex flex-col">
    <div class="mb-[26px] mt-[10px] flex items-center justify-between">
      <div class="flex items-center gap-4">
        <span class="text-[18px] font-semibold">
          {{ $t('developer.standardKey') }}
        </span>
        <span class="text-sm text-[#8A8F9E]">
          {{ $t('developer.standardKeyHelp') }}
        </span>
        <a
          href="https://docs.clinkbill.com/integration#api-keys"
          class="text-primary"
          target="_blank"
        >
          {{ $t('developer.learnMore') }}
        </a>
      </div>
      <a-button v-if="canInit" type="primary" @click="handleInit">
        {{ $t('developer.initStandardKey') }}
      </a-button>
    </div>
    <!-- table -->
    <Table
      :columns="columns"
      :data-source="dataSource"
      :loading="loading"
      :pagination="false"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'action'">
          <Dropdown placement="bottomRight">
            <template #overlay>
              <Menu
                :get-popup-container="getPopupContainer"
                @click="(info) => handleDropdownClick(record, info)"
              >
                <MenuItem key="roll">
                  <div v-access:code="['portal:apikey:roll']">
                    {{ $t('developer.rollKey') }}
                  </div>
                </MenuItem>
                <!-- SK才显示 -->
                <MenuItem v-if="record.keyType === 'SK'" key="ip">
                  <div v-access:code="['portal:apikey:edit']">
                    {{ $t('developer.manageIp') }}
                  </div>
                </MenuItem>
                <MenuItem
                  v-if="record.keyType === 'PK' && record.expiryTime"
                  key="pk-delete"
                >
                  <div
                    v-access:code="['portal:apikey:remove']"
                    class="text-red-500"
                  >
                    {{ $t('pages.common.delete') }}
                  </div>
                </MenuItem>
                <MenuItem
                  v-if="record.keyType === 'SK' && record.expiryTime"
                  key="sk-delete"
                >
                  <div
                    v-access:code="['portal:apikey:remove']"
                    class="text-red-500"
                  >
                    {{ $t('pages.common.delete') }}
                  </div>
                </MenuItem>
              </Menu>
            </template>
            <template #default>
              <MoreOutlined class="mr-3 rotate-90 text-[20px]" />
            </template>
          </Dropdown>
        </template>
      </template>
    </Table>
    <ManageIpModal />
    <RollApiKeysModal @reload="reloadData" />
  </div>
</template>

<style scoped>
/**
跟原型图一致 顶部对齐
*/
:deep(.ant-table-cell) {
  vertical-align: top;
}
</style>
