<script setup lang="ts">
import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { message, Modal } from 'ant-design-vue';
import { omit } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { kmsAdd, kmsGetAllUserIds, kmsInfo, kmsUpdate } from '#/api/kms';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { drawerSchema } from './data';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      class: 'w-full',
    },
  },
  schema: drawerSchema(),
  showDefaultActions: false,
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [Basicdrawer, drawerApi] = useVbenDrawer({
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { id } = drawerApi.getData() as { id?: string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      const record = await kmsInfo(id);
      await formApi.setValues(
        omit(record, ['userPermissions', 'adminPermissions']),
      );
      // 需要转换后赋值
      const userPermissions = record.userPermissions?.split?.(',') ?? [];
      const adminPermissions = record.adminPermissions?.split?.(',') ?? [];
      formApi.setFieldValue('adminPermissions', adminPermissions);
      formApi.setFieldValue('userPermissions', userPermissions);
    }
    // 加载需要禁用的字段 加载用户下拉
    await Promise.all([setupUserList(), setupDisabledFields()]);
    await markInitialized();

    drawerApi.drawerLoading(false);
  },
});

async function addOrUpdate() {
  const data = cloneDeep(await formApi.getValues());

  // 转join
  data.userPermissions = data.userPermissions?.join?.(',') ?? '';
  data.adminPermissions = data.adminPermissions?.join?.(',') ?? '';
  // keyPairGenerateFlag
  if (data.otherKey) {
    data.privateKey = data.otherKey;
    Reflect.deleteProperty(data, 'otherKey');
  }

  await (isUpdate.value ? kmsUpdate(data) : kmsAdd(data));
  emit('reload');
  resetInitialized();
  drawerApi.close();
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = await formApi.getValues();
    // 如果为手动添加 && RSA 必填一项publicKey/privateKey  只在新增时校验
    if (
      data.keyPairGenerateFlag === 2 &&
      data.type === 'RSA_4096' &&
      !isUpdate.value
    ) {
      // eslint-disable-next-line unicorn/no-lonely-if
      if (!data.publicKey && !data.privateKey) {
        message.error('公钥/私钥 需填写一项');
        return;
      }
    }

    if (isUpdate.value) {
      Modal.confirm({
        title: $t('pages.common.tip'),
        content: '确认修改吗?',
        centered: true,
        onOk: addOrUpdate,
      });
    } else {
      addOrUpdate();
    }
  } catch (error) {
    console.error(error);
  } finally {
    drawerApi.lock(false);
  }
}

/**
 * 更新需要disabled的字段
 */
async function setupDisabledFields() {
  const disabled = isUpdate.value;
  const fields = [
    'name',
    'version',
    'type',
    'keyPairGenerateFlag',
    'publicKey',
    'privateKey',
    'validFrom',
  ];
  type SchemaType = Parameters<(typeof formApi)['updateSchema']>['0'];
  const schema: SchemaType = fields.map((field) => {
    return {
      componentProps: {
        disabled,
      },
      fieldName: field,
    };
  });
  formApi.updateSchema(schema);
}

async function setupUserList() {
  const userList = await kmsGetAllUserIds();
  const options = userList.map((item) => {
    return {
      label: item.nickName,
      value: item.userId,
    };
  });
  formApi.updateSchema([
    { fieldName: 'userPermissions', componentProps: { options } },
    { fieldName: 'adminPermissions', componentProps: { options } },
  ]);
}

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
}
</script>

<template>
  <Basicdrawer :title="title" class="w-[550px]">
    <BasicForm />
  </Basicdrawer>
</template>
