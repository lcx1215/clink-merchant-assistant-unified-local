<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { computed, onMounted, onUnmounted } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { InputNumber, InputSearch, RangePicker, Select } from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { merchantPayoutList } from '#/api/payout';
import { ClearFilter, SearchPopover, useSearchForm } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { emitter } from '../common';
import MerchantPayoutInfo from '../components/merchant-payout-info.vue';
import { cancelPayout } from './cancel';
import { columns } from './data';

interface FormVales {
  payoutId: string;
  payoutAmount: string;
  payoutStatus: string | undefined;
  date: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  payoutId: '',
  payoutAmount: '',
  payoutStatus: undefined,
  date: undefined,
};

const { formValues, submitFormValues, handleFormReset, handleFormSubmit } =
  useSearchForm({
    initialValues: defaultValues,
    onSubmit: () => tableApi.reload(),
    afterSubmit: () => tableApi.reload(),
    fieldMappingTime: [
      [
        'date',
        ['searchStartTime', 'searchEndTime'],
        ['YYYY-MM-DD 00:00:00', 'YYYY-MM-DD 23:59:59'],
      ],
    ],
  });

const payoutStatusOptins = getDictOptions(DictEnum.payout_order_status, true);
function payoutStatusFormatter(v: string) {
  return payoutStatusOptins.find((item) => item.dictValue === v)?.label ?? '';
}

function handleFieldHide(field: keyof FormVales) {
  // 没有设置值
  // if (!submitFormValues.value.paymentCurrency) {
  //   formValues.value.paymentCurrency = undefined;
  //   return;
  // }
  // 提交数据和当前数据不一致 设置为相同的数据
  // 适用于输入了但没有点击提交的情况 直接关闭弹窗
  if (submitFormValues.value[field] !== formValues.value[field]) {
    formValues.value[field] = submitFormValues.value[field];
  }
}

const dateComputed = computed(() => {
  if (
    submitFormValues.value.searchStartTime &&
    submitFormValues.value.searchEndTime
  ) {
    return [
      submitFormValues.value.searchStartTime,
      submitFormValues.value.searchEndTime,
    ];
  }
  return undefined;
});
function dateFormatter(v: [string, string]) {
  if (!v) {
    return '';
  }
  return v.map((item) => dayjs(item).format('YYYY-MM-DD')).join(' ~ ');
}

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  expandConfig: {
    iconOpen: 'vxe-icon-caret-right rotate90',
    iconClose: 'vxe-icon-caret-right',
    reserve: true,
    visibleMethod: ({ row }) => {
      return row.merchantDetails && row.merchantDetails.length > 0;
    },
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const resp = await merchantPayoutList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
        return resp;
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  columnConfig: {
    minWidth: 180,
  },
  align: 'left',
  showOverflow: true,
  cellConfig: {
    height: 60,
  },
  // rowClassName: 'hover:cursor-pointer',
};

onMounted(() => {
  emitter.on('payout', () => {
    tableApi.query();
  });
});

onUnmounted(() => {
  emitter.off('payout');
});

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

// const [AddBankModal, addBankModalApi] = useVbenModal({
//   connectedComponent: addBankModal,
// });
// function handleOpenAddBankModal() {
//   addBankModalApi.open();
// }

// 默认不显示
// const addedBankCard = ref(true);
// onMounted(async () => {
//   const resp = await merchantBankAccountList();
//   addedBankCard.value = resp.length > 0;
// });

// async function afterAddBank() {
//   // const resp = await merchantBankAccountList();
//   // addedBankCard.value = resp.length > 0;
// }

/**
 * 取消提现
 * @param payoutId 取消提现
 */
function handleCancelPayout(payoutId: string) {
  cancelPayout(payoutId, () => {
    tableApi.query();
    // 取消提现 事件
    emitter.emit('cancelPayout');
  });
}
</script>

<template>
  <div class="flex flex-col">
    <BasicTable class="h-[calc(100vh-190px)]">
      <template #toolbar-actions>
        <div class="flex flex-wrap items-center gap-2">
          <InputSearch
            v-model:value="formValues.payoutId"
            allow-clear
            class="w-[260px]"
            placeholder="Payout ID"
            @search="handleFormSubmit"
          />
          <SearchPopover
            field-name="Date"
            @submit="handleFormSubmit"
            v-model:value="dateComputed"
            :show-condition="() => !!dateComputed"
            :formatter="dateFormatter"
          >
            <RangePicker v-model:value="formValues.date" allow-clear />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('subscriptions.amount')"
            v-model:value="formValues.payoutAmount"
            :show-condition="() => !!formValues.payoutAmount"
            @hide="() => handleFieldHide('payoutAmount')"
            @submit="handleFormSubmit"
          >
            <InputNumber
              v-model:value="formValues.payoutAmount"
              :min="0"
              :allow-clear="true"
              class="w-full"
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('pages.common.status')"
            v-model:value="formValues.payoutStatus"
            :show-condition="() => !!formValues.payoutStatus"
            :formatter="payoutStatusFormatter"
            @hide="() => handleFieldHide('payoutStatus')"
            @submit="handleFormSubmit"
          >
            <Select
              :options="payoutStatusOptins"
              allow-clear
              v-model:value="formValues.payoutStatus"
              class="w-full"
              :placeholder="$t('ui.formRules.selectRequired')"
            />
          </SearchPopover>
          <ClearFilter @click="handleFormReset" />
        </div>
      </template>
      <template #actions="{ row }">
        <a-button
          :disabled="row.payoutStatus !== 0"
          size="small"
          v-access:code="['balance:payout:cancel']"
          @click="handleCancelPayout(row.payoutId)"
        >
          {{ $t('balance.cancel.cancelButton') }}
        </a-button>
      </template>

      <template #expand_content="{ row }">
        <MerchantPayoutInfo :data="row.merchantDetails" />
      </template>
    </BasicTable>
    <!-- <AddBankModal @reload="afterAddBank" /> -->
  </div>
</template>

<style lang="scss" scoped>
.payouts-title {
  font-size: 24px;
  font-weight: 600;
  line-height: 34px;
}

.desc-label {
  @apply w-[130px] text-sm text-[#838999];
}

.desc-content {
  @apply text-sm text-[#30343D];
}

// 空数据隐藏分页
:deep(.vxe-grid) {
  &:has(.vxe-table.is--empty) {
    .vxe-grid--pager-wrapper {
      display: none;
    }
  }
}
</style>
