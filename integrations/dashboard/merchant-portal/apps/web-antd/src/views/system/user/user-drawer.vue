<!-- eslint-disable unicorn/prefer-ternary -->
<script setup lang="ts">
import type { MerchantInfo } from '#/api/portal/merchant-auth/model';
import type { DictData } from '#/api/system/dict/dict-data-model';
import type { Role } from '#/api/system/user/model';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { omit } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { findUserInfo, userUpdate } from '#/api/system/user';
import { tenantUserAdd } from '#/api/user';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { drawerSchema } from './data';
import { roleWithI18n } from './helper';

const emit = defineEmits<{ reload: [] }>();

interface DrawerProps {
  id?: string;
}

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    formItemClass: 'col-span-2',
    componentProps: {
      class: 'w-full',
    },
    labelWidth: 80,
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
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { id } = drawerApi.getData() as DrawerProps;
    isUpdate.value = !!id;

    // 更新 && 赋值
    // const { user, merchants, roles } = await findUserInfo(id);
    // const roleOptions = await dictDataInfo(DictEnum.role_id);

    const [{ user, merchants, roles }, roleOptions] = await Promise.all([
      findUserInfo(id),
      dictDataInfo(DictEnum.role_id),
    ]);

    await Promise.all([
      setupRoleSelect(roles, roleOptions),
      setupMerchantAccess(merchants),
    ]);

    if (user) {
      await formApi.setValues(user);
    }
    await markInitialized();

    drawerApi.drawerLoading(false);
  },
});

/**
 * 商户 多选
 */
async function setupMerchantAccess(merchants: MerchantInfo[]) {
  const options = (merchants ?? []).map((item) => ({
    label: item.merchantName,
    value: item.merchantId,
  }));
  formApi.updateSchema([
    {
      componentProps: {
        options,
      },
      fieldName: 'merchantIds',
    },
  ]);
}

/**
 * 角色 多选
 */
async function setupRoleSelect(roles: Role[], roleDictOptions: DictData[]) {
  const options = roleWithI18n(roles, roleDictOptions);
  formApi.updateSchema([
    {
      componentProps: {
        options,
      },
      fieldName: 'roleIds',
    },
  ]);
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    if (isUpdate.value) {
      // 需要去除邮箱 无法提交
      await userUpdate(omit(data, ['email']));
    } else {
      // 只允许租户新增
      await tenantUserAdd(data);
    }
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
</script>

<template>
  <BasicDrawer :title="title">
    <BasicForm />
  </BasicDrawer>
</template>
