<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Page, useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';

import { Input, InputSearch, RangePicker, Select } from 'ant-design-vue';
import dayjs from 'dayjs';
import { cloneDeep, pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { customerList } from '#/api/customer';
import { PaymentTypeDisplay } from '#/components/payment-type';
import { ClearFilter, SearchPopover } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import customerDrawer from './customer-drawer.vue';
import { columns } from './data';
import { useCustomerEvent } from './event.js';

interface FormValues {
  customerId: string;
  email: string;
  customerName: string;
  status: string | undefined;
  date: [string, string] | undefined;
}

const defaultValues: FormValues = {
  customerId: '',
  email: '',
  customerName: '',
  status: undefined,
  date: undefined,
};

/**
 * 这里用于表单绑定
 */
const formValues = ref<FormValues>(cloneDeep(defaultValues));

const submitFormValues = ref<Record<string, any>>({});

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
        return await customerList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  id: 'customer-index',
  rowClassName: 'hover:cursor-pointer',
};

const router = useRouter();
const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      router.push({ path: `/customers/details/${row.customerId}` });
    },
  },
});

async function handleFormSubmit() {
  submitFormValues.value = cloneDeep(formValues.value);
  console.log('submitFormValues', submitFormValues.value);
  // 格式化区间参数
  if (formValues.value.date?.[0] && formValues.value.date?.[1]) {
    submitFormValues.value.createTimeFrom = dayjs(
      formValues.value.date[0],
    ).format('YYYY-MM-DD');
    submitFormValues.value.createTimeTo = dayjs(
      formValues.value.date[1],
    ).format('YYYY-MM-DD');
  }
  // 过滤空参数 空参数会导致查询结果异常
  const filterParams = pickBy(submitFormValues.value, (value) => !!value);
  submitFormValues.value = filterParams as any;
  Reflect.deleteProperty(submitFormValues.value, 'date');
  await tableApi.reload();
}

async function handleReset() {
  formValues.value = cloneDeep(defaultValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

const [CustomerDrawer, customerDrawerApi] = useVbenDrawer({
  connectedComponent: customerDrawer,
});

function handleAdd() {
  customerDrawerApi.setData({});
  customerDrawerApi.open();
}

function handleFieldHide(field: keyof FormValues) {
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

const customerValidPaymentTypeOptions = getDictOptions(
  DictEnum.customer_valid_payment_type,
);
function customerValidPaymentTypeFormatter(v: string) {
  return (
    customerValidPaymentTypeOptions.find((item) => item.value === v)?.label ??
    ''
  );
}

const dateComputed = computed(() => {
  if (
    submitFormValues.value.createTimeFrom &&
    submitFormValues.value.createTimeTo
  ) {
    return [
      submitFormValues.value.createTimeFrom,
      submitFormValues.value.createTimeTo,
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

useCustomerEvent('query', () => {
  tableApi?.reload?.();
});
</script>

<template>
  <Page :auto-content-height="true">
    <BasicTable>
      <template #toolbar-actions>
        <div class="flex flex-wrap items-center gap-2">
          <InputSearch
            v-model:value="formValues.customerId"
            allow-clear
            class="w-[200px]"
            :placeholder="$t('customer.customerId')"
            @search="handleFormSubmit"
          />
          <SearchPopover
            :field-name="$t('customer.email')"
            v-model:value="formValues.email"
            :show-condition="() => !!formValues.email"
            @hide="() => handleFieldHide('email')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.email"
              allow-clear
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('customer.name')"
            v-model:value="formValues.customerName"
            :show-condition="() => !!formValues.customerName"
            @hide="() => handleFieldHide('customerName')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.customerName"
              allow-clear
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('customer.validPaymentMethods')"
            v-model:value="formValues.status"
            :show-condition="() => !!formValues.status"
            @hide="() => handleFieldHide('status')"
            :formatter="customerValidPaymentTypeFormatter"
            @submit="handleFormSubmit"
          >
            <Select
              v-model:value="formValues.status"
              :options="customerValidPaymentTypeOptions"
              allow-clear
              :placeholder="$t('ui.formRules.selectRequired')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('customer.createTime')"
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
          <ClearFilter @click="handleReset" />
        </div>
      </template>
      <template #toolbar-tools>
        <a-button
          v-access:code="['wallet:customer:add']"
          type="primary"
          @click="handleAdd"
        >
          {{ $t('pages.common.add') }}
        </a-button>
      </template>
      <template #defaultPayment="{ row }">
        <!-- 未绑定paymentInstrumentType为空 -->
        <div v-if="row.paymentInstrumentType" class="flex items-center gap-1">
          <PaymentTypeDisplay
            :card-last-four="row.cardLastFour"
            :card-scheme="row.cardScheme"
            :payment-method-type="row.paymentInstrumentType"
          />
        </div>
        <div v-else>-</div>
      </template>
    </BasicTable>
    <CustomerDrawer @reload="tableApi.query()" />
  </Page>
</template>
