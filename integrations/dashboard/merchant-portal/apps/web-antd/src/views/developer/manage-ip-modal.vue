<!-- eslint-disable no-use-before-define -->
<!-- 这个功能真的超级复杂 -->

<script setup lang="tsx">
import type { SelectValue } from 'ant-design-vue/es/select';
import type { ColumnsType } from 'ant-design-vue/es/table';

import { reactive, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import {
  Input,
  InputNumber,
  message,
  Select,
  Switch,
  Table,
  TabPane,
  Tabs,
} from 'ant-design-vue';
import { debounce, uniqueId } from 'lodash-es';

import { apikeyUpdate, standardApikeyInfo } from '#/api/portal/apikey';

import { isIPv4, isValidAddress } from './ipv4';

const emit = defineEmits<{ reload: [] }>();

const enable = ref(false);

const [BasicModal, modalApi] = useVbenModal({
  title: $t('developer.manageIp'),
  class: 'w-[550px]',
  closeOnClickModal: false,
  fullscreenButton: false,
  confirmText: $t('developer.save'),
  onConfirm: handleConfirm,
  onCancel: handleCancel,
  onClosed: handleCancel,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    const { id } = modalApi.getData() as { id: number | string };
    const resp = await standardApikeyInfo(id);
    enable.value = resp.ipWhitelist !== null;
    if (resp.ipWhitelist !== null) {
      const ipList = JSON.parse(resp.ipWhitelist) as { ip: string }[];
      const transform = ipList.map((item) => {
        const [ip = '', cidr = ''] = item.ip.split('/');
        return {
          id: uniqueId(), // 确保id不重复
          ip,
          cidr,
          ipStatus: '',
          cidrStatus: '',
        } as IpRow;
      });
      dataSource.length = 0;
      dataSource.push(...transform);
    }
  },
});

// 校验类型
type ValidateStatus = '' | 'error' | 'warning';

interface IpRow {
  id: string; // 行编辑需要用到
  ip: string;
  cidr: string;
  ipStatus: ValidateStatus; // ip的校验状态
  cidrStatus: ValidateStatus; // cidr的校验状态
}

const columns: ColumnsType<IpRow> = [
  {
    title: $t('developer.ipAddress'),
    dataIndex: 'ip',
  },
  {
    title: 'CIDR',
    dataIndex: 'cidr',
  },
  {
    title: '',
    dataIndex: 'action',
    width: 50,
  },
];

const dataSource = reactive<IpRow[]>([]);

const multipleIpList = ref<string[]>([]);
const multipleIpIsError = ref(false);
const multipleIpErrorTips = ref<string[]>([]);
function multipleInputChange(value: SelectValue) {
  if (!value) {
    return;
  }
  multipleIpErrorTips.value = [];
  for (const item of value as string[]) {
    if (!isValidAddress(item)) {
      multipleIpIsError.value = true;
      multipleIpErrorTips.value.push($t('developer.wrongIpAddress', [item]));
      return;
    }
  }
  multipleIpIsError.value = false;
}
/**
 * 新增一行
 */
function handleAdd() {
  dataSource.push({
    id: uniqueId(), // 确保id不重复
    ip: '',
    cidr: '',
    ipStatus: '',
    cidrStatus: '',
  });
}

/**
 * 删除
 * @param record 行数据
 */
function handleDelete(record: any) {
  dataSource.splice(dataSource.indexOf(record), 1);
}

// ip编辑/失焦事件
const ipChangeOrBlur = debounce((record: any) => {
  // 判断是否为ipv4地址
  // eslint-disable-next-line unicorn/prefer-ternary
  if (
    // eslint-disable-next-line regexp/no-unused-capturing-group
    /^((25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(25[0-5]|2[0-4]\d|[01]?\d\d?)$/.test(
      record.ip,
    )
  ) {
    record.ipStatus = '';
  } else {
    record.ipStatus = 'error';
  }
}, 200);

// cidr编辑/失焦事件
const cidrChangeOrBlur = debounce((record: any) => {
  record.cidrStatus = record.cidr > 32 || record.cidr < 0 ? 'error' : '';
}, 200);

/**
 * 校验数据是否通过 否则抛出异常
 */
function validateInputTable() {
  for (const item of dataSource) {
    if (item.cidr && (Number(item.cidr) > 32 || Number(item.cidr) < 0)) {
      message.error($t('developer.cidrRangeTip'));
      throw new Error('Verification failed');
    }
    if (!item.ip || !isIPv4(item.ip)) {
      message.error($t('developer.enterCorrectIPv4Address'));
      throw new Error('Verification failed');
    }
  }
}

async function handleConfirm() {
  try {
    const { id } = modalApi.getData() as { id: number | string };
    if (
      enable.value &&
      (dataSource.length > 0 || multipleIpList.value.length > 0)
    ) {
      // 批量管理向左边同步数据
      if (currentTab.value === '2') {
        syncRightToLeft();
      }

      validateInputTable();

      // 需要判断包含cidr和不包含的情况
      const ipWhitelistObj = dataSource.map((item) => {
        return item.cidr ? { ip: `${item.ip}/${item.cidr}` } : { ip: item.ip };
      });
      const ipWhitelist = JSON.stringify(ipWhitelistObj);
      const requestData = {
        apikeyId: id,
        ipWhitelist,
      };
      await apikeyUpdate(requestData);
    } else {
      const requestData = {
        apikeyId: id,
        ipWhitelist: '[]',
      };
      await apikeyUpdate(requestData);
    }
    handleCancel();
    emit('reload');
  } catch (error) {
    console.error(error);
  }
}

function handleCancel() {
  // 清空reactive
  dataSource.length = 0;
  currentTab.value = '1';
  multipleIpList.value = [];
  multipleIpIsError.value = false;
  multipleIpErrorTips.value = [];
  modalApi.close();
}

const currentTab = ref('1');

// 右边向左边同步
function syncRightToLeft() {
  // 清空
  dataSource.length = 0;
  multipleIpList.value.forEach((item) => {
    if (item.includes('/')) {
      const [ip, cidr] = item.split('/');
      dataSource.push({
        id: uniqueId(),
        ip: ip!,
        cidr: cidr!,
        ipStatus: '',
        cidrStatus: '',
      });
    } else {
      dataSource.push({
        id: uniqueId(),
        ip: item,
        cidr: '',
        ipStatus: '',
        cidrStatus: '',
      });
    }
  });
}

function handleTabChange(activeKey: number | string) {
  // 右边向左边同步
  if (activeKey === '1') {
    syncRightToLeft();
  }
  // 左边向右边同步
  if (activeKey === '2') {
    multipleIpList.value = [];
    multipleIpIsError.value = false;
    multipleIpErrorTips.value = [];
    dataSource.forEach((item) => {
      if (item.cidr) {
        multipleIpList.value.push(`${item.ip}/${item.cidr}`);
      } else {
        multipleIpList.value.push(`${item.ip}`);
      }
    });
  }
}
</script>

<template>
  <BasicModal>
    <div class="flex flex-col p-4">
      <div class="flex gap-4">
        <Switch v-model:checked="enable" />
        <div class="flex flex-1 flex-col gap-[6px] text-sm">
          <div class="font-medium">
            {{ $t('developer.ipModalSubtitle') }}
          </div>
          <div class="text-[#8A8F9E]">
            {{ $t('developer.ipModalSubtitle2') }}
          </div>
          <div class="text-primary cursor-pointer font-medium">
            {{ $t('developer.ipLearnMore') }}
          </div>
        </div>
      </div>
      <Tabs
        v-if="enable"
        v-model:active-key="currentTab"
        class="mt-2"
        @change="handleTabChange"
      >
        <TabPane key="1" :tab="$t('developer.individualManagement')">
          <Table
            :columns="columns"
            :data-source="dataSource"
            :pagination="false"
            row-key="id"
            size="small"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.dataIndex === 'ip'">
                <Input
                  v-model:value="record.ip"
                  :status="record.ipStatus"
                  allow-clear
                  :placeholder="$t('ui.formRules.required')"
                  @blur="ipChangeOrBlur(record)"
                  @change="ipChangeOrBlur(record)"
                />
                <div v-if="record.ipStatus === 'error'" class="text-red-500">
                  {{ $t('developer.enterCorrectIPv4Address') }}
                </div>
              </template>
              <template v-if="column.dataIndex === 'cidr'">
                <InputNumber
                  v-model:value="record.cidr"
                  :status="record.cidrStatus"
                  allow-clear
                  class="w-full"
                  :placeholder="$t('ui.formRules.required')"
                  @blur="cidrChangeOrBlur(record)"
                  @change="cidrChangeOrBlur(record)"
                />
                <div v-if="record.cidrStatus === 'error'" class="text-red-500">
                  {{ $t('developer.cidrInputTip') }}
                </div>
              </template>
              <template v-if="column.dataIndex === 'action'">
                <div class="flex w-full items-center justify-end">
                  <a-button
                    danger
                    size="small"
                    type="link"
                    @click="handleDelete(record)"
                  >
                    {{ $t('pages.common.delete') }}
                  </a-button>
                </div>
              </template>
            </template>
          </Table>
          <a-button type="link">
            <div class="flex items-center gap-1" @click="handleAdd">
              <span class="icon-[ic--baseline-add]"></span>
              <span>{{ $t('pages.common.add') }}</span>
            </div>
          </a-button>
        </TabPane>
        <TabPane key="2" :tab="$t('developer.batchManagement')">
          <Select
            v-model:value="multipleIpList"
            :get-popup-container="getPopupContainer"
            :status="multipleIpIsError ? 'error' : ''"
            class="w-full"
            mode="tags"
            :placeholder="$t('developer.ipInputPlaceholder')"
            @change="multipleInputChange"
          />
          <div class="flex flex-col gap-1">
            <div
              v-for="item in multipleIpErrorTips"
              :key="item"
              class="text-red-500"
            >
              {{ item }}
            </div>
          </div>
        </TabPane>
      </Tabs>
      <div v-else class="mt-2 text-gray-500">
        {{ $t('developer.emptyIp') }}
      </div>
    </div>
  </BasicModal>
</template>

<style lang="scss" scoped>
:deep(td.ant-table-cell) {
  vertical-align: top;
}

/**
不需要浮层元素
*/
:deep(.ant-select-dropdown) {
  display: none;
}
</style>
