<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { InputNumber, RangePicker, Select } from 'ant-design-vue';
import dayjs from 'dayjs';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { couponList } from '#/api/product/coupon';
import { ClearFilter, SearchPopover, useSearchForm } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { columns } from './data';
import { useCouponEvent } from './event';

interface FormVales {
  duration: string | undefined;

  percentStart: string; // 开始金额
  percentEnd: string; // 结束金额
  percentComparison: string | undefined; // 金额条件
  // 最大兑换 条件
  maxRedemptionStart: string;
  maxRedemptionEnd: string;
  maxRedemptionComparison: string | undefined;

  date: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  duration: undefined,
  percentStart: '', // 金额
  percentEnd: '',
  percentComparison: undefined, // 金额条件
  date: undefined,

  maxRedemptionStart: '',
  maxRedemptionEnd: '',
  maxRedemptionComparison: undefined,
};

const { formValues, submitFormValues, handleFormReset, handleFormSubmit } =
  useSearchForm({
    initialValues: defaultValues,
    onSubmit: () => {
      tableApi.reload();
    },
    afterSubmit: () => tableApi.reload(),
    fieldMappingTime: [
      [
        'date',
        ['validPeriodEndRangeStart', 'validPeriodEndRangeEnd'],
        ['YYYY-MM-DD 00:00:00', 'YYYY-MM-DD 23:59:59'],
      ],
    ],
  });
/**
 * 是否为金额区间
 */
const isMaxRedemptionComparisonBetween = computed(
  () => formValues.value.maxRedemptionComparison === 'BETWEEN',
);

/**
 * 移除金额条件
 */
function removeMaxRedemptionComparisonCondition() {
  formValues.value.maxRedemptionComparison = undefined;
  formValues.value.maxRedemptionStart = '';
  formValues.value.maxRedemptionEnd = '';
}
function handleMaxRedemptionComparisonChange() {
  formValues.value.maxRedemptionStart = '';
  formValues.value.maxRedemptionEnd = '';
}

const computedMaxRedemptionComparison = computed(() => {
  if (
    !submitFormValues.value.maxRedemptionComparison &&
    !submitFormValues.value.maxRedemptionStart
  ) {
    return '';
  }
  const type =
    amountTypeOptions.find(
      (item) => item.value === submitFormValues.value.maxRedemptionComparison,
    )?.label ?? '';
  // 区间
  if (submitFormValues.value.maxRedemptionComparison === 'BETWEEN') {
    return `${submitFormValues.value.maxRedemptionStart} - ${submitFormValues.value.maxRedemptionEnd}`;
  }
  // 非区间
  return `${type} ${submitFormValues.value.maxRedemptionStart}`;
});

/**
 * 是否为金额区间
 */
const isPercentBetween = computed(
  () => formValues.value.percentComparison === 'BETWEEN',
);

/**
 * 移除金额条件
 */
function removeAmountCondition() {
  formValues.value.percentComparison = undefined;
  formValues.value.percentStart = '';
  formValues.value.percentEnd = '';
}
function handleAmountTypeChange() {
  formValues.value.percentStart = '';
  formValues.value.percentEnd = '';
}

const amountTypeOptions = getDictOptions(DictEnum.amount_type);
const computedAmount = computed(() => {
  if (
    !submitFormValues.value.percentComparison &&
    !submitFormValues.value.percentStart
  ) {
    return '';
  }
  const type =
    amountTypeOptions.find(
      (item) => item.value === submitFormValues.value.percentComparison,
    )?.label ?? '';
  // 区间
  if (submitFormValues.value.percentComparison === 'BETWEEN') {
    return `${submitFormValues.value.percentStart} - ${submitFormValues.value.percentEnd}`;
  }
  // 非区间
  return `${type} ${submitFormValues.value.percentStart}`;
});

const durationOptins = getDictOptions(DictEnum.coupon_duration_type);
function durationFormatter(v: string) {
  return durationOptins.find((item) => item.dictValue === v)?.label ?? '';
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
    submitFormValues.value.validPeriodEndRangeStart &&
    submitFormValues.value.validPeriodEndRangeEnd
  ) {
    return [
      dayjs(submitFormValues.value.validPeriodEndRangeStart).format(
        'YYYY-MM-DD',
      ),
      dayjs(submitFormValues.value.validPeriodEndRangeEnd).format('YYYY-MM-DD'),
    ];
  }
  return undefined;
});
function dateFormatter(v: [string, string]) {
  if (!v) {
    return '';
  }
  return v.join(' - ');
}

const { hasAccessByCodes } = useAccess();

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const resp = await couponList({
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
  rowClassName: hasAccessByCodes(['promo:coupon:get']) ? 'cursor-pointer' : '',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      if (!hasAccessByCodes(['promo:coupon:get'])) {
        console.warn('没有 promo:coupon:get 权限');
        return;
      }
      handleToInfo(row.couponId);
    },
  },
});

useCouponEvent('query', () => tableApi?.query?.());

const router = useRouter();
function handleAdd() {
  router.push('/products/coupon/add');
}

function handleToInfo(id: string) {
  router.push(`/products/coupon/details/${id}`);
}
</script>

<template>
  <div class="flex flex-col">
    <BasicTable class="h-[calc(100vh-200px)]">
      <template #toolbar-actions>
        <div class="flex flex-wrap items-center gap-2">
          <SearchPopover
            :field-name="$t('product.coupon.percentOff')"
            v-model:value="computedAmount"
            :show-condition="() => !!computedAmount"
            @submit="handleFormSubmit"
          >
            <div class="flex w-[260px] flex-col gap-2">
              <Select
                v-model:value="formValues.percentComparison"
                :options="amountTypeOptions"
                allow-clear
                class="w-full"
                :placeholder="$t('ui.formRules.selectRequired')"
                @select="handleAmountTypeChange"
              />
              <InputNumber
                :min="0"
                v-if="!isPercentBetween"
                v-model:value="formValues.percentStart"
                allow-clear
                class="w-full"
                :placeholder="$t('ui.formRules.required')"
              />
              <!-- 区间搜索 -->
              <div v-if="isPercentBetween" class="flex items-center gap-2">
                <InputNumber
                  :min="0"
                  v-model:value="formValues.percentStart"
                  allow-clear
                  class="w-full"
                  :placeholder="$t('ui.formRules.required')"
                />
                <span>{{ $t('transaction.and') }}</span>
                <InputNumber
                  :min="0"
                  v-model:value="formValues.percentEnd"
                  allow-clear
                  class="w-full"
                  :placeholder="$t('ui.formRules.required')"
                />
              </div>
              <a-button size="middle" @click="removeAmountCondition">
                {{ $t('pages.common.reset') }}
              </a-button>
            </div>
          </SearchPopover>

          <SearchPopover
            :field-name="$t('product.coupon.maxExchangeQuantity')"
            v-model:value="computedMaxRedemptionComparison"
            :show-condition="() => !!computedMaxRedemptionComparison"
            @submit="handleFormSubmit"
          >
            <div class="flex w-[260px] flex-col gap-2">
              <Select
                v-model:value="formValues.maxRedemptionComparison"
                :options="amountTypeOptions"
                allow-clear
                class="w-full"
                :placeholder="$t('ui.formRules.selectRequired')"
                @select="handleMaxRedemptionComparisonChange"
              />
              <InputNumber
                :min="0"
                v-if="!isMaxRedemptionComparisonBetween"
                v-model:value="formValues.maxRedemptionStart"
                allow-clear
                class="w-full"
                :placeholder="$t('ui.formRules.required')"
              />
              <!-- 区间搜索 -->
              <div
                v-if="isMaxRedemptionComparisonBetween"
                class="flex items-center gap-2"
              >
                <InputNumber
                  :min="0"
                  v-model:value="formValues.maxRedemptionStart"
                  allow-clear
                  class="w-full"
                  :placeholder="$t('ui.formRules.required')"
                />
                <span>{{ $t('transaction.and') }}</span>
                <InputNumber
                  :min="0"
                  v-model:value="formValues.maxRedemptionEnd"
                  allow-clear
                  class="w-full"
                  :placeholder="$t('ui.formRules.required')"
                />
              </div>
              <a-button
                size="middle"
                @click="removeMaxRedemptionComparisonCondition"
              >
                {{ $t('pages.common.reset') }}
              </a-button>
            </div>
          </SearchPopover>

          <SearchPopover
            :field-name="$t('product.coupon.duration')"
            v-model:value="formValues.duration"
            :show-condition="() => !!formValues.duration"
            :formatter="durationFormatter"
            @hide="() => handleFieldHide('duration')"
            @submit="handleFormSubmit"
          >
            <Select
              :options="durationOptins"
              allow-clear
              v-model:value="formValues.duration"
              class="w-full"
              :placeholder="$t('ui.formRules.selectRequired')"
            />
          </SearchPopover>

          <SearchPopover
            :field-name="$t('product.coupon.redemptionDate')"
            v-model:value="dateComputed"
            :show-condition="() => !!dateComputed"
            :formatter="dateFormatter"
            @submit="handleFormSubmit"
          >
            <RangePicker
              v-model:value="formValues.date"
              allow-clear
              value-format="YYYY-MM-DD"
            />
          </SearchPopover>

          <ClearFilter @click="handleFormReset" />
        </div>
      </template>

      <template #toolbar-tools>
        <a-button
          v-if="hasAccessByCodes(['promo:coupon:add'])"
          type="primary"
          @click="handleAdd"
        >
          {{ $t('pages.common.add') }}
        </a-button>
      </template>
    </BasicTable>
  </div>
</template>
