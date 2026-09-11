<script setup lang="tsx">
import { computed, ref, useTemplateRef } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { Tag } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  merchantAdd,
  merchantInfo,
  merchantTimezone,
  merchantUpdate,
  subjectOfTenant,
} from '#/api/portal/merchant';
import { tenantUserList } from '#/api/user';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { COMPANY_ADD, companyAddOption, drawerSchema } from './data';
import MerchantExtraForm from './setting/components/merchant-extra-form.vue';

const emit = defineEmits<{ reload: [] }>();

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
  schema: drawerSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2',
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [BasicDrawer, drawerApi] = useVbenDrawer({
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onBeforeClose,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { id } = drawerApi.getData() as { id?: number | string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      const record = await merchantInfo(id);
      await formApi.setValues(record);
    }

    // 初始化用户选择 时区选择 企业信息选择
    await Promise.all([
      setupUserSelect(),
      setupTimezoneOptions(),
      setupCompanyInfo(),
    ]);

    formApi.updateSchema([
      {
        fieldName: 'merchantId',
        componentProps: {
          disabled: isUpdate.value,
        },
      },
    ]);
    await markInitialized();

    drawerApi.drawerLoading(false);
  },
});

async function setupUserSelect() {
  const resp = await tenantUserList();
  const options = resp.rows.map((item: any) => ({
    label: item.nickName,
    value: item.userId,
    // 禁用
    disabled: item.status === '1',
  }));
  formApi.updateSchema([
    {
      fieldName: 'contactId',
      componentProps: {
        options,
      },
    },
  ]);
}

async function setupTimezoneOptions() {
  const resp = await merchantTimezone();
  formApi.updateSchema([
    {
      fieldName: 'timezone',
      componentProps: {
        options: resp.map((item) => ({
          label: item,
          value: item,
        })),
      },
    },
  ]);
}

// 企业信息选择
async function setupCompanyInfo() {
  const resp = await subjectOfTenant();
  const options = resp.map((item) => ({
    label: (
      <div class="flex items-center gap-2">
        <span>{item.entityName}</span>
        {item.defaultFlag === 1 && <Tag color="blue">Default</Tag>}
      </div>
    ),
    value: item.entityId,
  }));
  options.push(companyAddOption() as any);
  formApi.updateSchema([
    {
      fieldName: 'entityId',
      componentProps: {
        options,
      },
    },
  ]);

  // 设置默认选中
  const found = resp.find((item) => item.defaultFlag === 1);
  if (found) {
    formApi.setFieldValue('entityId', found.entityId);
  }
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    // 主体不同 新增主体信息
    if (data.entityId === COMPANY_ADD) {
      const extraData = await extraFormRef.value?.validateForm();
      data.entity = extraData;
      Reflect.deleteProperty(data, 'entityId');
    }
    await (isUpdate.value ? merchantUpdate(data) : merchantAdd(data));
    resetInitialized();
    emit('reload');
    drawerApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    drawerApi.lock(false);
  }
}

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
}

const extraFormRef = useTemplateRef('extraFormRef');
</script>

<template>
  <BasicDrawer :title="title" class="w-[600px]">
    <BasicForm>
      <template #extra>
        <MerchantExtraForm ref="extraFormRef" />
      </template>
    </BasicForm>
  </BasicDrawer>
</template>

<style lang="scss" scoped>
:deep(.ant-divider) {
  margin: 8px 0;
}
</style>
