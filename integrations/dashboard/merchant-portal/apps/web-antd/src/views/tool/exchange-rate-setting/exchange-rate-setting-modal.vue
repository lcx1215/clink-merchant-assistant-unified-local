<script setup lang="ts">
import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Alert, Input } from 'ant-design-vue';
import { cloneDeep } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { merchantList } from '#/api/portal/merchant';
import { chanelConfigInfo } from '#/api/settings/chanel-config';
import { exchangeRateSettingAdd } from '#/api/tool/exchange-rate-setting';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { modalSchema } from './data';

const emit = defineEmits<{
  reload: [];
}>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    formItemClass: 'col-span-2',
    labelWidth: 80,
    componentProps: {
      class: 'w-full',
      allowClear: true,
    },
  },
  schema: modalSchema(),
  showDefaultActions: false,
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onBeforeClose,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id?: string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      const record = await chanelConfigInfo(id);
      await formApi.setValues(record);
    }
    await initMerchantSelect();
    await markInitialized();

    modalApi.modalLoading(false);
  },
});

async function initMerchantSelect() {
  const resp = await merchantList();
  const options = resp.rows.map((item) => ({
    label: item.merchantName,
    value: item.merchantId,
  }));
  formApi.updateSchema([
    {
      fieldName: 'ownerId',
      componentProps: {
        options,
      },
    },
  ]);
}

async function handleConfirm() {
  try {
    modalApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    // 只有新增场景
    if (!isUpdate.value) {
      await exchangeRateSettingAdd(data);
    }
    resetInitialized();
    emit('reload');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
}
</script>

<template>
  <BasicModal :title="title">
    <BasicForm>
      <template #point="slotProps">
        <div class="flex flex-col gap-2">
          <Input
            v-bind="slotProps"
            :placeholder="$t('ui.formRules.required')"
          />
          <Alert
            message="Example: With 150 basis points markup, a EUR to USD conveersion at base rate 1.1000 becomes 1.1165 (1.50%markup applied)."
            show-icon
          />
        </div>
      </template>
    </BasicForm>
  </BasicModal>
</template>

<style scoped lang="scss">
:deep(.ant-alert-info) {
  background-color: #e6f4ff;
  border: 1px solid #91caff;
}

:deep(.ant-alert-info .ant-alert-icon) {
  color: #1890ff;
}
</style>
