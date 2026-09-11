<script setup lang="ts">
import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { Select, Skeleton } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  subjectPlatformaList,
  tenantAdd,
  tenantInfo,
  tenantUpdate,
} from '#/api/system/tenant';
import { platformUserList } from '#/api/user';
// import { packageSelectList } from '#/api/system/tenant-package';
import { useTenantStore } from '#/store/tenant';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { drawerSchema } from './data';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2',
    labelWidth: 100,
    componentProps: {
      allowClear: true,
      class: 'w-full',
    },
  },
  schema: drawerSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-2',
});

/**
 * 编辑时需要根据
 * @param currentTenantId 当前租户id
 */
let abortController = new AbortController();
async function setupUserSelect(currentTenantId?: string) {
  // 取消之前的请求
  abortController.abort();
  abortController = new AbortController();
  formApi.updateSchema([
    { fieldName: 'ownerId', componentProps: { options: [], disabled: true } },
  ]);
  // 编辑时候根据id过滤 只去对应tenantId下的用户
  const resp = await platformUserList(
    { tenantId: currentTenantId },
    { signal: abortController.signal },
  );
  const options = resp.rows.map((item) => ({
    label: item.nickName,
    value: item.userId,
    disabled: item.status === '1',
    // 用于展示详情
    raw: item,
  }));
  formApi.updateSchema([
    { fieldName: 'ownerId', componentProps: { options, disabled: false } },
  ]);
}

async function setupSubjectSelect() {
  const resp = await subjectPlatformaList();
  const options = (resp ?? []).map((item) => ({
    label: item.name,
    value: item.code,
  }));
  formApi.updateSchema([
    { fieldName: 'platformCode', componentProps: { options } },
  ]);
}

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const loading = ref(false);
const [BasicDrawer, drawerApi] = useVbenDrawer({
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      abortController.abort();
      return null;
    }
    drawerApi.drawerLoading(true);
    loading.value = true;

    const { id } = drawerApi.getData() as { id?: number | string };
    isUpdate.value = !!id;
    // 初始化
    // await setupPackageSelect();
    let currentTenantId: string | undefined;

    // 设置禁用字段
    formApi.updateSchema(
      ['contactPhone', 'email'].map((key) => ({
        fieldName: key,
        componentProps: {
          disabled: isUpdate.value,
        },
      })),
    );

    if (isUpdate.value && id) {
      const record = await tenantInfo(id);
      await formApi.setValues(record);
      currentTenantId = record.tenantId;
      // 编辑时才需要选择 不需要await 接口太慢 改为异步
      setupUserSelect(currentTenantId);
      // 设置用户信息显示
      const { phonenumber, email } = record.ownerInfo;
      formApi.setFieldValue('contactPhone', phonenumber ?? '-');
      formApi.setFieldValue('email', email);
    } else {
      // 新增 加载选择
      await setupSubjectSelect();
    }

    formApi.updateSchema([
      {
        fieldName: 'tenantId',
        componentProps: {
          disabled: isUpdate.value,
        },
      },
    ]);
    markInitialized();
    drawerApi.drawerLoading(false);
    loading.value = false;
  },
});

const tenantStore = useTenantStore();
async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    console.log('data', data);
    // 这些字段只显示 不需要提交
    if (isUpdate.value) {
      ['contactPhone', 'email'].forEach((key) => {
        Reflect.deleteProperty(data, key);
      });
    }
    await (isUpdate.value ? tenantUpdate(data) : tenantAdd(data));
    resetInitialized();
    emit('reload');
    drawerApi.close();
    // 重新加载租户信息
    tenantStore.initTenant();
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
</script>

<template>
  <BasicDrawer :title="title" class="w-[600px]">
    <Skeleton active v-if="loading" />
    <BasicForm v-show="!loading">
      <template #platformCode="slotProps">
        <div class="flex flex-col gap-1">
          <Select
            v-bind="slotProps"
            :placeholder="$t('ui.formRules.selectRequired')"
          />
          <span class="text-sm text-[#1a1a1a99]">
            请选择和clink签约的主体，您所选择的主体将作为合同相对方，负责向您提供相关服务并开具账单
          </span>
        </div>
      </template>
    </BasicForm>
  </BasicDrawer>
</template>

<style lang="scss" scoped>
:deep(.ant-divider) {
  margin: 8px 0;
}
</style>
