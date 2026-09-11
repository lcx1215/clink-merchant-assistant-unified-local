<script setup lang="ts">
import type { FormInstance, Rule } from 'ant-design-vue/es/form';
import type { Dayjs } from 'dayjs';

import { computed, reactive, ref, watch } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Form, FormItem, RangePicker } from 'ant-design-vue';
import dayjs from 'dayjs';

import { billingFileRecordAdd } from '#/api/system/balance';
import { useMerchantStore } from '#/store/merchant';

import MerchantSelect from './merchant-select.vue';

const emit = defineEmits<{ reload: [] }>();

interface FormData {
  date: [Dayjs, Dayjs] | undefined;
  merchantIds: string[];
}

const formRef = ref<FormInstance>();

const formData = reactive<FormData>({
  date: undefined,
  merchantIds: [],
});

// MerchantSelect 内部使用了 FormItemRest 隔离了字段收集，
// 值变化不会触发 FormItem 的自动校验，这里手动重新校验
watch(
  () => formData.merchantIds,
  () => {
    formRef.value?.validateFields(['merchantIds']).catch(() => {});
  },
);

const rules: Record<string, Rule[]> = {
  merchantIds: [
    {
      required: true,
      message: $t('ui.formRules.selectRequired', [$t('balance.merchant')]),
      type: 'array',
      trigger: 'change',
    },
  ],
  date: [
    {
      required: true,
      message: $t('ui.formRules.selectRequired', [$t('balance.date')]),
      type: 'array',
      trigger: 'change',
    },
  ],
};

const presets = [
  { label: 'Last 7 Days', value: [dayjs().add(-7, 'd'), dayjs()] },
  { label: 'Last 14 Days', value: [dayjs().add(-14, 'd'), dayjs()] },
  { label: 'Last 30 Days', value: [dayjs().add(-30, 'd'), dayjs()] },
];

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  onConfirm: handleSubmit,
  onClosed: handleClosed,
});

async function handleSubmit() {
  try {
    modalApi.lock(true);
    const formValidate = (await formRef.value?.validate()) as FormData;

    const [start, end] = formValidate.date!;
    const requestData: any = {
      beginDay: start.format('YYYY-MM-DD 00:00:00'),
      endDay: end.format('YYYY-MM-DD 23:59:59'),
    };
    // 如果勾选 则添加  为0说明未勾选或无权限
    if (formValidate.merchantIds && formValidate.merchantIds.length > 0) {
      requestData.merchantIds = formValidate.merchantIds;
    }
    // api
    await billingFileRecordAdd(requestData);
    modalApi.close();
    emit('reload');
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

function handleClosed() {
  formRef.value?.resetFields();
}

const merchantStore = useMerchantStore();
const { hasAccessByRoles } = useAccess();
// 系统管理员/商户管理员有权限
const showMerchantField = computed(() => {
  return hasAccessByRoles(['system_admin', 'tenant_admin']);
});
const merchantOptions = computed(() => {
  return merchantStore.merchantList.map((i) => ({
    label: i.merchantName,
    value: i.merchantId,
  }));
});
</script>

<template>
  <BasicModal :title="$t('balance.generate')">
    <Form
      ref="formRef"
      :model="formData"
      :rules="rules"
      :label-col="{ style: { width: '120px' } }"
      layout="vertical"
    >
      <FormItem
        v-if="showMerchantField"
        :label="$t('balance.merchant')"
        name="merchantIds"
      >
        <MerchantSelect
          v-model="formData.merchantIds"
          :options="merchantOptions"
        />
      </FormItem>

      <FormItem :label="$t('balance.date')" name="date">
        <RangePicker
          v-model:value="formData.date"
          class="w-full"
          format="YYYY-MM-DD"
          :presets="presets"
        />
      </FormItem>
    </Form>
  </BasicModal>
</template>
